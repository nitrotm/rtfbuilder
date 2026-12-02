import { RichTextDocumentBuilder } from "../builder"
import { CAPTION_STYLE_ALIAS } from "../builder/styles"
import { CommentBuilder } from "../builder/comment"
import { RTFSpecialContent } from "../builder/base"
import { CharacterBuilder } from "../builder/character"
import { ListBuilder, ListItemBuilder } from "../builder/list"
import { ParagraphBuilder } from "../builder/paragraph"
import { SectionBuilder } from "../builder/section"
import { TableBuilder, TableRowBuilder } from "../builder/table"
import { RTFCharacterFormatting, RTFListLevel, RTFNumberFormat, RTFPictureData } from "../types"
import { createPictureDataFromImage, isNumberFormat, pt } from "../utils"

// paragraph styles
export const HTML_STYLE_H1 = "heading 1"
export const HTML_STYLE_H2 = "heading 2"
export const HTML_STYLE_H3 = "heading 3"
export const HTML_STYLE_H4 = "heading 4"
export const HTML_STYLE_H5 = "heading 5"
export const HTML_STYLE_H6 = "heading 6"
export const HTML_STYLE_NORMAL = "normal"
export const HTML_STYLE_CODE = "code"
export const HTML_STYLE_QUOTE = "quote"
export const HTML_STYLE_LIST = "list"
export const HTML_STYLE_TABLE = "table"
export const HTML_STYLE_COMMENT = "comment"
export const HTML_STYLE_TERM = "term"
export const HTML_STYLE_DEFINITION = "definition"

// character styles
export const HTML_STYLE_HYPERLINK = "hyperlink"

// fonts
export const HTML_FONT_MONOSPACE = "monospace"

/** BCP-47 language tag of lang attributes */
const LANGUAGE_TAG = /^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$/

// dom node types
const ELEMENT_NODE = 1
const TEXT_NODE = 3

/** Options of the HTML converter */
export type HtmlConverterOptions = {
  /**
   * Load the picture of an image; null skips the image, which is replaced by its alt text. By default, the image is drawn
   * on a canvas (which needs a DOM with canvas support), and skipped when that fails
   */
  loadImage: (image: HTMLImageElement) => Promise<RTFPictureData | null>
}

/** State of a conversion, found from any builder of its document */
type Conversion = {
  options: HtmlConverterOptions
  /** Ids of the elements waiting for their first content, where their bookmark is placed */
  pendingBookmarks: string[]
  /** Chunks linking to a bookmark, unlinked at the end of the conversion when that bookmark does not exist */
  bookmarkLinks: { chunk: CharacterBuilder; alias: string }[]
}

const conversions = new WeakMap<RichTextDocumentBuilder, Conversion>()

function conversionOf(builder: { document: RichTextDocumentBuilder }): Conversion {
  const conversion = conversions.get(builder.document)

  if (conversion === undefined) {
    throw new Error("No HTML conversion in progress for this document.")
  }
  return conversion
}

/** Draw an image on a canvas to read its picture, or null when that is not possible (no DOM canvas, broken image...) */
async function loadImageWithCanvas(image: HTMLImageElement): Promise<RTFPictureData | null> {
  try {
    return await createPictureDataFromImage(image, "jpeg")
  } catch {
    return null
  }
}

/** Whether the content written to a paragraph so far ends with white space (unset: nothing written yet) */
const endsWithSpace = new WeakMap<ParagraphBuilder, boolean>()

/** Paragraphs of root block elements (p, headings...): root inline content after one of them starts a new paragraph */
const blockParagraphs = new WeakSet<ParagraphBuilder>()

