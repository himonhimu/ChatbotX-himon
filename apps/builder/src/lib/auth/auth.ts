import { createAuth } from "@chatbotx.io/auth/server"
import { isSignInBlocked } from "./is-sign-in-blocked"
import { onUserCreated } from "./on-user-created"

export const auth = createAuth({ onUserCreated, isSignInBlocked })
