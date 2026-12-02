import { RichTextDocumentBuilder } from "../builder"
import { CommentBuilder } from "../builder/comment"
import { RTFSpecialContent } from "../builder/base"
import { CharacterBuilder } from "../builder/character"
import { ListItemBuilder } from "../builder/list"
import { ParagraphBuilder } from "../builder/paragraph"
import { SectionBuilder } from "../builder/section"
import { TableBuilder, TableRowBuilder } from "../builder/table"
import { RTFCharacterFormatting } from "../types"
import { createPictureDataFromImage, pt } from "../utils"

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

// character styles
export const HTML_STYLE_HYPERLINK = "hyperlink"

// dom node types
const ELEMENT_NODE = 1
const TEXT_NODE = 3

/** Whether the content written to a paragraph so far ends with white space (unset: nothing written yet) */
const endsWithSpace = new WeakMap<ParagraphBuilder, boolean>()

/** Paragraphs of root block elements (p, headings...): root inline content after one of them starts a new paragraph */
const blockParagraphs = new WeakSet<ParagraphBuilder>()

export async function createBuilderFromSimpleHtml(source: Document): Promise<RichTextDocumentBuilder> {
  const body = source.getElementsByTagName("body").item(0)
  const builder = new RichTextDocumentBuilder()
  const section = builder.newSection()

  builder.withColor("hyperlink", { red: 0, green: 0, blue: 255 })
  builder.withColor("hr", { red: 200, green: 200, blue: 200 })
  builder.withStyle(HTML_STYLE_H1, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(24), spaceAfter: pt(12) },
    characterFormatting: { fontSize: pt(24), bold: true },
  })
  builder.withStyle(HTML_STYLE_H2, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(20), spaceAfter: pt(12) },
    characterFormatting: { fontSize: pt(20), bold: true },
  })
  builder.withStyle(HTML_STYLE_H3, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(16), spaceAfter: pt(12) },
    characterFormatting: { fontSize: pt(16), bold: true },
  })
  builder.withStyle(HTML_STYLE_H4, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(14), spaceAfter: pt(12) },
    characterFormatting: { fontSize: pt(14), bold: true },
  })
  builder.withStyle(HTML_STYLE_H5, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(13), spaceAfter: pt(12) },
    characterFormatting: { fontSize: pt(13), bold: true },
  })
  builder.withStyle(HTML_STYLE_H6, {
    type: "paragraph",
    paragraphFormatting: { spaceBefore: pt(12), spaceAfter: pt(12) },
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
    characterFormatting: { fontSize: pt(10) },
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
  builder.withStyle(HTML_STYLE_HYPERLINK, {
    type: "character",
    characterFormatting: { colorAlias: "hyperlink", underline: true },
  })
  if (body) {
    for (const child of iterator(body.childNodes)) {
      await visitRootNode(child, section)
    }
  }
  return builder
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
        const list = section.body.newList().level(0, { format: node.nodeName.toLowerCase() === "ul" ? "bullet" : "decimal" })

        for (const itemEl of iterator(node.childNodes)) {
          if (itemEl.nodeType !== ELEMENT_NODE || itemEl.nodeName.toLowerCase() !== "li") {
            continue
          }
          await visitListItemElement(itemEl as HTMLLIElement, list.newItem())
        }
        break
      case "table":
        await visitTableElement(node as HTMLTableElement, section.body.newTable())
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
const QUOTE_ROOT_ELEMENTS = ["ul", "ol", "table", "hr"]

/** Blockquote: block children become quote paragraphs of their own, inline content between them is grouped in quote paragraphs */
async function visitBlockquoteElement(node: ChildNode, section: SectionBuilder) {
  const children = Array.from(node.childNodes)
  const blockName = (child: ChildNode | undefined) =>
    child !== undefined && child.nodeType === ELEMENT_NODE && [...QUOTE_BLOCK_ELEMENTS, ...QUOTE_ROOT_ELEMENTS].includes(child.nodeName.toLowerCase())
      ? child.nodeName.toLowerCase()
      : null
  let paragraph: ParagraphBuilder | null = null

  for (let i = 0; i < children.length; i++) {
    const child = children[i]
    const name = blockName(child)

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
          trimBefore: i === 0 || blockName(children[i - 1]) !== null,
          trimAfter: i === children.length - 1 || blockName(children[i + 1]) !== null,
        }
      )
      continue
    }
    paragraph = null
  }
}

/** Inline elements that may appear at the root, outside of a paragraph */
const ROOT_INLINE_ELEMENTS = ["b", "strong", "i", "em", "u", "s", "sub", "sup", "img"]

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

