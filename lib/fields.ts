/**
 * Fields - field codes and cached results, shared by the RTF and DOCX renderers so both write the same instructions and results
 */

import { resolveParagraphFormatting, RichTextDocumentModel, walkBodyParagraphs } from "./document"
import {
  RTFColumnBreakElement,
  RTFDocumentInfo,
  RTFElement,
  RTFField,
  RTFFieldElement,
  RTFNumberFormat,
  RTFParagraphElement,
  RTFTableOfContentsElement,
} from "./types"
import { bookmarkName, escapeFieldArgument, formatNumber } from "./utils"

/** Entry of a table of contents: a heading and the bookmark generated around it */
export type TableOfContentsEntry = {
  level: number // heading level 1-9
  text: string // text of the heading
  bookmark: string // name of the bookmark around the heading
}

/** Results of the fields of a document, computed by the renderers */
export type FieldResults = {
  /** Number of each sequence field of the section bodies */
  sequences: WeakMap<RTFFieldElement, number>
  /** Bookmark of each heading listed by a table of contents: its name, and its number (from 1, in document order) */
  headingBookmarks: WeakMap<RTFParagraphElement, { name: string; number: number }>
  /** Entries of each table of contents */
  tableOfContents: WeakMap<RTFTableOfContentsElement, TableOfContentsEntry[]>
  /** Whether the document has a table of contents to update when it opens */
  updateOnOpen: boolean
}

const fieldResultsByModel = new WeakMap<RichTextDocumentModel, FieldResults>()

/** SEQ number format switches */
const SEQUENCE_FORMATS: Record<RTFNumberFormat, string> = {
  decimal: "ARABIC",
  lowerRoman: "roman",
  upperRoman: "ROMAN",
  lowerLetter: "alphabetic",
  upperLetter: "ALPHABETIC",
}

/** Document info fields of DOCPROPERTY, by lower-case property name */
const INFO_PROPERTIES: Record<string, keyof RTFDocumentInfo> = {
  title: "title",
  subject: "subject",
  author: "author",
  manager: "manager",
  company: "company",
  category: "category",
  keywords: "keywords",
  comments: "comment",
}

/**
 * Plain text of a paragraph (text, tabs as spaces, non-breaking spaces and hyphens, the numbers of sequence fields when the
 * results are known), without notes and other fields
 */
