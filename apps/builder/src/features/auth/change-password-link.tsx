"use client"

import { KeyRoundIcon } from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"

/** Opens the screen where a signed-in person changes their own password. */
export function ChangePasswordLink() {
  const t = useTranslations()

  return (
    <Link
      className="relative flex w-full cursor-pointer select-none items-center gap-2 rounded-sm px-2 py-1.5 text-sm outline-hidden transition-colors hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground [&>svg]:size-4 [&>svg]:shrink-0"
      href="/auth/change-password"
    >
      <KeyRoundIcon />
      {t("auth.changePassword")}
    </Link>
  )
}
