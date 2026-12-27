import {
  DEFAULT_LEAD_STAGE,
  leadStages,
  resolveLeadStage,
} from "@chatbotx.io/database/partials"
import { describe, expect, it } from "vitest"

describe("resolveLeadStage", () => {
  it("defaults to intake when nothing is stored", () => {
    expect(DEFAULT_LEAD_STAGE).toBe("intake")
    expect(resolveLeadStage(null)).toBe("intake")
    expect(resolveLeadStage(undefined)).toBe("intake")
    expect(resolveLeadStage({})).toBe("intake")
    expect(resolveLeadStage({ challenge: { type: "step" } })).toBe("intake")
  })

  it("returns every known stored stage", () => {
    for (const stage of leadStages) {
      expect(resolveLeadStage({ leadStage: stage })).toBe(stage)
    }
  })

  it("ignores unknown or malformed values", () => {
    expect(resolveLeadStage({ leadStage: "won" })).toBe("intake")
    expect(resolveLeadStage({ leadStage: 3 })).toBe("intake")
    expect(resolveLeadStage("qualified")).toBe("intake")
  })
})
