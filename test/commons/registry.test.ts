import { describe, expect, it } from "vitest"

import { bookmarkName, deepEqual, RTFRegistry, RTFRegistryOptions, sanitizeBookmarkName } from "../../lib/utils"

type Item = { v: number }

function registry(options: Partial<RTFRegistryOptions<Item>> = {}): RTFRegistry<Item> {
  return new RTFRegistry<Item>({ eq: deepEqual, ...options })
}

describe("RTFRegistry", () => {
  it("starts empty", () => {
    const r = registry()

    expect(r.empty).toBe(true)
    expect(r.size).toBe(0)
    expect([...r.entries()]).toEqual([])
  })

  it("generates names from the default prefix and index", () => {
    const r = registry()

    expect(r.register({ v: 1 })).toBe("d0")
    expect(r.register({ v: 2 })).toBe("d1")
    expect(r.size).toBe(2)
    expect(r.empty).toBe(false)
    expect(r.index("d1")).toBe(1)
  })

  it("applies the prefix and startAt options to names and indexes", () => {
    const r = registry({ prefix: "l", startAt: 1 })

    expect(r.register({ v: 1 })).toBe("l1")
    expect(r.register({ v: 2 })).toBe("l2")
    expect(r.index("l1")).toBe(1)
    expect(r.get("l2").item).toEqual({ v: 2 })
    expect(r.registerAsIndex({ v: 3 })).toBe(3)
  })

  it("registers under an explicit alias", () => {
    const r = registry()

    expect(r.register({ v: 1 }, "one")).toBe("one")
    expect(r.get("one")).toEqual({ index: 0, name: "one", item: { v: 1 } })
    expect(r.has("one")).toBe(true)
  })

  it("treats an empty alias as no alias", () => {
    expect(registry().register({ v: 1 }, "")).toBe("d0")
  })

  it("coalesces equal items onto the existing entry", () => {
    const r = registry()

    expect(r.register({ v: 1 }, "a")).toBe("a")
    expect(r.register({ v: 1 })).toBe("a")
    expect(r.register({ v: 1 }, "a")).toBe("a")
    expect(r.size).toBe(1)
  })

  it("adds secondary aliases for equal items", () => {
    const r = registry()

    r.register({ v: 1 }, "a")
    expect(r.register({ v: 1 }, "b")).toBe("b")
    expect(r.size).toBe(1)
    expect(r.has("b")).toBe(true)
    expect(r.get("b")).toBe(r.get("a"))
    expect([...r.entries()].map((e) => e.name)).toEqual(["a"])
  })

  it("never coalesces when eq always returns false", () => {
    const r = new RTFRegistry<Item>({ eq: () => false, prefix: "cm", startAt: 1 })

    expect(r.register({ v: 1 })).toBe("cm1")
    expect(r.register({ v: 1 })).toBe("cm2")
    expect(r.size).toBe(2)
  })

  it("rejects an alias already used by a different item", () => {
    const r = registry()

    r.register({ v: 1 }, "a")
    expect(() => r.register({ v: 2 }, "a")).toThrow('Alias "a" is already in use in this registry.')
  })

  it("rejects a secondary alias already used by another entry", () => {
    const r = registry()

    r.register({ v: 1 }, "a")
    r.register({ v: 2 }, "b")
    expect(() => r.register({ v: 1 }, "b")).toThrow('Alias "b" is already in use in this registry.')
  })

  it("reports unknown aliases", () => {
    const r = registry()

    r.register({ v: 1 }, "a")
    expect(r.has("nope")).toBe(false)
    expect(r.has(null)).toBe(false)
    expect(r.has(undefined)).toBe(false)
    expect(() => r.get("nope")).toThrow('Alias "nope" not found in this registry.')
    expect(() => r.get(undefined)).toThrow('Alias "undefined" not found in this registry.')
    expect(() => r.index("nope")).toThrow('Alias "nope" not found in this registry.')
  })

  it("checks item existence with eq", () => {
    const r = registry()

    r.register({ v: 1 })
    expect(r.exists({ v: 1 })).toBe(true)
    expect(r.exists({ v: 2 })).toBe(false)
  })

  it("iterates entries in insertion order", () => {
    const r = registry({ startAt: 5 })

    r.register({ v: 3 }, "c")
    r.register({ v: 1 })
    r.register({ v: 2 }, "b")
    expect([...r.entries()]).toEqual([
      { index: 5, name: "c", item: { v: 3 } },
      { index: 6, name: "d6", item: { v: 1 } },
      { index: 7, name: "b", item: { v: 2 } },
    ])
  })

  it("returns the index of a registered item", () => {
    const r = registry({ startAt: 2 })

    expect(r.registerAsIndex({ v: 1 }, "a")).toBe(2)
    expect(r.registerAsIndex({ v: 1 })).toBe(2)
    expect(r.registerAsIndex({ v: 2 })).toBe(3)
  })

  describe("copyFrom", () => {
    it("copies entries and aliases", () => {
      const source = registry()

      source.register({ v: 1 }, "a")
      source.register({ v: 1 }, "alias")
      source.register({ v: 2 })

      const target = registry()

      target.copyFrom(source)
      expect([...target.entries()]).toEqual([...source.entries()])
      expect(target.get("alias").item).toEqual({ v: 1 })
      expect(target.get("d1").item).toEqual({ v: 2 })
    })

    it("deep-copies items so the copies are independent", () => {
      const source = registry()

      source.register({ v: 1 }, "a")

      const target = registry()

      target.copyFrom(source)
      target.get("a").item.v = 42
      target.register({ v: 2 }, "b")
      expect(source.get("a").item).toEqual({ v: 1 })
      expect(source.has("b")).toBe(false)
    })

    it("keeps the target options", () => {
      const source = registry({ prefix: "s" })

      source.register({ v: 1 })

      const target = registry({ prefix: "t" })

      target.copyFrom(source)
      expect(target.register({ v: 2 })).toBe("t1")
    })
  })
})

