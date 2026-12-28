import { conversationService } from "@chatbotx.io/business"
import { resolveAdPreview } from "@chatbotx.io/business/ads-conversion/channel-fields"
import type { AdPreview } from "../schema/query"
import { getPostDetailsQuery } from "./get-post-details.query"

const AD_TEXT_MAX = 2000

/**
 * The ad a conversation was opened from, or null when it did not come from
 * one. The conversation is read inside `workspaceId`, so the inbox and post
 * are never taken from the caller. The ad's text is read from Facebook when
 * the channel allows it; without it the card still shows the title.
 */
export async function getAdPreviewQuery(input: {
  workspaceId: string
  id: string
}): Promise<AdPreview | null> {
  const conversation = await conversationService.findWithFullRelations({
    where: input,
  })
  for (const contactInbox of conversation?.contactInboxes ?? []) {
    const ad = resolveAdPreview(contactInbox.referral, {
      channel: contactInbox.channel,
      inboxSourceId: contactInbox.inbox?.sourceId,
    })
    if (!ad) {
      continue
    }
    // Cached for a day by the post query. A removed post, an expired token or
    // a missing permission must not hide the card.
    const post = ad.graphPostId
      ? await getPostDetailsQuery(
          contactInbox.inboxId,
          ad.graphPostId,
          "messenger",
        ).catch(() => null)
      : null
    return {
      title: ad.adTitle,
      text: post?.text?.slice(0, AD_TEXT_MAX) ?? null,
      imageUrl: ad.imageUrl ?? post?.picture ?? null,
      link: ad.sourceUrl,
    }
  }
  return null
}
