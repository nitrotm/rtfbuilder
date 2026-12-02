import { spawnSync } from "child_process"
import { mkdtempSync, rmSync, writeFileSync } from "fs"
import { tmpdir } from "os"
import { join } from "path"
import { fileURLToPath } from "url"

import { Docx } from "./ooxml"

const SCHEMA_DIR = fileURLToPath(new URL("../../schema/ooxml/", import.meta.url))

/** True when xmllint is on PATH (it is in the nix dev shell, but may be missing elsewhere) */
export const hasXmllint = spawnSync("xmllint", ["--version"]).status === 0

/** The bundled XSDs are ISO 29500 Strict: rewrite Transitional namespaces like the `validate-ooxml` dev shell script */
const STRICT_NAMESPACES: [string, string][] = [
  ["http://schemas.openxmlformats.org/officeDocument/2006/extended-properties", "http://purl.oclc.org/ooxml/officeDocument/extendedProperties"],
  ["http://schemas.openxmlformats.org/officeDocument/2006/custom-properties", "http://purl.oclc.org/ooxml/officeDocument/customProperties"],
  ["http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes", "http://purl.oclc.org/ooxml/officeDocument/docPropsVTypes"],
  ["http://schemas.openxmlformats.org/officeDocument/2006/relationships", "http://purl.oclc.org/ooxml/officeDocument/relationships"],
  ["http://schemas.openxmlformats.org/wordprocessingml/2006/main", "http://purl.oclc.org/ooxml/wordprocessingml/main"],
  ["http://schemas.openxmlformats.org/drawingml/2006/main", "http://purl.oclc.org/ooxml/drawingml/main"],
  ["http://schemas.openxmlformats.org/drawingml/2006/picture", "http://purl.oclc.org/ooxml/drawingml/picture"],
  ["http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing", "http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing"],
]

/**
 * Rewrite Transitional markup that the Strict schema writes differently, like the namespaces:
 * - crop values are written like Word writes them in Transitional documents, in thousandths of a percent ("12500"), which
 *   Strict writes as percentages ("12.5%")
 * - the legacy compatibility option doNotUseHTMLParagraphAutoSpacing only exists in Transitional
 * - text directions are written like Word writes them in Transitional documents (lrTb, tbRl, btLr), which Strict names tb, rl, lr
 */
export function strictMarkup(xml: string): string {
  const directions: Record<string, string> = { lrTb: "tb", tbRl: "rl", btLr: "lr" }

  return xml
    .replace(/<w:textDirection w:val="(lrTb|tbRl|btLr)"/g, (_, value: string) => `<w:textDirection w:val="${directions[value]}"`)
    .replace(/<a:srcRect\b[^>]*>/g, (tag) => tag.replace(/\b([ltrb])="(-?\d+)"/g, (_, side: string, value: string) => `${side}="${Number(value) / 1000}%"`))
    .replace(/<w:doNotUseHTMLParagraphAutoSpacing\s*\/>/g, "")
}

const WML_PART =
  /^word\/(document|styles|settings|fontTable|numbering|footnotes|endnotes|comments|(header|firstHeader|evenHeader|footer|firstFooter|evenFooter)\d*)\.xml$/

/** Schema used to validate a part, or undefined for parts that are not validated (same coverage as `validate-ooxml`) */
export function schemaFor(part: string): string | undefined {
  if (part === "[Content_Types].xml") return "opc-contentTypes.xsd"
  if (part === "docProps/core.xml") return "opc-coreProperties.xsd"
  if (part === "docProps/app.xml") return "shared-documentPropertiesExtended.xsd"
  if (part === "docProps/custom.xml") return "shared-documentPropertiesCustom.xsd"
  if (part.endsWith(".rels")) return "opc-relationships.xsd"
  if (WML_PART.test(part)) return "wml.xsd"
  return undefined
}

/** Validate every known part of a package against the bundled XSDs; returns xmllint errors (empty when valid) */
export function xsdProblems(docx: Docx): string[] {
  const bySchema = new Map<string, string[]>()

  for (const part of docx.parts) {
    const schema = schemaFor(part)

    if (schema !== undefined) {
      bySchema.set(schema, [...(bySchema.get(schema) ?? []), part])
    }
  }

  const dir = mkdtempSync(join(tmpdir(), "rtfbuilder-xsd-"))
  const problems: string[] = []

  try {
    for (const [schema, parts] of bySchema) {
      const files = parts.map((part, index) => {
        let xml = docx.text(part)

        for (const [from, to] of STRICT_NAMESPACES) {
          xml = xml.split(from).join(to)
        }
        xml = strictMarkup(xml)

        const file = join(dir, `${index}-${part.replace(/[^a-zA-Z0-9.]/g, "_")}`)

        writeFileSync(file, xml)
        return { part, file }
      })
      const result = spawnSync("xmllint", ["--noout", "--schema", join(SCHEMA_DIR, schema), ...files.map((f) => f.file)], { encoding: "utf8" })

      if (result.status !== 0) {
        let output = result.stderr

        for (const { part, file } of files) {
          output = output.split(file).join(part)
        }
        problems.push(...output.split("\n").filter((line) => line.length > 0 && !/ validates$/.test(line)))
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
  return problems
}