describe("regressions", () => {
  it("a secondary alias resolves to its entry when startAt > 0", () => {
    const r = registry({ prefix: "l", startAt: 1 })

    r.register({ v: 1 }, "a")
    r.register({ v: 2 }, "x")
    r.register({ v: 1 }, "b")
    expect(r.get("b").item).toEqual({ v: 1 })
  })

  it("re-registering an item under its secondary alias returns the alias", () => {
    const r = registry()

    r.register({ v: 1 }, "a")
    r.register({ v: 1 }, "b")
    expect(r.register({ v: 1 }, "b")).toBe("b")
  })

  it("a generated name skips names used by explicit aliases", () => {
    const r = registry()

    r.register({ v: 1 }, "d1")

    const name = r.register({ v: 2 })

    expect(r.get(name).item).toEqual({ v: 2 })
  })
})

describe("bookmark names", () => {
  it("keeps valid names and makes others valid for Word: letters, digits and underscores, starting with a letter, at most 40 characters", () => {
    const taken = new Set<string>()

    expect(sanitizeBookmarkName("intro", taken)).toBe("intro")
    expect(sanitizeBookmarkName("1 Intro é", taken)).toBe("bk_1_Intro_e")
    expect(sanitizeBookmarkName("x".repeat(50), taken)).toBe("x".repeat(40))
    expect(sanitizeBookmarkName("", taken)).toBe("bk_")
  })

  it("makes names unique (Word compares bookmark names without case), within 40 characters", () => {
    const taken = new Set<string>()

    expect(["a-b", "a b", "A_B", "y".repeat(45), "y".repeat(41)].map((name) => sanitizeBookmarkName(name, taken))).toEqual([
      "a_b",
      "a_b_2",
      "A_B_3",
      "y".repeat(40),
      "y".repeat(38) + "_2",
    ])
  })

  it("names each bookmark of a registry once, whatever alias refers to it", () => {
    const bookmarks = new RTFRegistry<string>({ eq: (a, b) => a === b, prefix: "bk" })

    bookmarks.register("Über uns", "about")
    bookmarks.register("Über uns", "alias")
    bookmarks.register("Uber-uns", "other")

    expect(["about", "alias", "other"].map((alias) => bookmarkName(bookmarks, alias))).toEqual(["Uber_uns", "Uber_uns", "Uber_uns_2"])
  })
})
