import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  findConversation: vi.fn(),
  listContactInboxes: vi.fn(),
  listIntegrations: vi.fn(),
  findWorkspace: vi.fn(),
  findConversationByUser: vi.fn(),
  listMessages: vi.fn(),
  bulkImportMessages: vi.fn(),
  applyActivity: vi.fn(),
  addBulk: vi.fn(),
}))

vi.mock("@chatbotx.io/business", () => ({
  extractContactInfo: vi.fn(() => ({})),
  conversationService: { findByUncached: mocks.findConversation },
  contactInboxService: { listByContactIdUncached: mocks.listContactInboxes },
  messengerIntegrationService: { findByWorkspaceId: mocks.listIntegrations },
  workspaceService: { find: mocks.findWorkspace },
}))

vi.mock("@chatbotx.io/worker-config", () => ({
  IntegrationJobAction: {
    coexistAttachmentDownload: "coexistAttachmentDownload",
  },
  integrationQueue: { addBulk: mocks.addBulk },
}))

vi.mock("@chatbotx.io/integration-messenger/apis/sync", () => ({
  findConversationByUser: mocks.findConversationByUser,
  listMessages: mocks.listMessages,
}))

vi.mock("../src/integration/handlers/coexist/bulk-historical-import", () => ({
  bulkImportMessages: mocks.bulkImportMessages,
  applyCoexistActivityUpdates: mocks.applyActivity,
  createHistoricalIdFactory: () => () => "id",
  maxNumericId: (a: string | null, b: string | null) => b ?? a,
}))

const { coexistMessengerConversationSync } = await import(
  "../src/integration/handlers/coexist/messenger-conversation-sync"
)

const workspaceId = "ws-1"
const conversationId = "conv-1"
const PAGE_ID = "page-1"
const RECENT = new Date(Date.now() - 60 * 60 * 1000).toISOString()

const integration = {
  id: "integration-1",
  inboxId: "inbox-messenger",
  pageId: PAGE_ID,
  coexistAiReadsSyncedHistory: false,
  auth: { tokens: { accessToken: "token" }, metadata: { version: "v20.0" } },
}

describe("coexistMessengerConversationSync", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.findConversation.mockResolvedValue({
      id: conversationId,
      contactId: "contact-1",
    })
    mocks.listContactInboxes.mockResolvedValue([
      { id: "ci-webchat", inboxId: "inbox-webchat", sourceId: "guest" },
      { id: "ci-messenger", inboxId: "inbox-messenger", sourceId: "psid-9" },
    ])
    mocks.listIntegrations.mockResolvedValue([integration])
    mocks.findWorkspace.mockResolvedValue({ targetCountry: null })
    mocks.findConversationByUser.mockResolvedValue({
      conversation: { id: "t_thread", updated_time: RECENT },
    })
    mocks.listMessages.mockResolvedValue({
      data: [
        {
          id: "m-1",
          message: "hello",
          from: { id: "psid-9", name: "Customer" },
          created_time: RECENT,
        },
      ],
      after: undefined,
    })
    mocks.bulkImportMessages.mockResolvedValue({
      importedMessages: 1,
      skippedMessages: 0,
      insertedAttachmentIds: ["att-1"],
      newestMessageAt: new Date(RECENT),
      oldestMessageAt: new Date(RECENT),
      newestIncomingMessageAt: new Date(RECENT),
      newestMessageId: "900",
    })
    mocks.applyActivity.mockResolvedValue(undefined)
    mocks.addBulk.mockResolvedValue(undefined)
  })

  it("asks Graph for the contact's own thread and imports it into this conversation", async () => {
    await coexistMessengerConversationSync({ workspaceId, conversationId })

    // The Messenger identity, not the webchat one, and no /conversations walk.
    expect(mocks.findConversationByUser).toHaveBeenCalledWith(
      expect.objectContaining({ pageId: PAGE_ID, userId: "psid-9" }),
    )
    expect(mocks.listMessages).toHaveBeenCalledWith(
      expect.objectContaining({ conversationId: "t_thread" }),
    )
    expect(mocks.bulkImportMessages).toHaveBeenCalledWith(
      expect.objectContaining({
        workspaceId,
        conversationId,
        contactInboxId: "ci-messenger",
        contactId: "contact-1",
      }),
    )
    const [[importArgs]] = mocks.bulkImportMessages.mock.calls as [
      [{ messages: Array<{ sourceId: string }> }],
    ]
    expect(importArgs.messages.map((message) => message.sourceId)).toEqual([
      "m-1",
    ])
    // AI marker advances because the Page did not opt into AI reading history.
    expect(mocks.applyActivity).toHaveBeenCalledWith(
      [expect.objectContaining({ conversationId, aiMarkerMessageId: "900" })],
      { workspaceId },
    )
    expect(mocks.addBulk).toHaveBeenCalledOnce()
  })

  it("is a clean no-op when Messenger has no thread for the contact", async () => {
    mocks.findConversationByUser.mockResolvedValue({ conversation: null })

    await expect(
      coexistMessengerConversationSync({ workspaceId, conversationId }),
    ).resolves.toBeUndefined()

    expect(mocks.listMessages).not.toHaveBeenCalled()
    expect(mocks.bulkImportMessages).not.toHaveBeenCalled()
  })

  it("fails the job when the conversation is not in the workspace", async () => {
    mocks.findConversation.mockResolvedValue(undefined)

    await expect(
      coexistMessengerConversationSync({ workspaceId, conversationId }),
    ).rejects.toThrow("Conversation not found")
    expect(mocks.findConversation).toHaveBeenCalledWith({
      where: { id: conversationId, workspaceId },
    })
    expect(mocks.findConversationByUser).not.toHaveBeenCalled()
  })

  it("fails the job when the contact has no connected Messenger inbox", async () => {
    mocks.listContactInboxes.mockResolvedValue([
      { id: "ci-webchat", inboxId: "inbox-webchat", sourceId: "guest" },
    ])

    await expect(
      coexistMessengerConversationSync({ workspaceId, conversationId }),
    ).rejects.toThrow("not on a connected Messenger Page")
    expect(mocks.findConversationByUser).not.toHaveBeenCalled()
  })
})