export async function createBuilderFromSimpleHtml(source: Document, options: Partial<HtmlConverterOptions> = {}): Promise<RichTextDocumentBuilder> {
  const body = source.getElementsByTagName("body").item(0)
  const builder = new RichTextDocumentBuilder()
  const lang = source.documentElement?.getAttribute("lang")

  if (lang && LANGUAGE_TAG.test(lang)) {
    builder.language(lang)
  }
  const section = builder.newSection()
  const conversion: Conversion = { options: { loadImage: loadImageWithCanvas, ...options }, pendingBookmarks: [], bookmarkLinks: [] }

  conversions.set(builder, conversion)

  builder.withColor("hyperlink", { red: 0, green: 0, blue: 255 })
  builder.withColor("hr", { red: 200, green: 200, blue: 200 })
  builder.withFont(HTML_FONT_MONOSPACE, { name: "Courier New", family: "modern", pitch: "fixed" })
  builder.withStyle(HTML_STYLE_H1, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(24), spaceAfter: pt(12), outlineLevel: 0, flags: ["keepNext"] },
    characterFormatting: { fontSize: pt(24), bold: true },
  })
  builder.withStyle(HTML_STYLE_H2, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(20), spaceAfter: pt(12), outlineLevel: 1, flags: ["keepNext"] },
    characterFormatting: { fontSize: pt(20), bold: true },
  })
  builder.withStyle(HTML_STYLE_H3, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(16), spaceAfter: pt(12), outlineLevel: 2, flags: ["keepNext"] },
    characterFormatting: { fontSize: pt(16), bold: true },
  })
  builder.withStyle(HTML_STYLE_H4, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(14), spaceAfter: pt(12), outlineLevel: 3, flags: ["keepNext"] },
    characterFormatting: { fontSize: pt(14), bold: true },
  })
  builder.withStyle(HTML_STYLE_H5, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(13), spaceAfter: pt(12), outlineLevel: 4, flags: ["keepNext"] },
    characterFormatting: { fontSize: pt(13), bold: true },
  })
  builder.withStyle(HTML_STYLE_H6, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(12), spaceAfter: pt(12), outlineLevel: 5, flags: ["keepNext"] },
    characterFormatting: { fontSize: pt(12), bold: true },
  })
  builder.withStyle(HTML_STYLE_NORMAL, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(12), spaceAfter: pt(12) },
    characterFormatting: { fontAlias: "default", fontSize: pt(12) },
  })
  builder.withStyle(HTML_STYLE_CODE, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(12), spaceAfter: pt(12), leftIndent: pt(12), borders: { left: { style: "single", width: pt(1) } } },
    characterFormatting: { fontAlias: HTML_FONT_MONOSPACE, fontSize: pt(10) },
  })
  builder.withStyle(HTML_STYLE_QUOTE, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(12), spaceAfter: pt(12), leftIndent: pt(12), borders: { left: { style: "single", width: pt(2) } } },
    characterFormatting: { italic: true },
  })
  builder.withStyle(HTML_STYLE_LIST, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(6), spaceAfter: pt(6) },
  })
  builder.withStyle(HTML_STYLE_TABLE, {
    type: "paragraph",
  })
  builder.withStyle(HTML_STYLE_COMMENT, {
    type: "paragraph",
    characterFormatting: { fontSize: pt(9) },
  })
  builder.withStyle(HTML_STYLE_TERM, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(6), flags: ["keepNext"] },
    characterFormatting: { bold: true },
  })
  builder.withStyle(HTML_STYLE_DEFINITION, {
    type: "paragraph",
    paragraphFormatting: { leftIndent: pt(24), spaceAfter: pt(6) },
  })
  builder.withStyle(HTML_STYLE_HYPERLINK, {
    type: "character",
    characterFormatting: { colorAlias: "hyperlink", underline: true },
  })
  if (body) {
    for (const child of iterator(body.childNodes)) {
      await visitRootNode(child, section)
    }
  }

  // a link to an element that does not exist (or has no content to bookmark) keeps its text, without the link
  for (const { chunk, alias } of conversion.bookmarkLinks) {
    if (!builder.hasBookmark(alias)) {
      chunk.unlink().with({ styleAlias: undefined })
    }
  }
  conversions.delete(builder)
  return builder
}

/** Wait for the first content of an element to place the bookmark of its id (an id already used is ignored) */
function expectBookmark(builder: { document: RichTextDocumentBuilder }, node: ChildNode) {
  const id = node.nodeType === ELEMENT_NODE ? (node as Element).getAttribute("id") : null
  const pending = conversionOf(builder).pendingBookmarks

  if (id && !builder.document.hasBookmark(id) && !pending.includes(id)) {
    pending.push(id)
  }
}

/** Bookmark alias of a #fragment link (fragments of non-ASCII ids are percent-encoded) */
function fragmentAlias(href: string): string {
  const fragment = href.substring(1)

  try {
    return decodeURIComponent(fragment)
  } catch {
    return fragment
  }
}

/** Paragraph of a root block element */
function blockParagraph(section: SectionBuilder, styleAlias: string): ParagraphBuilder {
  const paragraph = section.body.newParagraph().with({ styleAlias })

  blockParagraphs.add(paragraph)
  return paragraph
}

