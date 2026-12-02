import { DOMParser } from "@xmldom/xmldom"
import { strFromU8, unzipSync } from "fflate"

import { RichTextDocumentBuilder } from "../../lib"
import { OOXMLDocument, OOXMLGenerationOptions } from "../../lib/ooxml"
import { RTF_DOCUMENT_VALIDATOR } from "../../lib/validation"

export const NS = {
  w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
  r: "http://schemas.openxmlformats.org/officeDocument/2006/relationships",
  wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
  a: "http://schemas.openxmlformats.org/drawingml/2006/main",
  pic: "http://schemas.openxmlformats.org/drawingml/2006/picture",
  ct: "http://schemas.openxmlformats.org/package/2006/content-types",
  rel: "http://schemas.openxmlformats.org/package/2006/relationships",
  cp: "http://schemas.openxmlformats.org/package/2006/metadata/core-properties",
  dc: "http://purl.org/dc/elements/1.1/",
  dcterms: "http://purl.org/dc/terms/",
  custom: "http://schemas.openxmlformats.org/officeDocument/2006/custom-properties",
} as const

/** Parse XML strictly: any parser warning or error throws */
export function parseXml(xml: string, name = "xml"): Document {
  const fail = (level: string) => (message: string) => {
    throw new Error(`${name}: XML ${level}: ${message}`)
  }

  return new DOMParser({ errorHandler: { warning: fail("warning"), error: fail("error"), fatalError: fail("fatal error") } }).parseFromString(
    xml,
    "application/xml"
  ) as unknown as Document
}

/** Unzipped OOXML package with typed accessors */
export class Docx {
  constructor(readonly files: Record<string, Uint8Array>) {}

  /** Part names in the package */
  get parts(): string[] {
    return Object.keys(this.files)
  }

  has(part: string): boolean {
    return part in this.files
  }

  /** Raw text of a part (throws if missing) */
  text(part: string): string {
    if (!this.has(part)) {
      throw new Error(`Missing part ${part} (have: ${this.parts.join(", ")})`)
    }
    return strFromU8(this.files[part])
  }

  /** Parsed XML of a part (throws if missing or malformed) */
  xml(part: string): Document {
    return parseXml(this.text(part), part)
  }

  /** Relationships of a part (e.g. "word/document.xml"), keyed by id */
  relationships(part: string): Map<string, { type: string; target: string; targetMode?: string }> {
    const slash = part.lastIndexOf("/")
    const relsPart = `${part.slice(0, slash + 1)}_rels/${part.slice(slash + 1)}.rels`
    const result = new Map<string, { type: string; target: string; targetMode?: string }>()

    if (!this.has(relsPart)) {
      return result
    }
    for (const rel of els(this.xml(relsPart), "rel:Relationship")) {
      result.set(rel.getAttribute("Id")!, {
        type: rel.getAttribute("Type")!,
        target: rel.getAttribute("Target")!,
        targetMode: rel.getAttribute("TargetMode") || undefined,
      })
    }
    return result
  }

  /** Concatenated `w:t` text of each paragraph of a WordprocessingML part */
  paragraphs(part = "word/document.xml"): string[] {
    return els(this.xml(part), "w:p").map(paragraphText)
  }
}

/** Unzip a rendered package */
export function readDocx(zip: Uint8Array): Docx {
  return new Docx(unzipSync(zip))
}

/** Render a builder to DOCX, validating the model on the way */
export function renderDocx(builder: RichTextDocumentBuilder, options: Partial<OOXMLGenerationOptions> = {}, validate = true): Docx {
  return readDocx(builder.buildInto(new OOXMLDocument({ validator: validate ? RTF_DOCUMENT_VALIDATOR : undefined })).render(options))
}

/** Elements by prefixed name (`w:p`), at any depth, using the namespaces in NS */
export function els(node: Document | Element, qname: string): Element[] {
  const [prefix, local] = qname.split(":") as [keyof typeof NS, string]

  return Array.from(node.getElementsByTagNameNS(NS[prefix], local))
}

/** First element by prefixed name, or throw */
export function el(node: Document | Element, qname: string): Element {
  const found = els(node, qname)[0]

  if (found === undefined) {
    throw new Error(`No <${qname}> element found`)
  }
  return found
}

/** Direct children by prefixed name */
export function children(node: Element, qname: string): Element[] {
  const [prefix, local] = qname.split(":") as [keyof typeof NS, string]

  return Array.from(node.childNodes).filter(
    (n): n is Element => n.nodeType === 1 && (n as Element).namespaceURI === NS[prefix] && (n as Element).localName === local
  )
}

/** Namespaced attribute value by prefixed name (`w:val`) */
export function attr(node: Element, qname: string): string | null {
  const [prefix, local] = qname.split(":") as [keyof typeof NS, string]

  return node.hasAttributeNS(NS[prefix], local) ? node.getAttributeNS(NS[prefix], local) : null
}

/** Local names of the direct element children, in order (useful for schema ordering checks) */
export function childNames(node: Element): string[] {
  return Array.from(node.childNodes)
    .filter((n): n is Element => n.nodeType === 1)
    .map((n) => n.localName)
}

/** Concatenated text of the `w:t` elements within a node */
export function paragraphText(node: Element): string {
  return els(node, "w:t")
    .map((t) => t.textContent ?? "")
    .join("")
}

/**
 * Package-level integrity problems (an empty list means the package is consistent):
 * every part has a content type, and every internal relationship target exists.
 */
export function packageProblems(docx: Docx): string[] {
  const problems: string[] = []
  const contentTypes = docx.xml("[Content_Types].xml")
  const defaults = new Set(els(contentTypes, "ct:Default").map((e) => e.getAttribute("Extension")!.toLowerCase()))
  const overrides = new Set(els(contentTypes, "ct:Override").map((e) => e.getAttribute("PartName")!.toLowerCase()))

  for (const part of docx.parts) {
    if (part === "[Content_Types].xml" || part.endsWith("/")) {
      continue
    }

    const extension = part.slice(part.lastIndexOf(".") + 1).toLowerCase()

    if (!overrides.has(`/${part.toLowerCase()}`) && !defaults.has(extension)) {
      problems.push(`no content type for /${part}`)
    }
  }
  for (const part of docx.parts) {
    if (part.endsWith("/")) {
      problems.push(`directory entry ${part}`)
    }
    if (!part.endsWith(".rels")) {
      continue
    }

    const base = part.replace(/_rels\/[^/]+$/, "")

    for (const rel of els(docx.xml(part), "rel:Relationship")) {
      if (rel.getAttribute("TargetMode") === "External") {
        continue
      }

      const target = rel.getAttribute("Target")!
      const resolved = target.startsWith("/") ? target.slice(1) : base + target

      if (!docx.has(resolved)) {
        problems.push(`${part}: ${rel.getAttribute("Id")} -> missing ${target}`)
      }
    }
  }
  return problems
}

/** Naive XML pretty-printer for readable snapshots */
export function prettyXml(xml: string): string {
  let depth = 0

  return xml
    .replace(/></g, ">\n<")
    .split("\n")
    .map((line) => {
      if (/^<\//.test(line)) {
        depth--
      }

      const result = "  ".repeat(Math.max(0, depth)) + line

      // an opening tag alone on its line (not self-closing, not followed by its own text and closing tag)
      if (/^<[^!?/]/.test(line) && !line.endsWith("/>") && !line.includes("</")) {
        depth++
      }
      return result
    })
    .join("\n")
}
