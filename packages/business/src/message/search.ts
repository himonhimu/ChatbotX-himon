import {
  type MessageSearchRow,
  messageSearchRepository,
} from "@chatbotx.io/database/repositories"

export const MESSAGE_SEARCH_LIMITS = {
  minKeyword: 2,
  maxKeyword: 100,
  results: 30,
  excerpt: 140,
} as const

export type MessageSearchHit = Omit<MessageSearchRow, "text"> & {
  /** The part of the message around the match, cut to a readable length. */
  excerpt: string
}

const LIKE_SPECIAL_RE = /[\\%_]/g
const WHITESPACE_RE = /\s+/g

/** The keyword as typed, trimmed; `null` when too short to search for. */
export function normalizeSearchKeyword(keyword: string): string | null {
  const trimmed = keyword.trim().slice(0, MESSAGE_SEARCH_LIMITS.maxKeyword)
  return trimmed.length >= MESSAGE_SEARCH_LIMITS.minKeyword ? trimmed : null
}

/** An ILIKE "contains" pattern where the keyword's own `%`/`_` match literally. */
export function containsPattern(keyword: string): string {
  return `%${keyword.replace(LIKE_SPECIAL_RE, (char) => `\\${char}`)}%`
}

/**
 * Cuts a message down to the stretch around the first match, so the match is
 * visible in a one-line preview however long the message is.
 */
export function excerptAround(
  text: string,
  keyword: string,
  max: number = MESSAGE_SEARCH_LIMITS.excerpt,
): string {
  const flat = text.replace(WHITESPACE_RE, " ").trim()
  if (flat.length <= max) {
    return flat
  }
  const at = flat.toLowerCase().indexOf(keyword.toLowerCase())
  const lead = Math.floor((max - keyword.length) / 3)
  const start = at <= lead ? 0 : Math.min(at - lead, flat.length - max)
  const end = Math.min(flat.length, start + max)
  return `${start > 0 ? "…" : ""}${flat.slice(start, end).trim()}${end < flat.length ? "…" : ""}`
}

export const messageSearchService = {
  /** Newest messages in the workspace whose text contains the keyword. */
  async search(input: {
    workspaceId: string
    keyword: string
    inboxId?: string
  }): Promise<MessageSearchHit[]> {
    const keyword = normalizeSearchKeyword(input.keyword)
    if (!keyword) {
      return []
    }
    const rows = await messageSearchRepository.searchByText({
      workspaceId: input.workspaceId,
      pattern: containsPattern(keyword),
      inboxId: input.inboxId,
      limit: MESSAGE_SEARCH_LIMITS.results,
    })
    return rows.map(({ text, ...row }) => ({
      ...row,
      excerpt: excerptAround(text ?? "", keyword),
    }))
  },
}
