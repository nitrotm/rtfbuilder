import { describe, expect, it } from "vitest"

import { RTFBorder } from "../../lib"
import { mergeCellBorders, pt } from "../../lib/utils"

const T: Partial<RTFBorder> = { style: "single", width: pt(1) } // table
const R: Partial<RTFBorder> = { style: "double", width: pt(2) } // row
const C: Partial<RTFBorder> = { style: "dotted", width: pt(3) } // cell
const H: Partial<RTFBorder> = { style: "dashed", width: pt(4) } // inside horizontal
const V: Partial<RTFBorder> = { style: "wave", width: pt(5) } // inside vertical

// position flags: [isFirstRow, isLastRow, isFirstCell, isLastCell]
const TOP_LEFT = [true, false, true, false] as const
const MIDDLE = [false, false, false, false] as const
const BOTTOM_RIGHT = [false, true, false, true] as const
const SINGLE = [true, true, true, true] as const

describe("mergeCellBorders", () => {
  it("returns undefined when no border applies", () => {
    expect(mergeCellBorders()).toBeUndefined()
    expect(mergeCellBorders({}, {}, {}, ...SINGLE)).toBeUndefined()
  })

  it("uses cell borders on every side", () => {
    expect(mergeCellBorders({}, {}, { top: C, right: C, bottom: C, left: C }, ...MIDDLE)).toEqual({ top: C, right: C, bottom: C, left: C })
  })

  it("prefers cell over row over table for top and bottom", () => {
    expect(mergeCellBorders({ top: T, bottom: T }, { top: R, bottom: R }, { top: C, bottom: C }, ...SINGLE)).toEqual({ top: C, bottom: C })
    expect(mergeCellBorders({ top: T, bottom: T }, { top: R, bottom: R }, {}, ...SINGLE)).toEqual({ top: R, bottom: R })
    expect(mergeCellBorders({ top: T, bottom: T }, {}, {}, ...SINGLE)).toEqual({ top: T, bottom: T })
  })

  it("applies the table outer borders only on the outer rows and cells", () => {
    const table = { top: T, right: T, bottom: T, left: T }

    expect(mergeCellBorders(table, {}, {}, ...TOP_LEFT)).toEqual({ top: T, left: T })
    expect(mergeCellBorders(table, {}, {}, ...BOTTOM_RIGHT)).toEqual({ bottom: T, right: T })
    expect(mergeCellBorders(table, {}, {}, ...MIDDLE)).toBeUndefined()
  })

  it("applies the inside borders between rows and cells", () => {
    const table = { top: T, right: T, bottom: T, left: T, horizontal: H, vertical: V }

    expect(mergeCellBorders(table, {}, {}, ...MIDDLE)).toEqual({ top: H, bottom: H, left: V, right: V })
    expect(mergeCellBorders(table, {}, {}, ...TOP_LEFT)).toEqual({ top: T, bottom: H, left: T, right: V })
    expect(mergeCellBorders(table, {}, {}, ...BOTTOM_RIGHT)).toEqual({ top: H, bottom: T, left: V, right: T })
  })

  it("prefers row outer borders over table outer borders on the outer cells", () => {
    expect(mergeCellBorders({ left: T, right: T }, { left: R, right: R }, {}, ...SINGLE)).toEqual({ left: R, right: R })
  })

  it("prefers row inside vertical borders over the table ones", () => {
    expect(mergeCellBorders({ vertical: V }, { vertical: R }, {}, ...MIDDLE)).toEqual({ left: R, right: R })
  })

  it("prefers cell left/right borders over everything", () => {
    expect(mergeCellBorders({ left: T, right: T, vertical: V }, { left: R, right: R, vertical: R }, { left: C, right: C }, ...SINGLE)).toEqual({
      left: C,
      right: C,
    })
  })
})

describe("known bugs", () => {
  it.fails("bug: row horizontal border is used for the left and right sides", () => {
    const merged = mergeCellBorders({}, { horizontal: H }, {}, ...MIDDLE)

    expect({ left: merged?.left, right: merged?.right }).toEqual({ left: undefined, right: undefined })
  })

  it.fails("bug: inside borders are drawn on the outer edges when the outer border is unset", () => {
    // A table with only inside borders should have no border around it
    expect(mergeCellBorders({ horizontal: H, vertical: V }, {}, {}, ...SINGLE)).toBeUndefined()
  })
})
