import { describe, expect, it } from "vitest"

import { CData, Comment, Fragment, jsx, jsxs } from "../../jsx-runtime/jsx-runtime"
import { parseXml } from "../helpers/ooxml"

/** Serialize an element created by the runtime */
function xml(name: Parameters<typeof jsx>[0], props: Record<string, unknown> = {}): string {
  return String(jsx(name, props))
}

/** Value of attribute `v` after a serialize/parse round trip */
function roundTrip(value: string): string | null {
  return parseXml(xml("a", { v: value })).documentElement.getAttribute("v")
}

/** Characters that are not allowed anywhere in an XML 1.0 document */
const ILLEGAL_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F]/

describe("jsx runtime", () => {
  describe("elements", () => {
    it("self-closes elements without children", () => {
      expect(xml("w:p")).toBe("<w:p />")
    })

    it("writes children between opening and closing tags", () => {
      expect(xml("w:t", { children: "text" })).toBe("<w:t>text</w:t>")
      expect(xml("w:r", { children: [jsx("w:t", { children: "a" }), jsx("w:tab", {})] })).toBe("<w:r><w:t>a</w:t><w:tab /></w:r>")
    })

    it("self-closes elements whose children are all empty", () => {
      expect(xml("w:t", { children: "" })).toBe("<w:t />")
      expect(xml("w:r", { children: [undefined, null, false] })).toBe("<w:r />")
    })

    it("aliases jsxs to jsx", () => {
      expect(jsxs).toBe(jsx)
    })

    it("rejects function components", () => {
      expect(() => jsx(() => null, {})).toThrow(/Custom components are not supported/)
    })
  })

  describe("attributes", () => {
    it("writes attributes in declaration order", () => {
      expect(xml("w:pgSz", { "w:w": 11906, "w:h": 16838, "w:orient": "portrait" })).toBe('<w:pgSz w:w="11906" w:h="16838" w:orient="portrait" />')
    })

    it("drops undefined and null attributes", () => {
      expect(xml("w:t", { "xml:space": undefined, other: null, children: "x" })).toBe("<w:t>x</w:t>")
    })

    it("writes booleans and zero as strings", () => {
      expect(xml("a", { t: true, f: false, z: 0 })).toBe('<a t="true" f="false" z="0" />')
    })

    it("escapes markup characters in attribute values", () => {
      expect(xml("a", { v: "<&>'" })).toBe('<a v="&lt;&amp;&gt;&apos;" />')
      expect(roundTrip("a < b & c > d 'e'")).toBe("a < b & c > d 'e'")
    })

    it("keeps non-ASCII attribute values", () => {
      expect(roundTrip("héllo 日本")).toBe("héllo 日本")
    })
  })

  describe("children", () => {
    it("escapes markup characters in text", () => {
      expect(xml("w:t", { children: "a < b & c > d" })).toBe("<w:t>a &lt; b &amp; c &gt; d</w:t>")
    })

    it("leaves quotes unescaped in text", () => {
      expect(xml("w:t", { children: `"q" 'a'` })).toBe(`<w:t>"q" 'a'</w:t>`)
    })

    it("writes numbers as text", () => {
      expect(xml("w:t", { children: 42 })).toBe("<w:t>42</w:t>")
    })

    it("filters undefined, null and false children", () => {
      expect(xml("w:r", { children: ["a", undefined, null, false, "b"] })).toBe("<w:r>ab</w:r>")
    })

    it("flattens one level of child arrays", () => {
      expect(xml("w:r", { children: [["a", "b<"], "c"] })).toBe("<w:r>ab&lt;c</w:r>")
    })
  })

  describe("special components", () => {
    it("flattens fragments", () => {
      expect(String(jsx(Fragment, { children: [jsx("a", {}), "b&"] }))).toBe("<a />b&amp;")
      expect(String(jsx(Fragment, {}))).toBe("")
    })

    it("writes comments", () => {
      expect(String(jsx(Comment, { children: "note" }))).toBe("<!--note-->")
    })

    it("writes CDATA sections", () => {
      expect(String(jsx(CData, { children: "a < b" }))).toBe("<![CDATA[a < b]]>")
    })
  })

  describe("regressions", () => {
    it("keeps quotes, backslashes, tabs and newlines in attribute values", () => {
      expect([roundTrip('say "hi"'), roundTrip("C:\\dir"), roundTrip("a\tb"), roundTrip("a\nb")]).toEqual(['say "hi"', "C:\\dir", "a\tb", "a\nb"])
    })

    it("flattens and escapes deeply nested child arrays", () => {
      expect(xml("w:r", { children: [["a", ["b<", "c"]]] })).toBe("<w:r>ab&lt;c</w:r>")
    })

    it("skips empty values inside nested child arrays", () => {
      expect(() => xml("w:r", { children: [[undefined]] })).not.toThrow()
    })

    it("writes a single zero child, in elements and fragments", () => {
      expect(xml("wp:posOffset", { children: 0 })).toBe("<wp:posOffset>0</wp:posOffset>")
      expect(String(jsx(Fragment, { children: 0 }))).toBe("0")
      expect(xml("w:r", { children: [0, 1] })).toBe("<w:r>01</w:r>")
    })

    it("self-closes an element whose single child is an empty string", () => {
      expect(xml("w:t", { children: "" })).toBe("<w:t />")
    })

    it("drops characters that are illegal in XML", () => {
      expect(xml("w:t", { children: "a\u0001b\u000Bc" })).not.toMatch(ILLEGAL_XML_CHARS)
      expect(xml("a", { v: "a\u0001b" })).not.toMatch(ILLEGAL_XML_CHARS)
    })
  })
})
