import { siteBrandingService } from "@chatbotx.io/business"
import { SiteBrandingForm } from "@/features/site-branding/components/site-branding-form"
import { getTenantSettings } from "@/features/tenant/utils"

// Gated to the platform admin by the `/admin` layout; the save action checks
// again on its own.
export default async function AdminSiteSettingsPage() {
  const [branding, settings] = await Promise.all([
    siteBrandingService.get(),
    getTenantSettings(),
  ])

  return (
    <SiteBrandingForm branding={branding} storageUrl={settings.storageUrl} />
  )
}
