"use server"

import { teamUserService } from "@chatbotx.io/business"
import { zodBigintAsString } from "@chatbotx.io/utils"
import { hashPassword } from "better-auth/crypto"
import type { z } from "zod"
import { superAdminActionClient } from "@/lib/safe-action"
import { setUserPasswordRequest } from "../schema"

const userIdRequestParams: [z.ZodString] = [
  zodBigintAsString().describe("userId"),
]

/**
 * The platform admin sets a new password for any login on the server. The
 * person is signed out everywhere and signs back in with the new password.
 * `superAdminActionClient` refuses everyone but the platform admin.
 */
export const setUserPasswordAction = superAdminActionClient
  .bindArgsSchemas(userIdRequestParams)
  .inputSchema(setUserPasswordRequest)
  .action(async ({ parsedInput, bindArgsParsedInputs: [userId] }) => {
    await teamUserService.setPasswordAsPlatformAdmin({
      userId,
      passwordHash: await hashPassword(parsedInput.password),
    })
    return { ok: true }
  })
