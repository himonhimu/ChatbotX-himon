import type {
  ContactHandlers,
  Context,
  IncomingContact,
  PersistentMenu,
  UserCustomSettings,
} from "@chatbotx.io/sdk"
import { normalizeGender, normalizeUtcOffset } from "@chatbotx.io/sdk"
import { createId } from "@chatbotx.io/utils"
import { API_URL, DEFAULT_API_VERSION } from "../constants"
import { rescue } from "../exception"
import { facebookGraphClient } from "../lib/http-client"
import { logger } from "../lib/logger"
import type {
  FacebookUserProfile,
  MessengerAuthValue,
  MessengerProfileRequest,
} from "../schema"

export const setUserPersistentMenu = (props: {
  ctx: Context<MessengerAuthValue>
  psid: string
  persistentMenu: MessengerProfileRequest["persistent_menu"]
}): Promise<void> => {
  const { ctx, psid, persistentMenu } = props
  const { version = DEFAULT_API_VERSION } = ctx.auth
  const endpoint = `${version}/me/custom_user_settings`

  return rescue(endpoint, () =>
    facebookGraphClient.post(endpoint, {
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${ctx.auth.tokens.accessToken}`,
      },
      json: {
        psid,
        persistent_menu: persistentMenu,
      },
    }),
  )
}

/**
 * Retrieve the current user- and page-level custom settings (persistent menu +
 * composer state) for a single PSID via `me/custom_user_settings`. The
 * locale-scoped Graph response is normalized to the default-locale (`[0]`)
 * entry for each level.
 */
export const getCustomUserSettings = (props: {
  ctx: Context<MessengerAuthValue>
  psid: string
}): Promise<UserCustomSettings> => {
  const { ctx, psid } = props
  const { version = DEFAULT_API_VERSION } = ctx.auth
  const endpoint = `${version}/me/custom_user_settings`

  return rescue(endpoint, async () => {
    const res = await facebookGraphClient.get<{
      data?: Array<{
        user_level_persistent_menu?: PersistentMenu[]
        page_level_persistent_menu?: PersistentMenu[]
      }>
    }>(endpoint, {
      headers: {
        Authorization: `Bearer ${ctx.auth.tokens.accessToken}`,
      },
      searchParams: {
        psid,
        fields: "user_level_persistent_menu,page_level_persistent_menu",
      },
    })

    const settings = res.data?.[0]
    return {
      userLevel: settings?.user_level_persistent_menu?.[0],
      pageLevel: settings?.page_level_persistent_menu?.[0],
    }
  })
}

export const deleteUserPersistentMenu = (props: {
  ctx: Context<MessengerAuthValue>
  psid: string
}): Promise<void> => {
  const { ctx, psid } = props
  const { version = DEFAULT_API_VERSION } = ctx.auth
  const endpoint = `${version}/me/custom_user_settings`

  return rescue(endpoint, () =>
    facebookGraphClient.delete(endpoint, {
      headers: {
        Authorization: `Bearer ${ctx.auth.tokens.accessToken}`,
      },
      searchParams: {
        psid,
        params: JSON.stringify(["persistent_menu"]),
      },
    }),
  )
}

const WHITESPACE_REGEX = /\s+/

/**
 * The customer's display name as the Page's own conversation thread reports
 * it (`/me/conversations?user_id=<psid>`). Needs only `pages_messaging`, so
 * it still answers for an app without the "Business Asset User Profile
 * Access" feature, where the User Profile API rejects every customer PSID
 * with `(#100 - 33)`. `null` when the thread is missing or carries no name.
 */
const getNameFromConversation = async (props: {
  ctx: Context<MessengerAuthValue>
  psid: string
}): Promise<{ firstName: string; lastName?: string } | null> => {
  const { ctx, psid } = props
  const response = await facebookGraphClient.get<{
    data?: Array<{
      participants?: { data?: Array<{ id?: string; name?: string }> }
    }>
  }>(`${ctx.auth.metadata.version}/me/conversations`, {
    headers: { Authorization: `Bearer ${ctx.auth.tokens.accessToken}` },
    searchParams: {
      fields: "participants",
      platform: "MESSENGER",
      user_id: psid,
    },
  })
  const name = response.data?.[0]?.participants?.data
    ?.find((participant) => participant.id === psid)
    ?.name?.trim()
  if (!name) {
    return null
  }
  const [firstName, ...rest] = name.split(WHITESPACE_REGEX)
  return { firstName, lastName: rest.join(" ") || undefined }
}

export const getUserProfile: ContactHandlers<MessengerAuthValue>["getProfile"] =
  async (props) => {
    try {
      return await getFullUserProfile(props)
    } catch (profileError) {
      // The User Profile API is gated behind an app-review feature; without
      // it every customer would stay nameless in the inbox. Fall back to the
      // name on the conversation thread, and surface the ORIGINAL error when
      // that yields nothing so the failure is still reported as before.
      const {
        data: { sourceId },
        ctx,
      } = props
      try {
        const name = await getNameFromConversation({ ctx, psid: sourceId })
        if (name) {
          return { sourceId, ...name }
        }
      } catch (fallbackError) {
        logger.warn(
          { err: fallbackError, sourceId },
          "Messenger conversation-name fallback failed",
        )
      }
      throw profileError
    }
  }

const getFullUserProfile: ContactHandlers<MessengerAuthValue>["getProfile"] = (
  props,
) => {
  const {
    data: { sourceId },
    ctx,
  } = props
  const endpoint = `${API_URL}/${ctx.auth.metadata.version}/${sourceId}`

  return rescue(endpoint, async () => {
    const response = await facebookGraphClient.get<FacebookUserProfile>(
      `${ctx.auth.metadata.version}/${sourceId}`,
      {
        headers: {
          Authorization: `Bearer ${ctx.auth.tokens.accessToken}`,
        },
        searchParams: {
          fields: "first_name,last_name,profile_pic,locale,timezone,gender",
        },
      },
    )

    const result: IncomingContact = {
      sourceId,
      firstName: response.first_name,
      lastName: response.last_name,
      locale: response.locale,
      timezone: normalizeUtcOffset(response.timezone),
      gender: normalizeGender(response.gender),
    }

    if (response.profile_pic) {
      try {
        result.avatar = await getContactProfilePicture({
          ctx,
          pictureUrl: response.profile_pic,
        })
      } catch (error) {
        logger.error(error, "getContactProfilePicture error")
      }
    }

    return result
  })
}

const getContactProfilePicture = async ({
  ctx,
  pictureUrl,
}: {
  ctx: Context<MessengerAuthValue>
  pictureUrl: string
}): Promise<string | undefined> => {
  const response = await fetch(pictureUrl, {
    headers: {
      Authorization: `Bearer ${ctx.auth.tokens.accessToken}`,
      "User-Agent": "node",
    },
  })
  if (response.ok && response.body) {
    const originPath = `public/space/${ctx.storagePrefix}/avatars/${createId()}`
    const bytes = await response.arrayBuffer()
    const mimeType = response.headers.get("content-type") ?? "image/png"

    await ctx.uploader?.putObject(originPath, Buffer.from(bytes), {
      ACL: "public-read",
      ContentType: mimeType,
    })

    return originPath
  }
}
