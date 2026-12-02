import { RichTextDocumentModel, DEFAULT_TAB_WIDTH, resolveParagraphFormatting } from "../document"
import { RTFFrame, RTFParagraphElement, RTFParagraphFlag, RTFParagraphFormatting, RTFTabStop } from "../types"
import { toTwip } from "../utils"

import { escapeRTFText, generateBorderStyle, SectionGeometry, tablePreamble } from "./base"
import { generateCharacter, generateCharacterFormatting } from "./character"
import { headingBookmark } from "./fields"
import { listTextOf } from "./list"

/** Frame control words: size, horizontal and vertical position (from their anchor, or aligned on it), wrapping and distance */
export function generateFrame(frame: RTFFrame): string {
  const parts: string[] = []
  const hAnchorMap: Record<NonNullable<RTFFrame["horizontalAnchor"]>, string> = { margin: "\\phmrg", page: "\\phpg", column: "\\phcol" }
  const vAnchorMap: Record<NonNullable<RTFFrame["verticalAnchor"]>, string> = { margin: "\\pvmrg", page: "\\pvpg", paragraph: "\\pvpara" }
  const xMap: Record<string, string> = { left: "\\posxl", center: "\\posxc", right: "\\posxr", inside: "\\posxi", outside: "\\posxo" }
  const yMap: Record<string, string> = { top: "\\posyt", center: "\\posyc", bottom: "\\posyb", inline: "\\posyil" }
  const wrapMap: Record<NonNullable<RTFFrame["wrap"]>, string> = {
    around: "\\wraparound",
    none: "\\overlay",
    notBeside: "\\nowrap",
    through: "\\wrapthrough",
    tight: "\\wraptight",
    auto: "\\wrapdefault",
  }

  if (frame.width !== undefined) parts.push(`\\absw${toTwip(frame.width)}`)
  if (frame.height !== undefined) parts.push(`\\absh${frame.heightRule === "exact" ? -toTwip(frame.height) : toTwip(frame.height)}`)
  parts.push(hAnchorMap[frame.horizontalAnchor ?? "column"])
  if (typeof frame.x === "string") parts.push(xMap[frame.x])
  else if (frame.x !== undefined) parts.push(toTwip(frame.x) < 0 ? `\\posnegx${-toTwip(frame.x)}` : `\\posx${toTwip(frame.x)}`)
  parts.push(vAnchorMap[frame.verticalAnchor ?? "paragraph"])
  if (typeof frame.y === "string") parts.push(yMap[frame.y])
  else if (frame.y !== undefined) parts.push(toTwip(frame.y) < 0 ? `\\posnegy${-toTwip(frame.y)}` : `\\posy${toTwip(frame.y)}`)
  if (frame.wrap !== undefined) parts.push(wrapMap[frame.wrap])
  if (frame.distance !== undefined) {
    const distance =
      typeof frame.distance === "object" && !("unit" in frame.distance) ? frame.distance : { horizontal: frame.distance, vertical: frame.distance }

    if (distance.horizontal !== undefined) parts.push(`\\dfrmtxtx${toTwip(distance.horizontal)}`)
    if (distance.vertical !== undefined) parts.push(`\\dfrmtxty${toTwip(distance.vertical)}`)
  }
  return parts.join("")
}

/**
 * Generate paragraph formatting control words
 *
 * listText is the RTF text of the number or bullet of a list item, for readers that do not understand lists (by default the
 * listText of the formatting)
 */
