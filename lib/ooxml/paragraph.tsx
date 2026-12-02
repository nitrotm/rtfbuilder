import { DEFAULT_PARAGRAPH_STYLE_ALIAS, DEFAULT_TAB_WIDTH, resolveParagraphFormatting } from "../document"
import { RTFFrame, RTFParagraphElement, RTFParagraphFormatting, RTFTabStop } from "../types"
import { RTFRegistry, toTwip } from "../utils"

import { convertBorderProps, convertColorToHex, numberingId, OOXMLDocumentModel, OOXMLRelationship, SectionGeometry, styleId } from "./base"
import { generateCharacterElement, generateCharacterStyles } from "./character"
import { headingBookmark } from "./fields"

/** w:spacing line attributes of the line spacing (the rules mean the same as in RTF, "atLeast" by default) */
export function lineSpacingAttributes(formatting: Partial<RTFParagraphFormatting>): { "w:line"?: number; "w:lineRule"?: string } {
  if (formatting.lineSpacing === undefined) {
    return {}
  }
  return {
    "w:line": Math.abs(toTwip(formatting.lineSpacing)),
    "w:lineRule": formatting.lineSpacingRule || "atLeast",
  }
}

/** w:framePr of a frame: size, position (from the anchor, or aligned on it), anchors (text for the column and the paragraph) */
function frameProperties(frame: RTFFrame): JSX.IntrinsicElements {
  const anchorMap: Record<string, string> = { margin: "margin", page: "page", column: "text", paragraph: "text" }
  const distance =
    frame.distance === undefined || (typeof frame.distance === "object" && !("unit" in frame.distance))
      ? frame.distance
      : { horizontal: frame.distance, vertical: frame.distance }

  return (
    <w:framePr
      w:w={frame.width !== undefined ? toTwip(frame.width) : undefined}
      w:h={frame.height !== undefined ? toTwip(frame.height) : undefined}
      w:hRule={frame.height !== undefined ? (frame.heightRule ?? "atLeast") : undefined}
      w:hSpace={distance?.horizontal !== undefined ? toTwip(distance.horizontal) : undefined}
      w:vSpace={distance?.vertical !== undefined ? toTwip(distance.vertical) : undefined}
      w:wrap={frame.wrap}
      w:hAnchor={anchorMap[frame.horizontalAnchor ?? "column"]}
      w:vAnchor={anchorMap[frame.verticalAnchor ?? "paragraph"]}
      w:x={frame.x !== undefined && typeof frame.x !== "string" ? toTwip(frame.x) : undefined}
      w:xAlign={typeof frame.x === "string" ? frame.x : undefined}
      w:y={frame.y !== undefined && typeof frame.y !== "string" ? toTwip(frame.y) : undefined}
      w:yAlign={typeof frame.y === "string" ? frame.y : undefined}
    />
  )
}

/**
 * Paragraph properties (w:pPr children, in schema order) of paragraph formatting, for paragraphs and paragraph styles
 *
 * pStyle and numPr are the style and numbering of a paragraph; indent replaces the indentation of the formatting (list
 * paragraphs are indented by their list level)
 */
export function generateParagraphProperties(
  model: OOXMLDocumentModel,
  formatting: Partial<RTFParagraphFormatting>,
  options: Partial<{ pStyle: string; numPr: JSX.IntrinsicElements; indent: { left?: number; firstLine?: number } }> = {}
): JSX.IntrinsicElements[] {
  const children: JSX.IntrinsicElements[] = []
  const flags = formatting.flags || []
  const leftIndent = options.indent ? options.indent.left : formatting.leftIndent !== undefined ? toTwip(formatting.leftIndent) : undefined
  const firstLineIndent = options.indent ? options.indent.firstLine : formatting.firstLineIndent !== undefined ? toTwip(formatting.firstLineIndent) : undefined

  if (options.pStyle !== undefined) {
    children.push(<w:pStyle w:val={options.pStyle} />)
  }
  if (flags.includes("keepNext")) {
    children.push(<w:keepNext />)
  }
  if (flags.includes("keepLines")) {
    children.push(<w:keepLines />)
  }
  if (flags.includes("pageBreakBefore")) {
    children.push(<w:pageBreakBefore />)
  }
  if (formatting.frame !== undefined) {
    children.push(frameProperties(formatting.frame))
  }
  if (flags.includes("noWidowControl")) {
    children.push(<w:widowControl w:val={false} />)
  }
  if (options.numPr !== undefined) {
    children.push(options.numPr)
  }
  if (flags.includes("suppressLineNumbers")) {
    children.push(<w:suppressLineNumbers />)
  }
  if (formatting.borders !== undefined) {
    children.push(
      <w:pBdr>
        {formatting.borders.top && <w:top {...convertBorderProps(model, formatting.borders.top)} />}
        {formatting.borders.left && <w:left {...convertBorderProps(model, formatting.borders.left)} />}
        {formatting.borders.bottom && <w:bottom {...convertBorderProps(model, formatting.borders.bottom)} />}
        {formatting.borders.right && <w:right {...convertBorderProps(model, formatting.borders.right)} />}
      </w:pBdr>
    )
  }
  if (formatting.backgroundColorAlias !== undefined) {
    children.push(<w:shd w:val="clear" w:fill={convertColorToHex(model.colorRegistry.get(formatting.backgroundColorAlias).item)} />)
  }
  if (formatting.tabs !== undefined && formatting.tabs.length > 0) {
    const alignMap: Record<NonNullable<RTFTabStop["align"]>, string> = { left: "start", center: "center", right: "end", decimal: "decimal" }

    children.push(
      <w:tabs>
        {formatting.tabs.map((tab) => (
          <w:tab
            w:val={alignMap[tab.align || "left"]}
            w:leader={tab.leader !== undefined && tab.leader !== "none" ? tab.leader : undefined}
            w:pos={toTwip(tab.position)}
          />
        ))}
      </w:tabs>
    )
  }
  if (flags.includes("suppressHyphenation")) {
    children.push(<w:suppressAutoHyphens />)
  }
  if (formatting.rtl) {
    children.push(<w:bidi />)
  }

  // Spacing
  const spacingAttrs: Partial<Exclude<JSX.IntrinsicElements["w:spacing"], { "w:val"?: number }>> = {}

  if (formatting.spaceBefore !== undefined) {
    spacingAttrs["w:before"] = toTwip(formatting.spaceBefore)
  }
  if (formatting.spaceAfter !== undefined) {
    spacingAttrs["w:after"] = toTwip(formatting.spaceAfter)
  }
  Object.assign(spacingAttrs, lineSpacingAttributes(formatting))
  if (Object.keys(spacingAttrs).length > 0) {
    children.push(<w:spacing {...spacingAttrs} />)
  }

  // Indentation
  const indAttrs: Partial<JSX.IntrinsicElements["w:ind"]> = {}

  if (leftIndent !== undefined) {
    indAttrs["w:start"] = leftIndent
  }
  if (firstLineIndent !== undefined) {
    if (firstLineIndent < 0) {
      indAttrs["w:hanging"] = Math.abs(firstLineIndent)
    } else {
      indAttrs["w:firstLine"] = firstLineIndent
    }
  }
  if (formatting.rightIndent !== undefined) {
    indAttrs["w:end"] = toTwip(formatting.rightIndent)
  }
  if (Object.keys(indAttrs).length > 0) {
    children.push(<w:ind {...indAttrs} />)
  }
  if (flags.includes("contextualSpacing")) {
    children.push(<w:contextualSpacing />)
  }

  // Alignment
  if (formatting.align !== undefined) {
    const alignMap: Record<RTFParagraphFormatting["align"], string> = {
      left: "start",
      center: "center",
      right: "end",
      justify: "both",
      distribute: "distribute",
    }

    children.push(<w:jc w:val={alignMap[formatting.align]} />)
  }
  if (formatting.outlineLevel !== undefined) {
    children.push(<w:outlineLvl w:val={formatting.outlineLevel} />)
  }
  return children
}

