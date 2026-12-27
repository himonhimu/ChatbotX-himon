"use client"

import { cn } from "@chatbotx.io/ui/lib/utils"
import Image from "next/image"
import { useEffect, useState } from "react"
import { useTenantSettings } from "@/features/tenant"
import { useCurrentTheme } from "@/hooks/use-current-theme"

const DEFAULT_ICON_PATH = "/brand/icon_black.svg"

type BrandIconProps = {
  alt?: string
  className?: string
}

export const BrandIcon = ({
  alt = "Brand Icon",
  className,
}: BrandIconProps) => {
  const currentTheme = useCurrentTheme()
  const [mounted, setMounted] = useState(false)
  const { logoLightUrl, logoDarkUrl, faviconUrl } = useTenantSettings()

  useEffect(() => {
    setMounted(true)
  }, [])

  if (!mounted) {
    return <div className={cn(className, "h-8 w-auto")} />
  }

  const logoUrl = currentTheme === "dark" ? logoLightUrl : logoDarkUrl
  // The built-in icon is black, so it is inverted in dark mode. An uploaded
  // favicon keeps its own colours.
  const isDefaultIcon = faviconUrl.endsWith(DEFAULT_ICON_PATH)

  return (
    <>
      {/* Logo - shown when expanded */}
      <Image
        alt={alt}
        className={cn(
          className,
          "brand-expanded h-8 w-auto group-data-[collapsible=icon]:hidden",
        )}
        height={5}
        src={logoUrl}
        unoptimized
        width={10}
      />
      {/* Icon - shown when collapsed */}
      <Image
        alt={alt}
        className={cn(
          className,
          "brand-collapsed hidden h-8 w-(--sidebar-width-icon) object-contain group-data-[collapsible=icon]:block",
          isDefaultIcon && "dark:invert",
        )}
        height={5}
        loading="eager"
        src={faviconUrl}
        unoptimized
        width={10}
      />
    </>
  )
}