async function visitListItemElement(el: HTMLLIElement, item: ListItemBuilder) {
  const children = Array.from(el.childNodes)
  let trimBefore = true

  for (let i = 0; i < children.length; i++) {
    const childEl = children[i]

    if (childEl.nodeType === ELEMENT_NODE && ["ul", "ol"].includes(childEl.nodeName.toLowerCase())) {
      // note: currently only one style per level is supported
      item.list.level(item.level + 1, { format: childEl.nodeName.toLowerCase() === "ul" ? "bullet" : "decimal" })
      for (const itemEl of iterator(childEl.childNodes)) {
        if (itemEl.nodeType !== ELEMENT_NODE || itemEl.nodeName.toLowerCase() !== "li") {
          continue
        }
        await visitListItemElement(itemEl as HTMLLIElement, item.newItem())
      }
      trimBefore = true
      continue
    }

    await visitParagraphElement(
      childEl,
      item.lastParagraph,
      { styleAlias: HTML_STYLE_LIST },
      {
        trimBefore,
        // the item text ends at the end of the item or before a nested list
        trimAfter: i === children.length - 1 || (children[i + 1].nodeType === ELEMENT_NODE && ["ul", "ol"].includes(children[i + 1].nodeName.toLowerCase())),
      }
    )
    trimBefore = false
  }
}

async function visitTableElement(el: HTMLTableElement | HTMLTableSectionElement, table: TableBuilder) {
  for (const child of iterator(el.childNodes)) {
    if (child.nodeType !== ELEMENT_NODE) {
      continue
    }

    const childEl = child as HTMLElement

    switch (childEl.nodeName.toLowerCase()) {
      case "thead":
        for (const rowEl of iterator(childEl.childNodes)) {
          if (rowEl.nodeType === ELEMENT_NODE && rowEl.nodeName.toLowerCase() === "tr") {
            await visitTableRowElement(rowEl as HTMLTableRowElement, table.newHeaderRow())
          }
        }
        break
      case "tbody":
      case "tfoot":
        await visitTableElement(childEl as HTMLTableSectionElement, table)
        break
      case "tr":
        await visitTableRowElement(
          childEl as HTMLTableRowElement,
          [...iterator(childEl.childNodes)].some((x) => x.nodeName.toLowerCase() === "th") ? table.newHeaderRow() : table.newRow()
        )
        break
      case "caption":
        // TODO:
        break
    }
  }
}

async function visitTableRowElement(el: HTMLTableRowElement, row: TableRowBuilder) {
  for (const childEl of iterator(el.childNodes)) {
    if (childEl.nodeType !== ELEMENT_NODE || !(childEl.nodeName.toLowerCase() === "th" || childEl.nodeName.toLowerCase() === "td")) {
      continue
    }
    await visitParagraphElement(childEl, row.newCell().newParagraph(), { styleAlias: HTML_STYLE_TABLE }, { trimBefore: true, trimAfter: true })
  }
}

async function visitParagraphElement(
  node: ChildNode,
  paragraph: ParagraphBuilder,
  formatting: Partial<RTFCharacterFormatting>,
  options: Partial<{
    /** bookmark of the closest element with an id, placed with the first content of that element */
    bookmark: { alias?: string }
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
    const id = el.getAttribute("id")
    const childBookmark = id ? { alias: id } : options.bookmark
    const childExternalUrl = el.nodeName.toLowerCase() === "a" ? el.getAttribute("href") || options.externalUrl : options.externalUrl
    let childComment = options.comment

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
        childFormatting.strikethrough = true
        break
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
      case "img":
        newChunk(paragraph, childBookmark).picture(await createPictureDataFromImage(node as HTMLImageElement, "jpeg"))
        endsWithSpace.set(paragraph, false)
        return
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
        bookmark: childBookmark,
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

        const chunk = newChunk(childParagraph, options.bookmark)

        if (options.externalUrl.startsWith("#")) {
          chunk.bookmarkLink(options.externalUrl.substring(1))
        } else {
          chunk.externalLink(options.externalUrl)
        }
        chunk.with(formatting).text(item)
      }
    } else {
      newChunk(childParagraph, options.bookmark).with(formatting)
      childParagraph.withText(...items)
    }
  }
}

/** New chunk carrying the pending bookmark, if any: the bookmark is shared by the descendants of the element and placed once */
function newChunk(paragraph: ParagraphBuilder, bookmark?: { alias?: string }): CharacterBuilder {
  const chunk = paragraph.newChunk()

  if (bookmark?.alias !== undefined) {
    chunk.bookmark(bookmark.alias)
    bookmark.alias = undefined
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