export function generateParagraphFormatting(model: RichTextDocumentModel, formatting: Partial<RTFParagraphFormatting> = {}, listText?: string): string {
  const parts: string[] = []

  // Positioned frame
  if (formatting.frame !== undefined) parts.push(generateFrame(formatting.frame))

  // Paragraph direction
  if (formatting.rtl) parts.push("\\rtlpar")

  // Paragraph alignment: left and right are the start and end of the line (like in docx), while \ql and \qr are the left and
  // right sides, so they are swapped in right-to-left paragraphs, which start on the right side by default
  if (formatting.align !== undefined || formatting.rtl) {
    const alignMap: Record<RTFParagraphFormatting["align"], string> = {
      left: formatting.rtl ? "\\qr" : "\\ql",
      center: "\\qc",
      right: formatting.rtl ? "\\ql" : "\\qr",
      justify: "\\qj",
      distribute: "\\qd",
    }

    parts.push(alignMap[formatting.align ?? "left"])
  }

  // Indentation and spacing
  let firstLineIndent = formatting.firstLineIndent !== undefined ? toTwip(formatting.firstLineIndent) : undefined
  let leftIndent = formatting.leftIndent !== undefined ? toTwip(formatting.leftIndent) : undefined

  if (formatting.listAlias !== undefined) {
    const list = model.listRegistry.get(formatting.listAlias)
    const listLevel = formatting.listLevel || 0
    const levels = list.item.levels || []
    const level = listLevel < levels.length ? levels[listLevel] : undefined
    const tabWidth = toTwip(model.typography.tabWidth || DEFAULT_TAB_WIDTH)

    leftIndent = (leftIndent || 0) + toTwip(level?.leftIndent, tabWidth * (1 + listLevel / 2))
    if (formatting.listItem) {
      firstLineIndent = (firstLineIndent || 0) + toTwip(level?.firstLineIndent, -tabWidth / 2)
      parts.push(`{\\listtext ${listText ?? escapeRTFText(formatting.listText ?? "")}\\tab}`)
      parts.push(`\\ls${list.index}`)
      parts.push(`\\ilvl${listLevel}`)
    } else {
      firstLineIndent = undefined
    }
  }
  if (firstLineIndent !== undefined) parts.push(`\\fi${toTwip(firstLineIndent)}`)
  if (leftIndent !== undefined) parts.push(`\\li${leftIndent}`)
  if (formatting.rightIndent !== undefined) parts.push(`\\ri${toTwip(formatting.rightIndent)}`)
  if (formatting.spaceBefore !== undefined) parts.push(`\\sb${toTwip(formatting.spaceBefore)}`)
  if (formatting.spaceAfter !== undefined) parts.push(`\\sa${toTwip(formatting.spaceAfter)}`)
  if (formatting.lineSpacing !== undefined) {
    // a positive \sl is a minimum height, a negative one an exact height, and \slmult1 makes it a multiple of single spacing
    const lineSpacing = Math.abs(toTwip(formatting.lineSpacing))

    switch (formatting.lineSpacingRule || "atLeast") {
      case "atLeast":
        parts.push(`\\sl${lineSpacing}\\slmult0`)
        break
      case "exact":
        parts.push(`\\sl-${lineSpacing}\\slmult0`)
        break
      case "auto":
        parts.push(`\\sl${lineSpacing}\\slmult1`)
        break
    }
  }

  // Custom tab stops: alignment and leader, then position
  for (const tab of formatting.tabs || []) {
    const alignMap: Record<NonNullable<RTFTabStop["align"]>, string> = { left: "", center: "\\tqc", right: "\\tqr", decimal: "\\tqdec" }
    const leaderMap: Record<NonNullable<RTFTabStop["leader"]>, string> = {
      none: "",
      dot: "\\tldot",
      middleDot: "\\tlmdot",
      hyphen: "\\tlhyph",
      underscore: "\\tlul",
      heavy: "\\tlth",
    }

    parts.push(`${alignMap[tab.align || "left"]}${leaderMap[tab.leader || "none"]}\\tx${toTwip(tab.position)}`)
  }

  // Paragraph borders
  if (formatting.borders !== undefined) {
    if (formatting.borders.top !== undefined) {
      parts.push("\\brdrt", generateBorderStyle(model, formatting.borders.top))
    }
    if (formatting.borders.bottom !== undefined) {
      parts.push("\\brdrb", generateBorderStyle(model, formatting.borders.bottom))
    }
    if (formatting.borders.left !== undefined) {
      parts.push("\\brdrl", generateBorderStyle(model, formatting.borders.left))
    }
    if (formatting.borders.right !== undefined) {
      parts.push("\\brdrr", generateBorderStyle(model, formatting.borders.right))
    }
  }

  // Paragraph shading
  if (formatting.backgroundColorAlias !== undefined) {
    parts.push(`\\cbpat${model.colorRegistry.index(formatting.backgroundColorAlias)}`)
  }

  // Outline level
  if (formatting.outlineLevel !== undefined) {
    parts.push(`\\outlinelevel${formatting.outlineLevel}`)
  }

  // Paragraph flags
  const flagsMap: Record<RTFParagraphFlag, string> = {
    keepLines: "\\keep",
    keepNext: "\\keepn",
    pageBreakBefore: "\\pagebb",
    suppressLineNumbers: "\\noline",
    contextualSpacing: "\\contextualspace",
    suppressHyphenation: "\\hyphpar0",
    noWidowControl: "\\nowidctlpar",
  }
  const flags = formatting.flags || []

  flags.forEach((flag) => parts.push(flagsMap[flag] || ""))
  return parts.join("")
}

/** Generate a paragraph element */
export function generateParagraph(model: RichTextDocumentModel, geometry: SectionGeometry, element: RTFParagraphElement): string {
  const parts: string[] = []
  const { formatting, characterFormatting } = resolveParagraphFormatting(model, element.formatting)
  let needSpace: boolean = true

  // Paragraph preamble (with the number or bullet of a list item, unless the formatting gives its text)
  const listText = formatting.listAlias !== undefined && formatting.listItem && formatting.listText === undefined ? listTextOf(model, element) : undefined
  const characterFormattingData = generateCharacterFormatting(model, characterFormatting)
  const paragraphFormattingData = generateParagraphFormatting(model, formatting, listText)

  const [bookmarkStart, bookmarkEnd] = headingBookmark(model, element)

  parts.push("\\pard\\plain")
  parts.push(tablePreamble(geometry))
  if (element.formatting.styleAlias !== undefined) {
    parts.push(`\\s${model.styleRegistry.index(element.formatting.styleAlias)}`)
    needSpace = true
  }
  if (characterFormattingData.length > 0) {
    parts.push(characterFormattingData)
    needSpace = true
  }
  if (paragraphFormattingData.length > 0) {
    parts.push(paragraphFormattingData)
    needSpace = true
  }

  // Generate content (inside the bookmark of a heading listed by a table of contents)
  if (bookmarkStart.length > 0) {
    parts.push(bookmarkStart)
    needSpace = false
  }
  for (const item of element.content) {
    const data = generateCharacter(model, geometry, item)

    if (needSpace) parts.push(" ")
    parts.push(data)
    // data ends with a control word (a backslash that is not itself escaped, i.e. preceded by an even number of backslashes)
    needSpace = /(?:^|[^\\])(?:\\\\)*\\[a-zA-Z]+-?[0-9]*$/.test(data)
  }

  parts.push(bookmarkEnd)

  // Paragraph postamble
  parts.push("\\par")
  return parts.join("")
}
