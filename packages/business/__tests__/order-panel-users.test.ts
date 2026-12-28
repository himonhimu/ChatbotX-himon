import { describe, expect, it } from "vitest"
import { normalizePanelUserIds } from "../src/order-panel/panel-users"

describe("normalizePanelUserIds", () => {
  it("keeps whole positive ids keyed by a numeric user id", () => {
    expect(
      normalizePanelUserIds({
        "11837573962350592": 7,
        "22": 0,
        "33": -4,
        "44": 1.5,
        "55": "9",
        "not-a-user": 3,
        "66": 3_000_000_000,
      }),
    ).toEqual({ "11837573962350592": 7 })
  })

  it("answers an empty list for anything that is not an object", () => {
    expect(normalizePanelUserIds(null)).toEqual({})
    expect(normalizePanelUserIds("7")).toEqual({})
  })
})