/** Paragraph for root inline content: the current one, unless it belongs to a block element */
function inlineParagraph(section: SectionBuilder): ParagraphBuilder {
  if (blockParagraphs.has(section.body.lastParagraph)) {
    section.body.closeParagraph()
  }
  return section.body.lastParagraph
}

async function visitRootNode(node: ChildNode, section: SectionBuilder) {
  if (node.nodeType === ELEMENT_NODE) {
    // the id of any block element (lists, tables, divisions...) bookmarks its first content
    expectBookmark(section, node)
    switch (node.nodeName.toLowerCase()) {
      case "h1":
      case "h2":
      case "h3":
      case "h4":
      case "h5":
      case "h6":
        await visitParagraphElement(node, blockParagraph(section, `heading ${parseInt(node.nodeName.substring(1))}`), {}, { trimBefore: true, trimAfter: true })
        break
      case "p":
      case "a":
      case "span":
        await visitParagraphElement(node, blockParagraph(section, HTML_STYLE_NORMAL), {}, { trimBefore: true, trimAfter: true })
        break
      case "pre":
        await visitParagraphElement(node, blockParagraph(section, HTML_STYLE_CODE), {}, { preformatted: true, trimBefore: true, trimAfter: true })
        break
      case "blockquote":
        await visitBlockquoteElement(node, section)
        break
      case "ul":
      case "ol":
        await visitListElement(node as Element, section.body.newList())
        break
      case "table":
        await visitTable(node as Element, rootFlow(section))
        break
      case "dl":
        await visitDefinitionList(node as Element, rootFlow(section))
        break
      case "figcaption":
        await visitParagraphElement(node, blockParagraph(section, section.document.ensureStyle(CAPTION_STYLE_ALIAS)), {}, { trimBefore: true, trimAfter: true })
        break
      case "hr":
        section.body.withParagraph((p) =>
          p.with({ spaceBefore: pt(16), spaceAfter: pt(16), borders: { bottom: { style: "single", width: pt(1), colorAlias: "hr" } } })
        )
        break
      case "br":
        section.body.withText({ special: "lineBreak" })
        break
      case "cite":
        await visitParagraphElement(node, section.body.lastParagraph, {}, { trimBefore: true, trimAfter: true })
        break
      default:
        if (isRootInline(node)) {
          await visitRootInline(node, section)
          break
        }
        for (const child of iterator(node.childNodes)) {
          await visitRootNode(child, section)
        }
        break
    }
  } else if (node.nodeType === TEXT_NODE) {
    await visitRootInline(node, section)
  }
}

/** Elements of a blockquote that are quoted in paragraphs of their own */
const QUOTE_BLOCK_ELEMENTS = ["p", "div", "h1", "h2", "h3", "h4", "h5", "h6", "pre", "blockquote"]

/** Elements of a blockquote that are converted like root elements */
const QUOTE_ROOT_ELEMENTS = ["ul", "ol", "table", "hr", "dl"]

/** Blockquote: block children become quote paragraphs of their own, inline content between them is grouped in quote paragraphs */
async function visitBlockquoteElement(node: ChildNode, section: SectionBuilder) {
  expectBookmark(section, node)

  const children = Array.from(node.childNodes)
  const quoteBlockName = (child: ChildNode | undefined) =>
    child !== undefined && child.nodeType === ELEMENT_NODE && [...QUOTE_BLOCK_ELEMENTS, ...QUOTE_ROOT_ELEMENTS].includes(child.nodeName.toLowerCase())
      ? child.nodeName.toLowerCase()
      : null
  let paragraph: ParagraphBuilder | null = null

  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    const name = quoteBlockName(child)

    if (name === "blockquote") {
      await visitBlockquoteElement(child, section)
    } else if (name !== null && QUOTE_ROOT_ELEMENTS.includes(name)) {
      await visitRootNode(child, section)
    } else if (name !== null) {
      await visitParagraphElement(child, blockParagraph(section, HTML_STYLE_QUOTE), {}, { preformatted: name === "pre", trimBefore: true, trimAfter: true })
    } else {
      // white space between block elements does not start a paragraph
      if (paragraph === null && child.nodeType === TEXT_NODE && !/[^ \t\n\f\r]/.test(child.textContent || "")) {
        continue
      }
      if (paragraph === null) {
        paragraph = blockParagraph(section, HTML_STYLE_QUOTE)
      }
      await visitParagraphElement(
        child,
        paragraph,
        {},
        {
          trimBefore: i === 0 || quoteBlockName(children[i - 1]) !== null,
          trimAfter: i === children.length - 1 || quoteBlockName(children[i + 1]) !== null,
        }
      )
      continue
    }
    paragraph = null
  }
}

