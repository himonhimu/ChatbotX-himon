import { beforeEach, describe, expect, test, vi } from "vitest"

const mocks = vi.hoisted(() => ({
  createRun: vi.fn(),
  findLiveRun: vi.fn(),
  findIntegrationForCoexist: vi.fn(),
  findLiveInboxRun: vi.fn(),
  listLiveRunsForWorkspace: vi.fn(),
  markLiveRunDueForResume: vi.fn(),
  integrationQueueAdd: vi.fn(),
  setIntegrationCoexistEnabled: vi.fn(),
  tearDownActiveRunsForIntegration: vi.fn(),
  transaction: vi.fn(),
}))

vi.mock("@chatbotx.io/database/client", () => ({
  db: {
    transaction: mocks.transaction,
  },
}))

vi.mock("@chatbotx.io/database/repositories", () => ({
  coexistSyncRunRepository: {
    claimRunWithNewToken: vi.fn(),
    createRun: mocks.createRun,
    findIntegrationForCoexist: mocks.findIntegrationForCoexist,
    findLiveRun: mocks.findLiveRun,
    findLiveInboxRun: mocks.findLiveInboxRun,
    listLiveRunsForWorkspace: mocks.listLiveRunsForWorkspace,
    markLiveRunDueForResume: mocks.markLiveRunDueForResume,
    findResumeCeiling: vi.fn(),
    findRunById: vi.fn(),
    markFailed: vi.fn(),
    markMaxAttemptsFailed: vi.fn(),
    markPartial: vi.fn(),
    markSucceeded: vi.fn(),
    pickDueRuns: vi.fn(),
    setIntegrationCoexistEnabled: mocks.setIntegrationCoexistEnabled,
    tearDownActiveRunsForIntegration: mocks.tearDownActiveRunsForIntegration,
    updateProgress: vi.fn(),
  },
}))

vi.mock("@chatbotx.io/redis", () => ({
  invalidateCacheByTags: vi.fn(),
}))

