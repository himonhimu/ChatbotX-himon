import { teamUserService } from "@chatbotx.io/business"

/** Refuses sign-in for a team user whose every workspace has deactivated them. */
export const isSignInBlocked = (userId: string): Promise<boolean> =>
  teamUserService.isSignInBlocked(userId)