/** Inline elements that may appear at the root, outside of a paragraph */
const ROOT_INLINE_ELEMENTS = ["b", "strong", "i", "em", "u", "s", "sub", "sup", "img", "code", "kbd", "samp", "tt", "mark", "del", "ins", "strike", "input"]

function isRootInline(node: ChildNode | null): boolean {
  return node !== null && (node.nodeType === TEXT_NODE || (node.nodeType === ELEMENT_NODE && ROOT_INLINE_ELEMENTS.includes(node.nodeName.toLowerCase())))
}

/** Root text and inline elements: white space is trimmed next to block elements only */
async function visitRootInline(node: ChildNode, section: SectionBuilder) {
  await visitParagraphElement(
    node,
    inlineParagraph(section),
    {},
    { trimBefore: !isRootInline(node.previousSibling), trimAfter: !isRootInline(node.nextSibling) }
  )
}

/** Where the block content of an element goes: new paragraphs, and nested lists and tables where they are supported */
type BlockFlow = {
  /** Document being converted */
  document: RichTextDocumentBuilder
  /** New paragraph, with the paragraph style of its block element if any (otherwise the style of the flow) */
  newParagraph(styleAlias?: string): ParagraphBuilder
  /** New nested list, or undefined when lists cannot be nested here */
  newList(): ListBuilder | undefined
  /** New nested table, or undefined when tables cannot be nested here */
  newTable(): TableBuilder | undefined
}

/** Block content at the root: block paragraphs, lists and tables of the section body */
function rootFlow(section: SectionBuilder): BlockFlow {
  return {
    document: section.document,
    newParagraph: (styleAlias) => blockParagraph(section, styleAlias ?? HTML_STYLE_NORMAL),
    newList: () => section.body.newList(),
    newTable: () => section.body.newTable(),
  }
}

/** Elements converted to a paragraph of their own in block content, with their paragraph style if any */
const PARAGRAPH_ELEMENTS: Record<string, string | undefined> = {
  p: undefined,
  address: undefined,
  summary: undefined,
  figcaption: undefined,
  h1: HTML_STYLE_H1,
  h2: HTML_STYLE_H2,
  h3: HTML_STYLE_H3,
  h4: HTML_STYLE_H4,
  h5: HTML_STYLE_H5,
  h6: HTML_STYLE_H6,
  pre: HTML_STYLE_CODE,
}

/** Elements whose children are block content */
const CONTAINER_ELEMENTS = ["div", "section", "article", "aside", "header", "footer", "main", "nav", "figure", "blockquote", "details"]

/** Other block elements: lists, tables, rules and definition lists */
const SPECIAL_BLOCK_ELEMENTS = ["ul", "ol", "table", "hr", "dl"]

/** Name of a block element (lowercase), or null for text and inline elements */
function blockName(node: ChildNode | undefined): string | null {
  if (node === undefined || node.nodeType !== ELEMENT_NODE) {
    return null
  }

  const name = node.nodeName.toLowerCase()

  return name in PARAGRAPH_ELEMENTS || CONTAINER_ELEMENTS.includes(name) || SPECIAL_BLOCK_ELEMENTS.includes(name) ? name : null
}

/**
 * Block content of an element (list item, table cell, definition...): each block child gets paragraphs of its own, and the
 * text and inline elements between them are grouped in paragraphs
 */
async function visitBlockContent(container: ChildNode, flow: BlockFlow, formatting: Partial<RTFCharacterFormatting> = {}) {
  const children = Array.from(container.childNodes)
  let paragraph: ParagraphBuilder | null = null

  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    const name = blockName(child)

    if (name === null) {
      // white space between block elements does not start a paragraph
      if (paragraph === null && child.nodeType === TEXT_NODE && !/[^ \t\n\f\r]/.test(child.textContent || "")) {
        continue
      }
      paragraph ??= flow.newParagraph()
      await visitParagraphElement(child, paragraph, formatting, {
        trimBefore: i === 0 || blockName(children[i - 1]) !== null,
        trimAfter: i === children.length - 1 || blockName(children[i + 1]) !== null,
      })
      continue
    }
    paragraph = null
    await visitBlock(child as Element, name, flow, formatting)
  }
}