/** Generate paragraph from RTFParagraphElement */
export function generateParagraph(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  geometry: SectionGeometry,
  element: RTFParagraphElement,
  options: Partial<{
    /** Set for the paragraph of an endnote, whose automatic mark references the endnote instead of a footnote */
    endnote: boolean
    /** Start the paragraph with a column break */
    columnBreakBefore: boolean
    /** End the paragraph with a column break */
    columnBreakAfter: boolean
  }> = {}
): JSX.IntrinsicElements {
  const { endnote = false, columnBreakBefore = false, columnBreakAfter = false } = options
  const formattingChildren: JSX.IntrinsicElements[] = []
  const { formatting, characterFormatting } = resolveParagraphFormatting(model, element.formatting)

  // List paragraphs: numbering of list items, and indentation of the list level
  let numPr: JSX.IntrinsicElements | undefined
  let indent: { left?: number; firstLine?: number } | undefined

  if (element.formatting.listAlias !== undefined) {
    const list = model.listRegistry.get(element.formatting.listAlias)
    const listLevel = formatting.listLevel || 0
    const levels = list.item.levels || []
    const level = listLevel < levels.length ? levels[listLevel] : undefined
    const tabWidth = toTwip(model.typography.tabWidth || DEFAULT_TAB_WIDTH)

    indent = { left: toTwip(formatting.leftIndent) + toTwip(level?.leftIndent, tabWidth * (1 + listLevel / 2)) }
    if (formatting.listItem) {
      numPr = (
        <w:numPr>
          <w:ilvl w:val={element.formatting.listLevel || 0} />
          <w:numId w:val={numberingId(model, element.formatting.listAlias, geometry.sectionIndex)} />
        </w:numPr>
      )
      indent.firstLine = toTwip(formatting.firstLineIndent) + toTwip(level?.firstLineIndent, -tabWidth / 2)
    }
  }
  formattingChildren.push(
    ...generateParagraphProperties(model, formatting, {
      pStyle: styleId(model, element.formatting.styleAlias || DEFAULT_PARAGRAPH_STYLE_ALIAS),
      numPr,
      indent,
    })
  )

  // Process character elements (inside the bookmark of a heading listed by a table of contents)
  const children: JSX.IntrinsicElements[] = []
  const bookmark = headingBookmark(model, element)

  for (const child of element.content) {
    children.push(...generateCharacterElement(model, relationshipRegistry, geometry, characterFormatting, child))
  }
  if (bookmark !== undefined) {
    children.unshift(bookmark[0])
    children.push(bookmark[1])
  }

  const footnoteMarkFormatting = formatting.footnoteMark ? generateCharacterStyles(model, { ...characterFormatting }) : []

  const columnBreak = (
    <w:r>
      <w:br w:type="column" />
    </w:r>
  )

  return (
    <w:p>
      {formattingChildren.length > 0 && <w:pPr>{formattingChildren}</w:pPr>}
      {columnBreakBefore && columnBreak}
      {formatting.footnoteMark && (
        <>
          <w:r>
            {footnoteMarkFormatting.length > 0 && <w:rPr>{footnoteMarkFormatting}</w:rPr>}
            {typeof formatting.footnoteMark === "string" ? <w:t>{formatting.footnoteMark}</w:t> : endnote ? <w:endnoteRef /> : <w:footnoteRef />}
          </w:r>
          <w:r>
            <w:tab />
          </w:r>
        </>
      )}
      {children}
      {columnBreakAfter && columnBreak}
    </w:p>
  )
}
