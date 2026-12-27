const NUMERIC_ID_RE = /^\d+$/

/**
 * Public logo of the inbox a contact talks on, or `null` when the channel
 * exposes none. Resolved server-side (`mapConversationContactInboxes`) so the
 * inbox's `sourceId` itself never has to be sent to the browser.
 *
 * A Facebook Page's profile picture is public: Graph redirects
 * `/<pageId>/picture` to it without a token. `Inbox.sourceId` is the Page ID
 * for Messenger; it must be numeric since it ends up in an image URL.
 */
export const resolveInboxLogoUrl = (
  channel: string | null | undefined,
  inboxSourceId: string | null | undefined,
): string | null =>
  channel === "messenger" && inboxSourceId && NUMERIC_ID_RE.test(inboxSourceId)
    ? `https://graph.facebook.com/${inboxSourceId}/picture?type=small`
    : null

type InboxLabelInput = {
  inbox?: { name?: string | null } | null
  inboxLogoUrl?: string | null
}

export type InboxLabel = {
  name: string
  logoUrl: string | null
}

/**
 * The inboxes (connected Pages / numbers) a conversation's contact talks on,
 * one entry per inbox name. `inbox` is typed as always present, but a
 * conversation pushed in over realtime can carry contactInboxes without the
 * joined inbox — hence the defensive reads.
 */
export function selectInboxLabels(
  contactInboxes: readonly InboxLabelInput[] | null | undefined,
): InboxLabel[] {
  const labels = new Map<string, InboxLabel>()
  for (const contactInbox of contactInboxes ?? []) {
    const name = contactInbox.inbox?.name
    if (!name || labels.has(name)) {
      continue
    }
    labels.set(name, { name, logoUrl: contactInbox.inboxLogoUrl ?? null })
  }
  return [...labels.values()]
}
