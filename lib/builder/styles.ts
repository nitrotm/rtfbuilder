import { DEFAULT_PARAGRAPH_STYLE_ALIAS } from "../document"
import { RTFStyle } from "../types"
import { pt } from "../utils"

/** Heading level: 0 is the title, 1-9 are the headings (with the outline levels 0-8) */
export type HeadingLevel = 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9

/** Alias of the built-in title style (Word's "Title") */
export const TITLE_STYLE_ALIAS = "Title"
/** Alias of the built-in style of a table of contents title (Word's "TOC Heading") */
export const TOC_HEADING_STYLE_ALIAS = "TOC Heading"

/**
 * Alias of the built-in style of a heading level: "Title" for level 0, "heading 1" to "heading 9" otherwise
 *
 * The aliases are Word's built-in style names, so Word and LibreOffice recognize the headings (navigation pane, table of
 * contents, PDF bookmarks).
 */
export function headingStyleAlias(level: HeadingLevel): string {
  return level === 0 ? TITLE_STYLE_ALIAS : `heading ${level}`
}

const HEADING_SPACING_BEFORE = [15, 20, 15, 10, 10, 10, 10, 10, 10, 10]
const HEADING_SPACING_AFTER = [30, 10, 8, 6, 6, 6, 6, 6, 6, 6]
const HEADING_FONT_SIZES = [26, 24, 20, 18, 16, 14, 13, 12, 12, 12]

/** Options of the built-in styles that depend on the page */
export type BuiltinStyleOptions = {
  /** Width between the margins, in twips (position of the page numbers of the table of contents entries) */
  contentWidth: number
}

/** Paragraph style based on, and followed by, the default paragraph style */
function paragraphStyle(name: string, style: Omit<RTFStyle, "type" | "name">): RTFStyle {
  return { type: "paragraph", name, baseStyleAlias: DEFAULT_PARAGRAPH_STYLE_ALIAS, nextStyleAlias: DEFAULT_PARAGRAPH_STYLE_ALIAS, ...style }
}

/** Definition of a built-in style by alias, undefined when the alias is not a built-in style */
export function builtinStyle(alias: string, options: Partial<BuiltinStyleOptions> = {}): RTFStyle | undefined {
  if (alias === TITLE_STYLE_ALIAS) {
    return paragraphStyle(alias, {
      paragraphFormatting: { spaceBefore: pt(HEADING_SPACING_BEFORE[0]), spaceAfter: pt(HEADING_SPACING_AFTER[0]), align: "center", flags: ["keepNext"] },
      characterFormatting: { bold: true, fontSize: pt(HEADING_FONT_SIZES[0]) },
    })
  }

  const heading = /^heading ([1-9])$/.exec(alias)

  if (heading) {
    const level = parseInt(heading[1])

    return paragraphStyle(alias, {
      paragraphFormatting: {
        spaceBefore: pt(HEADING_SPACING_BEFORE[level]),
        spaceAfter: pt(HEADING_SPACING_AFTER[level]),
        outlineLevel: level - 1,
        flags: ["keepNext"],
      },
      characterFormatting: { bold: true, fontSize: pt(HEADING_FONT_SIZES[level]), ...(level >= 7 ? { italic: true } : {}) },
    })
  }
  if (alias === TOC_HEADING_STYLE_ALIAS) {
    return paragraphStyle(alias, {
      paragraphFormatting: { spaceBefore: pt(HEADING_SPACING_BEFORE[1]), spaceAfter: pt(HEADING_SPACING_AFTER[1]), flags: ["keepNext"] },
      characterFormatting: { bold: true, fontSize: pt(HEADING_FONT_SIZES[2]) },
    })
  }

  const toc = /^toc ([1-9])$/.exec(alias)

  if (toc) {
    const level = parseInt(toc[1])

    // page numbers at the right margin, after a dot leader
    return paragraphStyle(alias, {
      paragraphFormatting: {
        ...(level > 1 ? { leftIndent: pt(11 * (level - 1)) } : {}),
        spaceAfter: pt(5),
        ...(options.contentWidth !== undefined ? { tabs: [{ position: options.contentWidth, align: "right", leader: "dot" }] } : {}),
      },
    })
  }
  return undefined
}
