import { headers } from "next/headers"
import { redirect } from "next/navigation"
import { ChangePassword } from "@/features/auth/change-password"
import { auth } from "@/lib/auth/auth"

export default async function ChangePasswordPage() {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) {
    redirect("/auth/sign-in")
  }

  // Forced after a provisioned temporary password; otherwise anyone signed in
  // may come here to change their own password.
  return <ChangePassword forced={Boolean(session.user.mustChangePassword)} />
}