/** Block element in block content */
async function visitBlock(el: Element, name: string, flow: BlockFlow, formatting: Partial<RTFCharacterFormatting>) {
  if (name in PARAGRAPH_ELEMENTS) {
    const styleAlias = name === "figcaption" ? flow.document.ensureStyle(CAPTION_STYLE_ALIAS) : PARAGRAPH_ELEMENTS[name]

    await visitParagraphElement(el, flow.newParagraph(styleAlias), formatting, {
      preformatted: name === "pre",
      trimBefore: true,
      trimAfter: true,
    })
    return
  }

  // the id of a block bookmarks its first content
  expectBookmark(flow, el)
  switch (name) {
    case "ul":
    case "ol": {
      const list = flow.newList()

      if (list !== undefined) {
        await visitListElement(el, list)
      } else {
        // the items of a list that cannot be nested here become paragraphs
        for (const item of elementChildren(el, "li")) {
          await visitBlockContent(item, flow, formatting)
        }
      }
      break
    }
    case "table":
      await visitTable(el, flow, formatting)
      break
    case "dl":
      await visitDefinitionList(el, flow, formatting)
      break
    case "hr":
      flow.newParagraph().with({ spaceBefore: pt(16), spaceAfter: pt(16), borders: { bottom: { style: "single", width: pt(1), colorAlias: "hr" } } })
      break
    default:
      await visitBlockContent(el, flow, formatting)
      break
  }
}

/** Element children with one of the given (lowercase) names */
function elementChildren(el: ChildNode, ...names: string[]): Element[] {
  return Array.from(el.childNodes).filter((child): child is Element => child.nodeType === ELEMENT_NODE && names.includes(child.nodeName.toLowerCase()))
}

/** Number formats of the type attribute of ol elements */
const LIST_TYPE_FORMATS: Record<string, RTFNumberFormat> = { "1": "decimal", a: "lowerLetter", A: "upperLetter", i: "lowerRoman", I: "upperRoman" }

/** List formats and bullets of the list-style-type property */
const LIST_STYLE_TYPES: Record<string, Pick<RTFListLevel, "format" | "bullet">> = {
  decimal: { format: "decimal" },
  "lower-roman": { format: "lowerRoman" },
  "upper-roman": { format: "upperRoman" },
  "lower-alpha": { format: "lowerLetter" },
  "lower-latin": { format: "lowerLetter" },
  "upper-alpha": { format: "upperLetter" },
  "upper-latin": { format: "upperLetter" },
  disc: { format: "bullet", bullet: { char: "\u2022" } },
  circle: { format: "bullet", bullet: { char: "\u25E6" } },
  square: { format: "bullet", bullet: { char: "\u25AA" } },
  none: { format: "none" },
}

/** Format (and bullet) of a list from its list-style-type style, or its type attribute for ol (none when neither is known) */
function listStyle(el: Element, ordered: boolean): Pick<RTFListLevel, "format" | "bullet"> | undefined {
  const styleType = el
    .getAttribute("style")
    ?.match(/(?:^|;)\s*list-style(?:-type)?\s*:\s*([a-z-]+)/i)?.[1]
    ?.toLowerCase()
  const type = el.getAttribute("type") ?? ""

  if (styleType !== undefined && styleType in LIST_STYLE_TYPES) {
    return LIST_STYLE_TYPES[styleType]
  }
  return ordered && type in LIST_TYPE_FORMATS ? { format: LIST_TYPE_FORMATS[type] } : undefined
}

/** List: one list definition per ul or ol element, with its format (from type or list-style-type) and start number */
async function visitListElement(el: Element, list: ListBuilder) {
  const ordered = el.nodeName.toLowerCase() === "ol"
  const start = parseInt(el.getAttribute("start") ?? "", 10)
  const style = listStyle(el, ordered) ?? { format: ordered ? "decimal" : "bullet" }

  list.level(list.baseLevel, { ...style, ...(isNumberFormat(style.format) && Number.isFinite(start) && start >= 0 ? { startAt: start } : {}) })
  for (const itemEl of elementChildren(el, "li")) {
    await visitListItemElement(itemEl, list.newItem())
  }
}

async function visitListItemElement(el: Element, item: ListItemBuilder) {
  expectBookmark(item, el)
  await visitBlockContent(el, {
    document: item.document,
    newParagraph: (styleAlias) => item.newParagraph().style(styleAlias ?? HTML_STYLE_LIST),
    newList: () => item.newList(),
    newTable: () => undefined,
  })
}

