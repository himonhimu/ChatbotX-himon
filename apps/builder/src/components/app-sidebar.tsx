"use client"

import {
  canManageTeamUsers,
  type WorkspaceMemberPermissions,
} from "@chatbotx.io/database/partials"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@chatbotx.io/ui/components/ui/sidebar"
import { useQuery } from "@tanstack/react-query"
import {
  AtomIcon,
  BrainIcon,
  ChartColumnIcon,
  ChartPieIcon,
  ChevronsRight,
  ImagesIcon,
  LightbulbIcon,
  type LucideIcon,
  MessageCircleMoreIcon,
  RadioIcon,
  SlidersHorizontalIcon,
  UserCogIcon,
  UsersIcon,
  WebhookIcon,
  WorkflowIcon,
  WrenchIcon,
} from "lucide-react"
import Link from "next/link"
import { useTranslations } from "next-intl"
import type { ComponentProps } from "react"
import { BrandIcon } from "@/components/brand-icon"
import { NavHelp } from "@/components/nav-help"
import { NavMain } from "@/components/nav-main"
import { NavUsage, type QuotaSummary } from "@/components/nav-usage"
import { NavUser } from "@/components/nav-user"
import { WorkspaceSwitcher } from "@/components/workspace-switcher"
import { UNREAD_COUNT_CAP } from "@/features/conversations/schema/query"
import type { WorkspaceResource } from "@/features/workspaces/schema/resource"
import { authClient } from "@/lib/auth/auth-client"
import {
  hasContactsAccess,
  hasWorkspacePermission,
  PERMISSION_NAV,
  type WorkspacePermissionKey,
} from "@/lib/auth/permission-routes"
import { orpc } from "@/lib/orpc/query"

type SidebarNavItem = {
  title: string
  url: string
  icon: LucideIcon
  permission: WorkspacePermissionKey
}

const SETTINGS_GENERAL_URL_SEGMENT = "/settings/general"
const UNREAD_REFRESH_MS = 20_000

