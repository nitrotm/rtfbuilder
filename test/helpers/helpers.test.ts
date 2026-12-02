import { describe, expect, it } from "vitest"
import { zipSync, strToU8 } from "fflate"

import { assertWellFormed, controlWords, findGroups, parseRtf, plainText } from "./rtf"
import { packageProblems, readDocx, renderDocx } from "./ooxml"
import { hasXmllint, xsdProblems } from "./xsd"
import { DOMS, page } from "./html"
import { section } from "./fixtures"

describe("rtf helpers", () => {
  it("parses groups, words, symbols and text", () => {
    const root = assertWellFormed("{\\rtf1\\ansi {\\b bold}\\par a\\{b\\} \\u8364? \\'e9}")

    expect(controlWords(root)).toEqual(["\\rtf1", "\\ansi", "\\b", "\\par", "\\u8364"])
    expect(plainText(root)).toBe("bold\na{b} € é")
  })

  it("rejects unbalanced input", () => {
    expect(() => parseRtf("{\\rtf1 {")).toThrow(/Unbalanced/)
    expect(() => parseRtf("{\\rtf1 }}")).toThrow(/Unbalanced/)
    expect(() => assertWellFormed("{\\rtf1}{x}")).toThrow(/single top-level group/)
  })

  it("finds destinations and skips hidden ones in plain text", () => {
    const rtf = "{\\rtf1{\\fonttbl{\\f0 Times;}}{\\*\\generator x;}body{\\footnote note}{\\header head}}"

    expect(findGroups(rtf, "footnote")).toHaveLength(1)
    expect(findGroups(rtf, "generator")).toHaveLength(1)
    expect(plainText(rtf)).toBe("body")
    expect(plainText(rtf, { notes: true, headers: true })).toBe("bodynotehead")
  })

  it("decodes negative unicode escapes", () => {
    expect(plainText("{\\rtf1 \\u-3913?}")).toBe(String.fromCharCode(65536 - 3913))
  })
})

describe("ooxml helpers", () => {
  it("reports parts without content type and dangling relationships", () => {
    const docx = readDocx(
      zipSync({
        "[Content_Types].xml": strToU8(
          '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="x"/><Default Extension="xml" ContentType="y"/></Types>'
        ),
        "_rels/.rels": strToU8(
          '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="t" Target="word/missing.xml"/><Relationship Id="rId2" Type="t" Target="http://x" TargetMode="External"/></Relationships>'
        ),
        "word/media/image0.jpg": new Uint8Array([1]),
      })
    )

    expect(packageProblems(docx)).toEqual(["no content type for /word/media/image0.jpg", "_rels/.rels: rId1 -> missing word/missing.xml"])
  })

  it("renders a consistent minimal package", () => {
    const docx = renderDocx(section((s) => s.body.withText("hello").closeParagraph()))

    expect(packageProblems(docx)).toEqual([])
    expect(docx.paragraphs()).toContain("hello")
  })

  it.skipIf(!hasXmllint)("validates a minimal package against the XSDs", () => {
    expect(xsdProblems(renderDocx(section((s) => s.body.withText("hello").closeParagraph())))).toEqual([])
  })
})

describe.each(DOMS)("html helpers ($name)", (dom) => {
  it("parses a page with a body", () => {
    const document = dom.parse(page("<p>hi<br/>there</p>"))

    expect(document.getElementsByTagName("body").item(0)?.textContent).toBe("hithere")
  })
})