/** Definition list: terms in bold paragraphs, definitions indented */
async function visitDefinitionList(el: Element, flow: BlockFlow, formatting: Partial<RTFCharacterFormatting> = {}) {
  for (const child of elementChildren(el, "dt", "dd", "div")) {
    switch (child.nodeName.toLowerCase()) {
      case "dt":
        await visitParagraphElement(child, flow.newParagraph(HTML_STYLE_TERM), formatting, { trimBefore: true, trimAfter: true })
        break
      case "dd":
        await visitBlockContent(child, { ...flow, newParagraph: (styleAlias) => flow.newParagraph(styleAlias ?? HTML_STYLE_DEFINITION) }, formatting)
        break
      default:
        // groups of terms and definitions
        await visitDefinitionList(child, flow, formatting)
        break
    }
  }
}

/** Table with its caption before it: a caption paragraph, and the title of the table for accessibility */
async function visitTable(el: Element, flow: BlockFlow, formatting: Partial<RTFCharacterFormatting> = {}) {
  const captions = elementChildren(el, "caption")

  for (const caption of captions) {
    await visitParagraphElement(caption, flow.newParagraph(flow.document.ensureStyle(CAPTION_STYLE_ALIAS)), formatting, { trimBefore: true, trimAfter: true })
  }

  const table = flow.newTable()
  const title = captions.map((caption) => normalizeText(caption.textContent || "", true, true)).join(" ")

  if (table !== undefined && title.length > 0) {
    table.caption(title)
  }

  if (table === undefined) {
    // the cells of a table that cannot be nested here become paragraphs
    for (const row of elementChildren(el, "thead", "tbody", "tfoot", "tr").flatMap((child) =>
      child.nodeName.toLowerCase() === "tr" ? [child] : elementChildren(child, "tr")
    )) {
      for (const cell of elementChildren(row, "td", "th")) {
        await visitBlockContent(cell, flow, formatting)
      }
    }
    return
  }
  table.border("all", { style: "single", width: pt(0.5) }).cellPadding({ top: pt(2), bottom: pt(2), left: pt(4), right: pt(4) })
  await visitTableElement(el, table, [])
}

/** Rows spanned by a cell with a rowspan above, by grid column */
type RowSpans = ({ remaining: number; colspan: number } | undefined)[]

async function visitTableElement(el: Element, table: TableBuilder, spans: RowSpans) {
  for (const childEl of elementChildren(el, "thead", "tbody", "tfoot", "tr")) {
    expectBookmark(table, childEl)
    switch (childEl.nodeName.toLowerCase()) {
      case "thead":
        for (const rowEl of elementChildren(childEl, "tr")) {
          expectBookmark(table, rowEl)
          await visitTableRowElement(rowEl, table.newHeaderRow(), spans)
        }
        break
      case "tbody":
      case "tfoot":
        await visitTableElement(childEl, table, spans)
        break
      case "tr":
        await visitTableRowElement(childEl, elementChildren(childEl, "th").length > 0 ? table.newHeaderRow() : table.newRow(), spans)
        break
    }
  }
}

/** Alignment of a table cell, from its align attribute or its text-align style */
function cellAlign(el: Element): "left" | "center" | "right" | "justify" | undefined {
  const value = (el.getAttribute("align") || el.getAttribute("style")?.match(/(?:^|;)\s*text-align\s*:\s*([a-z]+)/i)?.[1] || "").toLowerCase()

  return ["left", "center", "right", "justify"].includes(value) ? (value as "left" | "center" | "right" | "justify") : undefined
}

/** Positive integer attribute (colspan, rowspan), 1 when missing or invalid */
function spanAttribute(el: Element, name: string): number {
  const value = parseInt(el.getAttribute(name) ?? "", 10)

  return Number.isFinite(value) && value > 1 ? Math.min(value, 1000) : 1
}

