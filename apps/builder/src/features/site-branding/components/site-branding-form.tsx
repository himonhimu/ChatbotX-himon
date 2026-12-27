"use client"

import type { SiteBranding } from "@chatbotx.io/business"
import { InputField } from "@chatbotx.io/ui/components/form/input-field"
import { TextareaField } from "@chatbotx.io/ui/components/form/textarea-field"
import { Button } from "@chatbotx.io/ui/components/ui/button"
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@chatbotx.io/ui/components/ui/card"
import { Form } from "@chatbotx.io/ui/components/ui/form"
import { Label } from "@chatbotx.io/ui/components/ui/label"
import { DirectUploadButton } from "@chatbotx.io/ui/components/uploader/direct-upload-button"
import { cn } from "@chatbotx.io/ui/lib/utils"
import { zodResolver } from "@hookform/resolvers/zod"
import { Loader2Icon, Trash2Icon, UploadIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { useTranslations } from "next-intl"
import { useAction } from "next-safe-action/hooks"
import { useRef } from "react"
import { useForm } from "react-hook-form"
import { toast } from "sonner"
import { saveSiteBrandingAction } from "../actions/save-site-branding.action"
import {
  type SaveSiteBrandingRequest,
  type SiteBrandingImageField,
  saveSiteBrandingRequest,
} from "../schema"

const MAX_IMAGE_BYTES = 5 * 1024 * 1024

// `dark` previews the image on a dark tile, the way it will actually be seen.
const IMAGE_FIELDS: ReadonlyArray<{
  field: SiteBrandingImageField
  label: "logo" | "logoDark" | "favicon" | "loginLogo"
  dark?: boolean
  square?: boolean
}> = [
  { field: "logoPath", label: "logo" },
  { field: "logoDarkPath", label: "logoDark", dark: true },
  { field: "faviconPath", label: "favicon", square: true },
  { field: "loginLogoPath", label: "loginLogo" },
]

type SiteBrandingFormProps = {
  branding: SiteBranding
  // Base the stored image paths are resolved against, for previews.
  storageUrl: string
}

export function SiteBrandingForm({
  branding,
  storageUrl,
}: SiteBrandingFormProps) {
  const t = useTranslations()
  const router = useRouter()

  const form = useForm<SaveSiteBrandingRequest>({
    resolver: zodResolver(saveSiteBrandingRequest),
    mode: "onChange",
    defaultValues: {
      name: branding.name ?? "",
      title: branding.title ?? "",
      description: branding.description ?? "",
      logoPath: branding.logoPath,
      logoDarkPath: branding.logoDarkPath,
      faviconPath: branding.faviconPath,
      loginLogoPath: branding.loginLogoPath,
    },
  })

  const save = useAction(saveSiteBrandingAction, {
    onSuccess: () => {
      toast.success(t("siteSettings.saved"))
      form.reset(form.getValues())
      // The logo and title live in the root layout.
      router.refresh()
    },
    onError: () => toast.error(t("siteSettings.saveFailed")),
  })

  return (
    <div className="max-w-3xl space-y-4">
      <div className="space-y-1">
        <h3 className="font-bold text-lg sm:text-xl">
          {t("siteSettings.title")}
        </h3>
        <p className="text-muted-foreground text-sm">
          {t("siteSettings.description")}
        </p>
      </div>

      <Form {...form}>
        <form
          className="space-y-4"
          onSubmit={form.handleSubmit((values) => save.execute(values))}
        >
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("siteSettings.sections.text")}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <InputField
                description={t("siteSettings.nameHint")}
                label={t("siteSettings.name")}
                maxLength={60}
                name="name"
              />
              <InputField
                description={t("siteSettings.pageTitleHint")}
                label={t("siteSettings.pageTitle")}
                maxLength={120}
                name="title"
              />
              <TextareaField
                description={t("siteSettings.pageDescriptionHint")}
                label={t("siteSettings.pageDescription")}
                maxLength={300}
                name="description"
                rows={3}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                {t("siteSettings.sections.images")}
              </CardTitle>
            </CardHeader>
            <CardContent className="grid gap-6 sm:grid-cols-2">
              {IMAGE_FIELDS.map(({ field, label, dark, square }) => {
                const path = form.watch(field)
                return (
                  <BrandImageField
                    dark={dark}
                    hint={t(`siteSettings.${label}Hint`)}
                    key={field}
                    label={t(`siteSettings.${label}`)}
                    onChange={(value) =>
                      form.setValue(field, value, { shouldDirty: true })
                    }
                    previewUrl={
                      path ? new URL(path, storageUrl).toString() : null
                    }
                    square={square}
                  />
                )
              })}
            </CardContent>
          </Card>

          <div className="flex justify-end">
            <Button
              disabled={
                !(form.formState.isDirty && form.formState.isValid) ||
                save.isPending
              }
              type="submit"
            >
              {save.isPending && (
                <Loader2Icon className="size-4 animate-spin" />
              )}
              {t("actions.save")}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}

function BrandImageField({
  label,
  hint,
  previewUrl,
  dark = false,
  square = false,
  onChange,
}: {
  label: string
  hint: string
  previewUrl: string | null
  dark?: boolean
  square?: boolean
  onChange: (path: string | null) => void
}) {
  const t = useTranslations()
  const triggerRef = useRef<HTMLButtonElement | null>(null)

  return (
    <div className="space-y-2">
      <Label>{label}</Label>
      <div
        className={cn(
          "flex h-24 items-center justify-center rounded-md border p-3",
          dark ? "bg-zinc-900" : "bg-white",
          square && "w-24",
        )}
      >
        {previewUrl ? (
          // biome-ignore lint/performance/noImgElement: admin preview of an uploaded file at its natural size
          <img
            alt={label}
            className="h-auto max-h-full w-auto max-w-full object-contain"
            height={72}
            src={previewUrl}
            width={240}
          />
        ) : (
          <span
            className={cn(
              "text-center text-xs",
              dark ? "text-zinc-400" : "text-zinc-500",
            )}
          >
            {t("siteSettings.usingDefault")}
          </span>
        )}
      </div>
      <p className="text-muted-foreground text-xs">{hint}</p>

      <DirectUploadButton
        accept="image/*"
        className="hidden"
        label={t("siteSettings.upload")}
        maxSize={MAX_IMAGE_BYTES}
        multiple={false}
        onUploadError={(error) => {
          toast.error(error.message)
        }}
        onUploadSuccess={(filePath) => onChange(filePath)}
        triggerRef={triggerRef}
        uploadPath="branding"
      />
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => triggerRef.current?.click()}
          size="sm"
          type="button"
          variant="outline"
        >
          <UploadIcon className="size-4" />
          {t("siteSettings.upload")}
        </Button>
        {previewUrl && (
          <Button
            onClick={() => onChange(null)}
            size="sm"
            type="button"
            variant="ghost"
          >
            <Trash2Icon className="size-4" />
            {t("siteSettings.remove")}
          </Button>
        )}
      </div>
    </div>
  )
}
