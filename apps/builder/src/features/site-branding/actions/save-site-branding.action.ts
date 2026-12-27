"use server"

import { siteBrandingService } from "@chatbotx.io/business"
import { revalidatePath } from "next/cache"
import { superAdminActionClient } from "@/lib/safe-action"
import { saveSiteBrandingRequest } from "../schema"

/**
 * Saves this server's name, title, description and images. Platform admin
 * only (`superAdminActionClient`). The whole app reads these through the
 * root layout, so everything is revalidated.
 */
export const saveSiteBrandingAction = superAdminActionClient
  .inputSchema(saveSiteBrandingRequest)
  .action(async ({ parsedInput }) => {
    await siteBrandingService.save(parsedInput)
    revalidatePath("/", "layout")
    return { ok: true }
  })