async function visitTableRowElement(el: Element, row: TableRowBuilder, spans: RowSpans) {
  let column = 0

  // cells covered by a cell with a rowspan in a row above continue its vertical merge
  const continueRowSpans = () => {
    for (let span = spans[column]; span !== undefined && span.remaining > 0; span = spans[column]) {
      for (let k = 0; k < span.colspan; k++) {
        const cell = row.newCell().vspan("next")

        if (span.colspan > 1) {
          cell.hspan(k === 0 ? "first" : "next")
        }
      }
      span.remaining -= 1
      if (span.remaining === 0) {
        spans[column] = undefined
      }
      column += span.colspan
    }
  }

  for (const cellEl of elementChildren(el, "td", "th")) {
    continueRowSpans()

    const colspan = spanAttribute(cellEl, "colspan")
    const rowspan = spanAttribute(cellEl, "rowspan")
    const align = cellAlign(cellEl)
    const cell = row.newCell()

    if (colspan > 1) cell.hspan("first")
    if (rowspan > 1) cell.vspan("first")
    expectBookmark(row, cellEl)
    await visitBlockContent(
      cellEl,
      {
        document: cell.document,
        newParagraph: (styleAlias) =>
          cell
            .newParagraph()
            .style(styleAlias ?? HTML_STYLE_TABLE)
            .with(align !== undefined ? { align } : {}),
        newList: () => cell.newList(),
        newTable: () => cell.newTable(),
      },
      cellEl.nodeName.toLowerCase() === "th" ? { bold: true } : {}
    )
    if (cell.children.length === 0) {
      cell.newParagraph().style(HTML_STYLE_TABLE)
    }
    for (let k = 1; k < colspan; k++) {
      const merged = row.newCell().hspan("next")

      if (rowspan > 1) merged.vspan("first")
    }
    if (rowspan > 1) {
      spans[column] = { remaining: rowspan - 1, colspan }
    }
    column += colspan
  }
  continueRowSpans()
}

