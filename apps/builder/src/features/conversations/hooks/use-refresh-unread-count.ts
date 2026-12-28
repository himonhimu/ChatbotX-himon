import { useQueryClient } from "@tanstack/react-query"
import { useCallback } from "react"
import { orpc } from "@/lib/orpc/query"

/** Reloads the sidebar's unread count, after a chat was read or marked. */
export function useRefreshUnreadCount(): () => void {
  const queryClient = useQueryClient()
  return useCallback(() => {
    queryClient.invalidateQueries({
      queryKey:
        orpc.conversationsAPI.countUnreadConversationsAuthenticatedAPI.key(),
    })
  }, [queryClient])
}
