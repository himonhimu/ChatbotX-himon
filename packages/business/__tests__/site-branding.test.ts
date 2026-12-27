import { describe, expect, test, vi } from "vitest"

vi.mock("@chatbotx.io/filesystem", () => ({ uploader: {} }))
vi.mock("@chatbotx.io/redis", () => ({
  withCache: vi.fn(),
  invalidateCacheByTags: vi.fn(),
}))
vi.mock("../src/audit/dispatcher", () => ({ dispatchAuditRecord: vi.fn() }))
vi.mock("../src/logger", () => ({ logger: { error: vi.fn() } }))

const { EMPTY_SITE_BRANDING, normalizeSiteBranding } = await import(
  "../src/site-branding/service"
)

describe("normalizeSiteBranding", () => {
  test("returns all-null for missing or malformed input", () => {
    expect(normalizeSiteBranding(null)).toEqual(EMPTY_SITE_BRANDING)
    expect(normalizeSiteBranding({ name: 5, logoPath: {} })).toEqual(
      EMPTY_SITE_BRANDING,
    )
  })

  test("trims text, treats blank as unset and caps the length", () => {
    const result = normalizeSiteBranding({
      name: "  My Shop  ",
      title: "   ",
      description: "x".repeat(500),
    })
    expect(result.name).toBe("My Shop")
    expect(result.title).toBeNull()
    expect(result.description).toHaveLength(300)
  })

  test("keeps only images uploaded into the platform namespace", () => {
    const result = normalizeSiteBranding({
      logoPath: "public/platform/1/branding/abc",
      logoDarkPath: "https://evil.example/logo.png",
      faviconPath: "public/platform/../../secret",
      loginLogoPath: "workspaces/9/file",
    })
    expect(result.logoPath).toBe("public/platform/1/branding/abc")
    expect(result.logoDarkPath).toBeNull()
    expect(result.faviconPath).toBeNull()
    expect(result.loginLogoPath).toBeNull()
  })
})
