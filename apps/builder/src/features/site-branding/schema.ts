import { z } from "zod"

// Mirrors SITE_BRANDING_LIMITS in @chatbotx.io/business (kept local so this
// file stays importable from client components).
const text = (max: number) => z.string().trim().max(max)
const imagePath = z.string().max(500).nullable()

export const saveSiteBrandingRequest = z.object({
  name: text(60),
  title: text(120),
  description: text(300),
  logoPath: imagePath,
  logoDarkPath: imagePath,
  faviconPath: imagePath,
  loginLogoPath: imagePath,
})
export type SaveSiteBrandingRequest = z.infer<typeof saveSiteBrandingRequest>

export const SITE_BRANDING_IMAGE_FIELDS = [
  "logoPath",
  "logoDarkPath",
  "faviconPath",
  "loginLogoPath",
] as const
export type SiteBrandingImageField = (typeof SITE_BRANDING_IMAGE_FIELDS)[number]