vi.mock("../src/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}))

vi.mock("@chatbotx.io/worker-config", () => ({
  IntegrationJobAction: {
    coexistInstagramSync: "coexistInstagramSync",
    coexistMessengerSync: "coexistMessengerSync",
    coexistWhatsappFlush: "coexistWhatsappFlush",
  },
  integrationQueue: {
    add: (...args: unknown[]) => mocks.integrationQueueAdd(...args),
  },
  buildCoexistRunJobId: ({
    runId,
    attempts,
    suffix,
  }: {
    runId: string
    attempts: number
    suffix?: string
  }) => `coexist-run-${runId}-${attempts}${suffix ?? ""}`,
}))

const MANUAL_RESUME_JOB_ID = /^coexist-run-run-2-2-manual-/

const { coexistJobStrategies, coexistService } = await import(
  "../src/coexist/service"
)

const tx = { tx: true }

describe("coexistService", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.transaction.mockImplementation(
      async (callback: (client: unknown) => Promise<unknown>) =>
        await callback(tx),
    )
    mocks.setIntegrationCoexistEnabled.mockResolvedValue({
      id: "integration-1",
      channel: "instagram",
    })
    mocks.findIntegrationForCoexist.mockResolvedValue({
      id: "integration-1",
      channel: "instagram",
    })
    mocks.createRun.mockResolvedValue({ id: "run-1" })
    mocks.findLiveRun.mockResolvedValue(null)
    mocks.tearDownActiveRunsForIntegration.mockResolvedValue(undefined)
  })

  test("enable flips the integration flag and creates an init run in one transaction", async () => {
    await expect(
      coexistService.enable({
        workspaceId: "workspace-1",
        integrationId: "integration-1",
        channel: "instagram",
      }),
    ).resolves.toEqual({ success: true, runId: "run-1" })

    expect(mocks.transaction).toHaveBeenCalledOnce()
    expect(mocks.findIntegrationForCoexist).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      integrationId: "integration-1",
      channel: "instagram",
      tx,
    })
    expect(mocks.setIntegrationCoexistEnabled).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      integrationId: "integration-1",
      channel: "instagram",
      enabled: true,
      tx,
    })
    expect(mocks.createRun).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      integrationId: "integration-1",
      channel: "instagram",
      triggerSource: "popup-enable",
      tx,
    })
  })

  test("enable returns not_found when the integration is invalid or not native Instagram", async () => {
    mocks.findIntegrationForCoexist.mockResolvedValueOnce(null)

    await expect(
      coexistService.enable({
        workspaceId: "workspace-1",
        integrationId: "integration-facebook-1",
        channel: "instagram",
      }),
    ).resolves.toEqual({ success: false, reason: "not_found" })

    expect(mocks.createRun).not.toHaveBeenCalled()
  })

  test("enable does not preflight quota for coexist channels", async () => {
    await expect(
      coexistService.enable({
        workspaceId: "workspace-1",
        integrationId: "integration-1",
        channel: "messenger",
      }),
    ).resolves.toEqual({ success: true, runId: "run-1" })

    expect(mocks.setIntegrationCoexistEnabled).toHaveBeenCalled()
    expect(mocks.createRun).toHaveBeenCalled()
  })

  test("enable persists the picked sync scope on the new run", async () => {
    await coexistService.enable({
      workspaceId: "workspace-1",
      integrationId: "integration-1",
      channel: "messenger",
      syncScope: { mode: "recent", conversationLimit: 50 },
    })
    expect(mocks.createRun).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversationLimit: 50,
        syncFromAt: undefined,
      }),
    )

    const since = new Date("2026-01-01T00:00:00.000Z")
    await coexistService.enable({
      workspaceId: "workspace-1",
      integrationId: "integration-1",
      channel: "messenger",
      syncScope: { mode: "since", since },
    })
    expect(mocks.createRun).toHaveBeenLastCalledWith(
      expect.objectContaining({
        conversationLimit: undefined,
        syncFromAt: since,
      }),
    )
  })

  test("enable refuses a scoped sync while another run is live, rather than answering with the old run", async () => {
    mocks.findLiveRun.mockResolvedValueOnce({
      id: "run-live",
      status: "running",
    })

    await expect(
      coexistService.enable({
        workspaceId: "workspace-1",
        integrationId: "integration-1",
        channel: "messenger",
        syncScope: { mode: "recent", conversationLimit: 50 },
      }),
    ).resolves.toEqual({ success: false, reason: "already_running" })

    expect(mocks.createRun).not.toHaveBeenCalled()
  })

  // Re-confirming the popup while a WhatsApp run is parked in
  // `waiting` used to create a SECOND live run — the partial unique index only
  // dedups `init`. The buffer flush then picked the newest and the older run
  // lingered until the 24h timeout closed it `partial`/`history_timeout`.
  test("enable reuses a run already parked in `waiting` instead of creating a second", async () => {
    mocks.findIntegrationForCoexist.mockResolvedValue({
      id: "integration-1",
      channel: "whatsapp",
    })
    mocks.setIntegrationCoexistEnabled.mockResolvedValue({
      id: "integration-1",
      channel: "whatsapp",
    })
    mocks.findLiveRun.mockResolvedValue({
      id: "run-waiting",
      status: "waiting",
    })

    await expect(
      coexistService.enable({
        workspaceId: "workspace-1",
        integrationId: "integration-1",
        channel: "whatsapp",
      }),
    ).resolves.toEqual({ success: true, runId: "run-waiting" })

    expect(mocks.createRun).not.toHaveBeenCalled()
    // The flag flip still happens — re-enabling must be idempotent, not a no-op.
    expect(mocks.setIntegrationCoexistEnabled).toHaveBeenCalledWith(
      expect.objectContaining({ enabled: true }),
    )
    expect(mocks.findLiveRun).toHaveBeenCalledWith({
      integrationId: "integration-1",
      channel: "whatsapp",
      tx,
    })
  })

  test("enable reuses a run already `running`", async () => {
    mocks.findLiveRun.mockResolvedValue({
      id: "run-running",
      status: "running",
    })

    await expect(
      coexistService.enable({
        workspaceId: "workspace-1",
        integrationId: "integration-1",
        channel: "instagram",
      }),
    ).resolves.toEqual({ success: true, runId: "run-running" })

    expect(mocks.createRun).not.toHaveBeenCalled()
  })

  test("disable flips the flag off and tears down active runs", async () => {
    await expect(
      coexistService.disable({
        workspaceId: "workspace-1",
        integrationId: "integration-1",
        channel: "messenger",
      }),
    ).resolves.toEqual({ success: true })

    expect(mocks.setIntegrationCoexistEnabled).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      integrationId: "integration-1",
      channel: "messenger",
      enabled: false,
      tx,
    })
    expect(mocks.tearDownActiveRunsForIntegration).toHaveBeenCalledWith({
      channel: "messenger",
      integrationId: "integration-1",
      currentError: "Coexist disabled",
      tx,
    })
  })

  test("strategy registry covers pull and buffered coexist channels", () => {
    expect(coexistJobStrategies).toEqual({
      messenger: { mode: "pull", action: "coexistMessengerSync" },
      instagram: { mode: "pull", action: "coexistInstagramSync" },
      whatsapp: { mode: "buffered", action: "coexistWhatsappFlush" },
    })
  })

  test("listLiveInboxProgress maps live rows into inbox DTO fields", async () => {
    mocks.listLiveRunsForWorkspace.mockResolvedValue([
      {
        id: "run-2",
        channel: "messenger",
        status: "running",
        currentStep: "phase=contacts page 2 processed",
        currentError:
          "Facebook rate limit (BUC). Waiting 40s before the next page.",
        currentPageNumber: 0,
        importedContactCount: 3,
        importedMessageCount: 0,
        messengerSyncPhase: "contacts",
        lastHeartbeatAt: null,
      },
    ])

    await expect(
      coexistService.listLiveInboxProgress({ workspaceId: "workspace-1" }),
    ).resolves.toEqual([
      {
        id: "run-2",
        channel: "messenger",
        status: "running",
        phase: "contacts",
        importedContactCount: 3,
        importedMessageCount: 0,
        currentPageNumber: 2,
        currentStep: "phase=contacts page 2 processed",
        currentError:
          "Facebook rate limit (BUC). Waiting 40s before the next page.",
        lastHeartbeatAt: null,
      },
    ])
    expect(mocks.listLiveRunsForWorkspace).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
    })
  })

  test("resumeStaleInboxRun parks a stale run in init and enqueues Messenger sync", async () => {
    const staleAt = new Date(Date.now() - 5 * 60 * 1000)
    mocks.findLiveInboxRun.mockResolvedValue({
      id: "run-2",
      channel: "messenger",
      status: "running",
      integrationId: "integration-1",
      workspaceId: "workspace-1",
      attempts: 2,
      lastHeartbeatAt: staleAt,
    })
    mocks.markLiveRunDueForResume.mockResolvedValue({
      id: "run-2",
      channel: "messenger",
      status: "init",
      integrationId: "integration-1",
      workspaceId: "workspace-1",
      attempts: 2,
      lastHeartbeatAt: staleAt,
    })
    mocks.integrationQueueAdd.mockResolvedValue(undefined)

    await expect(
      coexistService.resumeStaleInboxRun({
        workspaceId: "workspace-1",
        runId: "run-2",
      }),
    ).resolves.toEqual({ success: true })

    expect(mocks.markLiveRunDueForResume).toHaveBeenCalledWith({
      workspaceId: "workspace-1",
      runId: "run-2",
    })
    expect(mocks.integrationQueueAdd).toHaveBeenCalledWith(
      "coexistMessengerSync",
      {
        type: "coexistMessengerSync",
        data: {
          runId: "run-2",
          integrationId: "integration-1",
          workspaceId: "workspace-1",
        },
      },
      expect.objectContaining({
        jobId: expect.stringMatching(MANUAL_RESUME_JOB_ID),
      }),
    )
  })

  test("resumeStaleInboxRun is a no-op when the run is still heartbeating", async () => {
    mocks.findLiveInboxRun.mockResolvedValue({
      id: "run-2",
      channel: "messenger",
      status: "running",
      integrationId: "integration-1",
      workspaceId: "workspace-1",
      attempts: 2,
      lastHeartbeatAt: new Date(),
    })

    await expect(
      coexistService.resumeStaleInboxRun({
        workspaceId: "workspace-1",
        runId: "run-2",
      }),
    ).resolves.toEqual({ success: true })

    expect(mocks.markLiveRunDueForResume).not.toHaveBeenCalled()
    expect(mocks.integrationQueueAdd).not.toHaveBeenCalled()
  })

  test("resumeStaleInboxRun returns not_found when the run is not in the workspace", async () => {
    mocks.findLiveInboxRun.mockResolvedValue(null)

    await expect(
      coexistService.resumeStaleInboxRun({
        workspaceId: "workspace-1",
        runId: "missing",
      }),
    ).resolves.toEqual({ success: false, reason: "not_found" })
  })

  test("resumeStaleInboxRun still succeeds when enqueue fails after parking init", async () => {
    const staleAt = new Date(Date.now() - 5 * 60 * 1000)
    mocks.findLiveInboxRun.mockResolvedValue({
      id: "run-2",
      channel: "messenger",
      status: "running",
      integrationId: "integration-1",
      workspaceId: "workspace-1",
      attempts: 2,
      lastHeartbeatAt: staleAt,
    })
    mocks.markLiveRunDueForResume.mockResolvedValue({
      id: "run-2",
      channel: "messenger",
      status: "init",
      integrationId: "integration-1",
      workspaceId: "workspace-1",
      attempts: 2,
      lastHeartbeatAt: staleAt,
    })
    mocks.integrationQueueAdd.mockRejectedValue(new Error("Redis down"))

    await expect(
      coexistService.resumeStaleInboxRun({
        workspaceId: "workspace-1",
        runId: "run-2",
      }),
    ).resolves.toEqual({ success: true })
  })
})
