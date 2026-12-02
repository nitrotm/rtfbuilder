import { readdirSync } from "fs"
import { describe, expect, it, vi } from "vitest"

import { RichTextDocumentBuilder } from "../../lib"
import { strFromU8 } from "fflate"
import { useFixedTime } from "../helpers/fixtures"
import { Docx, els, packageProblems, prettyXml, renderDocx } from "../helpers/ooxml"
import { assertWellFormed, renderRtf } from "../helpers/rtf"

const EXAMPLES_DIR = new URL("../../demo/examples/", import.meta.url)
const EXAMPLES = readdirSync(EXAMPLES_DIR)
  .filter((file) => file.endsWith(".ts"))
  .map((file) => file.slice(0, -3))
  .sort()

/** Demo whose module currently throws at import time (see the known bugs below) */
const BROKEN = new Set(["comment"])

/** Import a demo builder from a fresh module registry (demo builders are module-level singletons with side effects) */
async function loadDemo(name: string): Promise<RichTextDocumentBuilder> {
  vi.resetModules()
  return (await import(/* @vite-ignore */ new URL(`${name}.ts`, EXAMPLES_DIR).href)).default
}

/** Readable, deterministic dump of a package: content types sorted, XML parts pretty-printed, binary parts summarized */
function dumpDocx(docx: Docx): string {
  const sections: string[] = []
  const contentTypes = docx.xml("[Content_Types].xml")
  const entries = [
    ...els(contentTypes, "ct:Default").map((e) => `Default ${e.getAttribute("Extension")} = ${e.getAttribute("ContentType")}`),
    ...els(contentTypes, "ct:Override").map((e) => `Override ${e.getAttribute("PartName")} = ${e.getAttribute("ContentType")}`),
  ]

  sections.push(`=== [Content_Types].xml ===\n${entries.sort().join("\n")}`)
  for (const part of docx.parts.filter((part) => part !== "[Content_Types].xml").sort()) {
    if (/\.(xml|rels)$/.test(part)) {
      sections.push(`=== ${part} ===\n${prettyXml(strFromU8(docx.files[part]))}`)
    } else {
      sections.push(`=== ${part} (${docx.files[part].length} bytes) ===`)
    }
  }
  return sections.join("\n\n") + "\n"
}

describe("demo examples", () => {
  useFixedTime()

  it("finds the demo examples", () => {
    expect(EXAMPLES.length).toBeGreaterThanOrEqual(10)
  })

  describe.each(EXAMPLES.filter((name) => !BROKEN.has(name)))("%s", (name) => {
    it("renders well-formed RTF matching the snapshot", async () => {
      const rtf = renderRtf(await loadDemo(name))

      assertWellFormed(rtf)
      await expect(rtf).toMatchFileSnapshot(`./__snapshots__/${name}.rtf`)
    })

    it("renders a consistent DOCX package matching the snapshot", async () => {
      const docx = renderDocx(await loadDemo(name))

      expect(packageProblems(docx)).toEqual([])
      await expect(dumpDocx(docx)).toMatchFileSnapshot(`./__snapshots__/${name}.docx.txt`)
    })
  })

  describe("known bugs", () => {
    it.fails("bug: the comment demo throws at import (CommentBuilder has no withChunk)", async () => {
      await expect(loadDemo("comment")).resolves.toBeInstanceOf(RichTextDocumentBuilder)
    })
  })
})