export function paragraphText(paragraph: RTFParagraphElement, results?: FieldResults): string {
  return paragraph.content
    .flatMap((chunk) => chunk.content)
    .map((item) => {
      switch (item.type) {
        case "text":
          return item.text
        case "field":
          return item.field.kind === "sequence" && results !== undefined
            ? formatNumber(results.sequences.get(item) ?? 1, item.field.format ?? "decimal")
            : (item.result ?? "")
        case "tab":
        case "nonBreakingSpace":
          return " "
        case "nonBreakingHyphen":
          return "-"
        default:
          return ""
      }
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim()
}

/**
 * Compute the results of the fields of a document, in document order: the numbers of the sequence fields of the section
 * bodies, and for each table of contents the headings it lists (with the bookmark generated around each of them)
 */
export function computeFieldResults(model: RichTextDocumentModel): FieldResults {
  const results: FieldResults = { sequences: new WeakMap(), headingBookmarks: new WeakMap(), tableOfContents: new WeakMap(), updateOnOpen: false }
  const counters = new Map<string, number>()
  const tables: RTFTableOfContentsElement[] = []
  const headings: { paragraph: RTFParagraphElement; level: number }[] = []
  let bookmarkCount = 0

  const findTables = (elements: (RTFElement | RTFColumnBreakElement)[]) => {
    for (const element of elements) {
      if (element.type === "tableOfContents") {
        tables.push(element)
      } else if (element.type === "container") {
        findTables(element.content)
      }
    }
  }

  model.sections.forEach((section) => findTables(section.content))
  walkBodyParagraphs(model, (paragraph) => {
    for (const chunk of paragraph.content) {
      for (const item of chunk.content) {
        if (item.type === "field" && item.field.kind === "sequence") {
          const value = (counters.get(item.field.name) ?? 0) + 1

          counters.set(item.field.name, value)
          results.sequences.set(item, value)
        }
      }
    }
    if (tables.length > 0) {
      const outlineLevel = resolveParagraphFormatting(model, paragraph.formatting).formatting.outlineLevel

      if (outlineLevel !== undefined) {
        headings.push({ paragraph, level: outlineLevel + 1 })
      }
    }
  })

  // headings listed by a table of contents get a bookmark (hidden in Word as its name starts with an underscore, and distinct
  // from the bookmarks of the user, whose names start with a letter)
  for (const table of tables) {
    const [min, max] = table.levels
    const entries: TableOfContentsEntry[] = []

    for (const heading of headings) {
      if (heading.level < min || heading.level > max) {
        continue
      }

      let bookmark = results.headingBookmarks.get(heading.paragraph)

      if (bookmark === undefined) {
        bookmark = { name: `_Toc${bookmarkCount + 1}`, number: ++bookmarkCount }
        results.headingBookmarks.set(heading.paragraph, bookmark)
      }
      entries.push({ level: heading.level, text: paragraphText(heading.paragraph, results), bookmark: bookmark.name })
    }
    results.tableOfContents.set(table, entries)
    results.updateOnOpen ||= table.updateOnOpen !== false
  }
  fieldResultsByModel.set(model, results)
  return results
}

/** Results of the fields of a document (computed on first use, renderers compute them again for each rendering) */
export function fieldResults(model: RichTextDocumentModel): FieldResults {
  return fieldResultsByModel.get(model) ?? computeFieldResults(model)
}

/** Whether a field references a bookmark that does not exist (written as its result only, like links to unknown bookmarks) */
export function isDanglingField(model: RichTextDocumentModel, field: RTFField): boolean {
  return (field.kind === "ref" || field.kind === "pageRef") && !model.bookmarkRegistry.has(field.bookmarkAlias)
}

/** Field code of a field (as Word writes it, without the surrounding spaces) */
export function fieldInstruction(model: RichTextDocumentModel, field: RTFField): string {
  switch (field.kind) {
    case "sequence":
      return `SEQ ${field.name} \\* ${SEQUENCE_FORMATS[field.format ?? "decimal"]}`
    case "ref":
      return `REF ${bookmarkName(model.bookmarkRegistry, field.bookmarkAlias)} \\h`
    case "pageRef":
      return `PAGEREF ${bookmarkName(model.bookmarkRegistry, field.bookmarkAlias)} \\h`
    case "docVariable":
      return `DOCVARIABLE ${field.name}`
    case "docProperty":
      return `DOCPROPERTY "${escapeFieldArgument(field.name)}"`
    case "custom":
      return field.instruction.trim()
  }
}

/** Cached result of a field: its result, otherwise computed from the document */
export function fieldResult(model: RichTextDocumentModel, element: RTFFieldElement): string {
  if (element.result !== undefined) {
    return element.result
  }

  const field = element.field

  switch (field.kind) {
    case "sequence":
      return formatNumber(fieldResults(model).sequences.get(element) ?? 1, field.format ?? "decimal")
    case "ref":
      return bookmarkText(model, field.bookmarkAlias)
    case "pageRef":
      return "?"
    case "docVariable":
      return model.variables[field.name] ?? ""
    case "docProperty": {
      // custom properties first (ignoring case, like Word), then the document info
      const custom = Object.entries(model.properties).find(([name]) => name.toLowerCase() === field.name.toLowerCase())
      const info = INFO_PROPERTIES[field.name.toLowerCase()]

      if (custom !== undefined) {
        return custom[1] instanceof Date ? custom[1].toISOString().slice(0, 10) : String(custom[1])
      }
      return info !== undefined ? (model.info[info] ?? "") : ""
    }
    case "custom":
      return ""
  }
}

/** Text of the chunks with a bookmark (the first section body paragraph that has it) */
function bookmarkText(model: RichTextDocumentModel, alias: string): string {
  let text: string | undefined

  walkBodyParagraphs(model, (paragraph) => {
    if (text === undefined) {
      const chunks = paragraph.content.filter((chunk) => chunk.bookmarkAlias === alias)

      if (chunks.length > 0) {
        text = paragraphText({ ...paragraph, content: chunks }, fieldResults(model))
      }
    }
  })
  return text ?? ""
}

/** Alias of the built-in style of the table of contents entries of a heading level 1-9 ("toc 1" to "toc 9") */
export function tocStyleAlias(level: number): string {
  return `toc ${level}`
}

/** Field code of a table of contents */
export function tableOfContentsInstruction(element: RTFTableOfContentsElement): string {
  return `TOC \\o "${element.levels[0]}-${element.levels[1]}"${element.hyperlinks ? " \\h" : ""} \\z \\u`
}

/** Text of a table of contents without entries */
export function tableOfContentsPlaceholder(element: RTFTableOfContentsElement): string {
  return element.placeholder ?? "Update this field to build the table of contents."
}
