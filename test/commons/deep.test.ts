import { describe, expect, it } from "vitest"

import { deepCopy, deepEqual } from "../../lib/utils"

describe("deepEqual", () => {
  it("compares primitives", () => {
    expect(deepEqual(1, 1)).toBe(true)
    expect(deepEqual("a", "a")).toBe(true)
    expect(deepEqual(1, 2)).toBe(false)
    expect(deepEqual(1, "1")).toBe(false)
    expect(deepEqual(undefined, undefined)).toBe(true)
    expect(deepEqual(null, null)).toBe(true)
    expect(deepEqual(null, {})).toBe(false)
    expect(deepEqual({}, null)).toBe(false)
    expect(deepEqual(undefined, null)).toBe(false)
  })

  it("compares nested objects by value", () => {
    expect(deepEqual({ red: 1, green: 2, blue: 3 }, { blue: 3, green: 2, red: 1 })).toBe(true)
    expect(deepEqual({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 2 }] } })).toBe(true)
    expect(deepEqual({ a: { b: [1, { c: 2 }] } }, { a: { b: [1, { c: 3 }] } })).toBe(false)
  })

  it("requires the same keys", () => {
    expect(deepEqual({ a: 1 }, { a: 1, b: 2 })).toBe(false)
    expect(deepEqual({ a: 1, b: 2 }, { a: 1 })).toBe(false)
    expect(deepEqual({ a: undefined }, {})).toBe(false)
    expect(deepEqual({ a: 1, b: undefined }, { a: 1, c: undefined })).toBe(false)
  })

  it("compares arrays element by element", () => {
    expect(deepEqual([1, 2, 3], [1, 2, 3])).toBe(true)
    expect(deepEqual([1, 2, 3], [3, 2, 1])).toBe(false)
    expect(deepEqual([1, 2], [1, 2, 3])).toBe(false)
    expect(deepEqual([], {})).toBe(false)
    expect(deepEqual({ 0: "a" }, ["a"])).toBe(false)
  })

  it("compares typed arrays by content", () => {
    expect(deepEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2]))).toBe(true)
    expect(deepEqual(new Uint8Array([1, 2]), new Uint8Array([1, 3]))).toBe(false)
    expect(deepEqual(new Uint8Array([1, 2]), new Uint8Array([1, 2, 3]))).toBe(false)
  })
})

describe("deepCopy", () => {
  it("returns primitives as-is", () => {
    expect(deepCopy(1)).toBe(1)
    expect(deepCopy("a")).toBe("a")
    expect(deepCopy(null)).toBe(null)
    expect(deepCopy(undefined)).toBe(undefined)
  })

  it("copies nested objects and arrays", () => {
    const source = { a: { b: [1, { c: 2 }] }, d: "x" }
    const copy = deepCopy(source)

    expect(copy).toEqual(source)
    expect(copy).not.toBe(source)
    expect(copy.a).not.toBe(source.a)
    expect(copy.a.b).not.toBe(source.a.b)
    ;(copy.a.b[1] as { c: number }).c = 3
    expect(source.a.b[1]).toEqual({ c: 2 })
  })

  it("copies dates", () => {
    const source = { when: new Date("2024-01-15T10:30:00Z") }
    const copy = deepCopy(source)

    expect(copy.when).toBeInstanceOf(Date)
    expect(copy.when).not.toBe(source.when)
    expect(copy.when.getTime()).toBe(source.when.getTime())
  })

  it("skips inherited properties", () => {
    const proto = { inherited: true }
    const source = Object.assign(Object.create(proto), { own: 1 })

    expect(deepCopy(source)).toEqual({ own: 1 })
  })
})

describe("regressions", () => {
  it("deepEqual compares dates by time", () => {
    expect(deepEqual(new Date("2024-01-01T00:00:00Z"), new Date("2025-01-01T00:00:00Z"))).toBe(false)
    expect(deepEqual(new Date("2024-01-01T00:00:00Z"), new Date("2024-01-01T00:00:00Z"))).toBe(true)
    expect(deepEqual({ when: new Date("2024-01-01T00:00:00Z") }, { when: {} })).toBe(false)
  })

  it("deepCopy copies a Uint8Array", () => {
    const source = { data: new Uint8Array([1, 2, 3]) }
    const copy = deepCopy(source)

    expect(copy.data).toBeInstanceOf(Uint8Array)
    expect(copy.data).toEqual(new Uint8Array([1, 2, 3]))
    expect(copy.data).not.toBe(source.data)
  })
})