export function AppSidebar({
  workspaceId,
  allWorkspaces,
  isSuperAdmin,
  isPlatformAdmin,
  permissions,
  quota,
  scheduledForDeletion = false,
  ...props
}: ComponentProps<typeof Sidebar> & {
  workspaceId: string
  allWorkspaces: WorkspaceResource[]
  isSuperAdmin?: boolean
  isPlatformAdmin?: boolean
  // Runtime may be a partial object (the jsonb column defaults to `{}`);
  // `hasWorkspacePermission` fails closed on any missing flag.
  permissions: WorkspaceMemberPermissions
  quota: QuotaSummary
  scheduledForDeletion?: boolean
}) {
  const t = useTranslations()
  const { data: session } = authClient.useSession()

  const data = {
    user: {
      name: session?.user.name ?? "",
      email: session?.user.email ?? "",
      avatar: session?.user.image ?? "",
    },
    navMain: [
      {
        title: t("fields.analytics.label"),
        url: `/space/${workspaceId}/dashboard`,
        icon: ChartPieIcon,
        permission: PERMISSION_NAV.dashboard,
      },
      {
        title: t("fields.inbox.label"),
        url: `/space/${workspaceId}/inbox`,
        icon: MessageCircleMoreIcon,
        permission: PERMISSION_NAV.contacts,
      },
      {
        title: t("fields.flows.label"),
        url: `/space/${workspaceId}/flows`,
        icon: WorkflowIcon,
        permission: PERMISSION_NAV.flows,
      },
      {
        title: t("fields.contacts.label"),
        url: `/space/${workspaceId}/contacts`,
        icon: UsersIcon,
        permission: PERMISSION_NAV.contacts,
      },
      {
        title: t("aiAgent.title"),
        url: `/space/${workspaceId}/ai-agents`,
        icon: BrainIcon,
        permission: PERMISSION_NAV.flows,
      },
      {
        title: t("keywords.title"),
        url: `/space/${workspaceId}/automated-responses`,
        icon: AtomIcon,
        permission: "superAdmin",
      },
      {
        title: t("broadcasts.title"),
        url: `/space/${workspaceId}/broadcasts`,
        icon: RadioIcon,
        permission: PERMISSION_NAV.broadcasts,
      },
      {
        title: t("sequences.title"),
        url: `/space/${workspaceId}/sequences`,
        icon: ChevronsRight,
        permission: PERMISSION_NAV.sequences,
      },
      {
        title: t("triggers.title"),
        url: `/space/${workspaceId}/triggers`,
        icon: LightbulbIcon,
        permission: "superAdmin",
      },
      {
        title: t("webhooks.title"),
        url: `/space/${workspaceId}/webhooks`,
        icon: WebhookIcon,
        permission: "superAdmin",
      },
      {
        title: t("mediaLibrary.title"),
        url: `/space/${workspaceId}/media-library`,
        icon: ImagesIcon,
        permission: PERMISSION_NAV.contacts,
      },
      {
        title: t("agentReports.title"),
        url: `/space/${workspaceId}/reports`,
        icon: ChartColumnIcon,
        permission: "reports",
      },
      {
        title: t("tools.title"),
        url: `/space/${workspaceId}/tools`,
        icon: WrenchIcon,
        permission: PERMISSION_NAV.flows,
      },
      {
        title: t("settings.title"),
        url: `/space/${workspaceId}/settings/general`,
        icon: SlidersHorizontalIcon,
        permission: "superAdmin",
      },
    ] satisfies SidebarNavItem[],
  }

  // Super Admins reach Team users through Settings. Someone who was only
  // given "Create users" / "Edit users" has no Settings, so they get the
  // standalone page instead.
  const teamUsersItems =
    !hasWorkspacePermission(permissions, "superAdmin") &&
    (canManageTeamUsers(permissions, "create") ||
      canManageTeamUsers(permissions, "update"))
      ? [
          {
            title: t("teamUsers.title"),
            url: `/space/${workspaceId}/team-users`,
            icon: UserCogIcon,
          },
        ]
      : []

  // Unread chats next to "Inbox", kept fresh while the page stays open.
  const inboxUrl = `/space/${workspaceId}/inbox`
  const { data: unread } = useQuery(
    orpc.conversationsAPI.countUnreadConversationsAuthenticatedAPI.queryOptions(
      {
        input: { workspaceId },
        enabled: hasContactsAccess(permissions) && !scheduledForDeletion,
        refetchInterval: UNREAD_REFRESH_MS,
        refetchOnWindowFocus: true,
      },
    ),
  )
  const unreadCount = unread?.count ?? 0

  const navMain = [
    ...data.navMain.filter((item) =>
      // Items gated on the `contacts` flag (Contacts, Inbox) use the shared
      // contacts-access rule, which also admits assigned-only members.
      item.permission === PERMISSION_NAV.contacts
        ? hasContactsAccess(permissions)
        : hasWorkspacePermission(permissions, item.permission),
    ),
    ...teamUsersItems,
  ].map((item) => ({
    ...item,
    ...(item.url === inboxUrl && unreadCount > 0
      ? {
          badge: {
            count: unreadCount,
            cap: UNREAD_COUNT_CAP,
            label: t("messages.unreadChats", { count: unreadCount }),
          },
        }
      : {}),
    disabled:
      scheduledForDeletion && !item.url.endsWith(SETTINGS_GENERAL_URL_SEGMENT),
  }))

  return (
    <Sidebar collapsible="icon" {...props}>
      <SidebarHeader className="gap-0 px-0 py-0">
        <Link
          className="flex h-12 items-center justify-center border-b"
          href="/"
        >
          <BrandIcon alt="Brand" />
        </Link>
        <div className="border-b px-1">
          <WorkspaceSwitcher workspaces={allWorkspaces} />
        </div>
      </SidebarHeader>
      <SidebarContent>
        <NavMain
          disabledTooltip={t("workspace.deletion.navDisabledTooltip")}
          items={navMain}
        />
      </SidebarContent>
      <SidebarFooter>
        <NavUsage
          metrics={quota.metrics}
          planStatus={quota.planStatus}
          trialEndsAt={quota.trialEndsAt}
        />
        <NavUser
          isPlatformAdmin={isPlatformAdmin}
          isSuperAdmin={isSuperAdmin}
          planName={quota.planName}
          user={data.user}
        />
        <NavHelp />
      </SidebarFooter>
    </Sidebar>
  )
}
