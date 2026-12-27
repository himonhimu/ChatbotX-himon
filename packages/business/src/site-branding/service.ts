import { uploader } from "@chatbotx.io/filesystem"
import { withCache } from "@chatbotx.io/redis"
import { BaseService } from "../base.service"
import { ChatbotXException } from "../errors"
import { logger } from "../logger"

/**
 * What the platform admin chose for this server's own look: its name, the
 * browser title and description, and its images. Every field is optional —
 * `null` keeps the built-in default.
 *
 * Image fields hold a storage path (as returned by `/api/presigned-upload`),
 * never a URL: the URL is derived from the storage base at read time.
 */
export type SiteBranding = {
  name: string | null
  title: string | null
  description: string | null
  // Shown on light backgrounds (the default theme).
  logoPath: string | null
  // Shown on dark backgrounds; falls back to `logoPath`.
  logoDarkPath: string | null
  faviconPath: string | null
  // Shown on the sign-in pages; falls back to the logos above.
  loginLogoPath: string | null
}

export const EMPTY_SITE_BRANDING: SiteBranding = Object.freeze({
  name: null,
  title: null,
  description: null,
  logoPath: null,
  logoDarkPath: null,
  faviconPath: null,
  loginLogoPath: null,
})

export const SITE_BRANDING_LIMITS = {
  name: 60,
  title: 120,
  description: 300,
} as const

// Kept in the bucket (outside `public/`) so it needs no table of its own and
// travels with a files backup.
const STORAGE_KEY = "platform/site-branding.json"
const CACHE_KEY = "site-branding"

// Where a platform admin's workspace-less uploads land — see `genericHandler`
// in the builder's upload handlers.
const IMAGE_PATH_PREFIX = "public/platform/"
const IMAGE_FIELDS = [
  "logoPath",
  "logoDarkPath",
  "faviconPath",
  "loginLogoPath",
] as const
const TEXT_FIELDS = ["name", "title", "description"] as const

const isMissingObject = (error: unknown): boolean => {
  const name = (error as { name?: string } | null)?.name
  return name === "NoSuchKey" || name === "NotFound"
}

const cleanText = (value: unknown, max: number): string | null => {
  if (typeof value !== "string") {
    return null
  }
  const trimmed = value.trim()
  return trimmed ? trimmed.slice(0, max) : null
}

const isAllowedImagePath = (path: string): boolean =>
  path.startsWith(IMAGE_PATH_PREFIX) &&
  !path.includes("..") &&
  !path.includes("\\")

/** Coerces anything (stored JSON, form input) into a well-formed value. */
export function normalizeSiteBranding(input: unknown): SiteBranding {
  const source = (input ?? {}) as Record<string, unknown>
  const result: SiteBranding = { ...EMPTY_SITE_BRANDING }
  for (const field of TEXT_FIELDS) {
    result[field] = cleanText(source[field], SITE_BRANDING_LIMITS[field])
  }
  for (const field of IMAGE_FIELDS) {
    const value = source[field]
    result[field] =
      typeof value === "string" && isAllowedImagePath(value) ? value : null
  }
  return result
}

class SiteBrandingService extends BaseService {
  /**
   * The saved branding, or all-`null` when nothing was saved. Never throws:
   * this runs on every page, and a storage hiccup must fall back to the
   * default look rather than take the site down.
   */
  async get(): Promise<SiteBranding> {
    try {
      return await withCache(CACHE_KEY, () => this.read(), {
        tags: [CACHE_KEY],
      })
    } catch (error) {
      logger.error({ err: error }, "Failed to load site branding")
      return EMPTY_SITE_BRANDING
    }
  }

  /** Replaces the saved branding. The caller must be the platform admin. */
  async save(input: unknown): Promise<SiteBranding> {
    const source = (input ?? {}) as Record<string, unknown>
    for (const field of IMAGE_FIELDS) {
      const value = source[field]
      if (typeof value === "string" && value && !isAllowedImagePath(value)) {
        throw new ChatbotXException(
          "Image must be uploaded through the site settings screen",
          "invalidImagePath",
          400,
        )
      }
    }

    const branding = normalizeSiteBranding(source)
    await uploader.putObject(STORAGE_KEY, JSON.stringify(branding), {
      ContentType: "application/json",
    })
    await this.invalidateCacheTags([CACHE_KEY])
    await this.audit("update", "updated site branding")
    return branding
  }

  private async read(): Promise<SiteBranding> {
    try {
      const body = await uploader.getObject(STORAGE_KEY)
      return normalizeSiteBranding(JSON.parse(body.toString("utf8")))
    } catch (error) {
      if (isMissingObject(error)) {
        return EMPTY_SITE_BRANDING
      }
      throw error
    }
  }
}

export const siteBrandingService = new SiteBrandingService()
