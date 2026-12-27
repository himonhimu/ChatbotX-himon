import { z } from "zod"
import {
  TEAM_USER_PASSWORD_MAX,
  TEAM_USER_PASSWORD_MIN,
} from "@/features/team-users/schema"

export const setUserPasswordRequest = z.object({
  password: z.string().min(TEAM_USER_PASSWORD_MIN).max(TEAM_USER_PASSWORD_MAX),
})
export type SetUserPasswordRequest = z.infer<typeof setUserPasswordRequest>