async function visitParagraphElement(
  node: ChildNode,
  paragraph: ParagraphBuilder,
  formatting: Partial<RTFCharacterFormatting>,
  options: Partial<{
    externalUrl: string
    comment: CommentBuilder
    /** keep white space and line breaks (inside <pre>) */
    preformatted: boolean
    trimBefore: boolean
    trimAfter: boolean
  }>
) {
  let childParagraph = options.comment ? options.comment.lastParagraph : paragraph

  if (node.nodeType === ELEMENT_NODE) {
    const el = node as Element
    const childFormatting = { ...formatting }
    const childExternalUrl = el.nodeName.toLowerCase() === "a" ? el.getAttribute("href") || options.externalUrl : options.externalUrl
    let childComment = options.comment

    // the bookmark of the id is placed with the first content of the element
    expectBookmark(paragraph, el)

    // language and direction of the text (a paragraph element sets the direction of its paragraph)
    const lang = el.getAttribute("lang")
    const dir = el.getAttribute("dir")

    if (lang !== null && LANGUAGE_TAG.test(lang)) {
      childFormatting.language = lang
    }
    if (dir === "rtl" || dir === "ltr") {
      childFormatting.rtl = dir === "rtl"
      if (el.nodeName.toLowerCase() in PARAGRAPH_ELEMENTS) {
        paragraph.rtl(dir === "rtl")
      }
    }

    switch (el.nodeName.toLowerCase()) {
      case "b":
      case "strong":
        childFormatting.bold = true
        break
      case "i":
      case "em":
        childFormatting.italic = true
        break
      case "u":
        childFormatting.underline = true
        break
      case "s":
      case "del":
      case "strike":
        childFormatting.strikethrough = true
        break
      case "ins":
        childFormatting.underline = true
        break
      case "mark":
        childFormatting.highlight = "yellow"
        break
      case "code":
      case "kbd":
      case "samp":
      case "tt":
        childFormatting.fontAlias = HTML_FONT_MONOSPACE
        break
      case "input":
        // task list check boxes
        if ((el.getAttribute("type") || "").toLowerCase() === "checkbox") {
          newChunk(paragraph)
            .with(formatting)
            .text(el.hasAttribute("checked") ? "☑" : "☐")
          endsWithSpace.set(paragraph, false)
        }
        return
      case "sub":
        childFormatting.flags = (childFormatting.flags || []).concat("subscript").filter((flag) => flag !== "superscript")
        break
      case "sup":
        childFormatting.flags = (childFormatting.flags || []).concat("superscript").filter((flag) => flag !== "subscript")
        break
      case "a":
        childFormatting.styleAlias = HTML_STYLE_HYPERLINK
        break
      case "br":
        if (options.comment) {
          options.comment.newParagraph()
        } else {
          paragraph.withText({ special: "lineBreak" })
          endsWithSpace.set(paragraph, true)
        }
        return
      case "img": {
        const picture = await conversionOf(paragraph).options.loadImage(node as HTMLImageElement)
        const alt = normalizeText(el.getAttribute("alt") || "", true, true)

        const title = normalizeText(el.getAttribute("title") || "", true, true)

        // an image that cannot be loaded is replaced by its alternative text
        if (picture !== null) {
          newChunk(paragraph).picture(picture, { ...(alt.length > 0 ? { altText: alt } : {}), ...(title.length > 0 ? { title } : {}) })
          endsWithSpace.set(paragraph, false)
        } else if (alt.length > 0) {
          newChunk(paragraph).with(formatting).text(alt)
          endsWithSpace.set(paragraph, false)
        }
        return
      }
      case "cite":
        if (paragraph.empty) {
          paragraph.withText(el.getAttribute("data-mark") || "†")
          endsWithSpace.set(paragraph, false)
        }
        childComment = paragraph.lastChunk.comment.highlight("firstWord")
        childParagraph = childComment.lastParagraph.with({ styleAlias: HTML_STYLE_COMMENT })
        // the comment paragraph style formats the comment text
        delete childFormatting.styleAlias
        break
    }

    // white space is trimmed at the start and end of a block: a comment starts a new one
    const block = childComment !== options.comment
    let i = 0

    for (const child of iterator(node.childNodes)) {
      await visitParagraphElement(child, childParagraph, childFormatting, {
        externalUrl: childExternalUrl,
        comment: childComment,
        preformatted: options.preformatted,
        trimBefore: (block || options.trimBefore) && i === 0,
        trimAfter: (block || options.trimAfter) && i === node.childNodes.length - 1,
      })
      i += 1
    }
  } else if (node.nodeType === TEXT_NODE) {
    let content = node.textContent || ""

    if (options.preformatted) {
      // like browsers, ignore the line break right after <pre> and right before </pre>
      if (options.trimBefore) {
        content = content.replace(/^(\r\n|\r|\n)/, "")
      }
      if (options.trimAfter) {
        content = content.replace(/(\r\n|\r|\n)$/, "")
      }
    } else {
      content = normalizeText(content, options.trimBefore, options.trimAfter)

      // collapse white space across text nodes, and drop it at the start of a paragraph
      if (content.startsWith(" ") && (endsWithSpace.get(childParagraph) ?? true)) {
        content = content.substring(1)
      }
    }
    if (content.length === 0) {
      return
    }
    endsWithSpace.set(childParagraph, !options.preformatted && content.endsWith(" "))

    // preformatted line breaks and tabs become special content (normal text has none left)
    const items: (string | RTFSpecialContent)[] = content
      .split(/(\r\n|\r|\n|\t)/)
      .filter((item) => item.length > 0)
      .map((item) => (item === "\t" ? { special: "tab" } : /^[\r\n]/.test(item) ? { special: "lineBreak" } : item))

    if (options.externalUrl) {
      for (const item of items) {
        if (typeof item !== "string") {
          childParagraph.withText(item)
          continue
        }

        const chunk = newChunk(childParagraph)

        if (options.externalUrl.startsWith("#")) {
          const alias = fragmentAlias(options.externalUrl)

          chunk.bookmarkLink(alias)
          conversionOf(childParagraph).bookmarkLinks.push({ chunk, alias })
        } else {
          chunk.externalLink(options.externalUrl)
        }
        chunk.with(formatting).text(item)
      }
    } else {
      newChunk(childParagraph).with(formatting)
      childParagraph.withText(...items)
    }
  }
}

/**
 * New chunk carrying the pending bookmarks, if any: the first content of the elements waiting for it. When several
 * elements wait for the same content, their ids are aliases of one bookmark
 */
function newChunk(paragraph: ParagraphBuilder): CharacterBuilder {
  const chunk = paragraph.newChunk()
  const [first, ...others] = conversionOf(paragraph).pendingBookmarks.splice(0)

  if (first !== undefined) {
    chunk.bookmark(first)
    for (const alias of others) {
      paragraph.document.withBookmark(alias, first)
    }
  }
  return chunk
}

function normalizeText(text: string, trimBefore?: boolean, trimAfter?: boolean): string {
  // HTML white space only: \s would also collapse non-breaking spaces
  let value = text.replace(/[ \t\n\f\r]+/g, " ")

  if (trimBefore) {
    value = value.replace(/^ /, "")
  }
  if (trimAfter) {
    value = value.replace(/ $/, "")
  }
  return value
}

function* iterator<T>(source: { length: number; item(i: number): T }): Iterable<T> {
  let i = 0

  while (i < source.length) {
    yield source.item(i)
    i += 1
  }
}
