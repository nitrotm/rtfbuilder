import { resolveSectionFormatting } from "../document"
import { RTFElement, RTFLineNumbering, RTFPageSetup, RTFSection, RTFSectionFormatting } from "../types"
import { toTwip } from "../utils"

import {
  CONTENT_TYPE_FOOTER,
  convertBorderProps,
  CONTENT_TYPE_HEADER,
  createRelationshipRegistry,
  generateElements,
  OOXMLDocumentModel,
  RELATIONSHIP_TYPE_FOOTER,
  RELATIONSHIP_TYPE_HEADER,
  RELATIONSHIPS_OFFICE_DOCUMENT_NS,
  SectionGeometry,
  WORDPROCESSINGML_MAIN_NS,
  XML_STANDALONE_HEADER,
} from "./base"

/** Generate section content from RTFSection */
export function generateSection(model: OOXMLDocumentModel, unresolvedSection: RTFSection, index: number): JSX.IntrinsicElements[] {
  const content: JSX.IntrinsicElements[] = []
  // the properties of the section style (and its base styles) are written with the section, like in rtf
  const section: RTFSection = { ...unresolvedSection, formatting: resolveSectionFormatting(model, unresolvedSection.formatting) }
  const geometry = generateSectionGeometry(model, section, index)

  content.push(...generateElements(model, model.relationshipRegistries["document.xml"], geometry, section.content))

  // If no content, add a default empty paragraph
  if (content.length === 0) {
    content.push(<w:p></w:p>)
  }

  // Add section properties at the end (generated after the content, as they depend on the footnotes it contains)
  const properties = generateSectionProperties(model, section, index, geometry)

  if (index < model.sections.length - 1) {
    content.push(
      <w:p>
        <w:pPr>{properties}</w:pPr>
      </w:p>
    )
  } else {
    content.push(properties)
  }
  return content
}

/** Compute the page geometry of a section */
function generateSectionGeometry(model: OOXMLDocumentModel, section: RTFSection, sectionIndex: number): SectionGeometry {
  const formatting = section.formatting
  // the paper size is the one of the document orientation: swap it for sections with the other orientation
  const swapped = formatting.landscape !== undefined && formatting.landscape !== (model.pageSetup.landscape ?? false)
  const pageWidth: number = toTwip(formatting.pageWidth ?? (swapped ? model.pageSetup.paperHeight : model.pageSetup.paperWidth))
  const pageHeight: number = toTwip(formatting.pageHeight ?? (swapped ? model.pageSetup.paperWidth : model.pageSetup.paperHeight))
  const marginLeft: number = toTwip(formatting.margin?.left ?? model.pageSetup.margin?.left)
  const marginRight: number = toTwip(formatting.margin?.right ?? model.pageSetup.margin?.right)
  const marginTop: number = toTwip(formatting.margin?.top ?? model.pageSetup.margin?.top)
  const marginBottom: number = toTwip(formatting.margin?.bottom ?? model.pageSetup.margin?.bottom)
  const gutter = toTwip(section.formatting.gutter ?? model.pageSetup.gutter)
  return {
    pageWidth,
    pageHeight,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    gutter,
    contentWidth: pageWidth - marginLeft - marginRight - gutter,
    contentHeight: pageHeight - marginTop - marginBottom,
    sectionIndex,
  }
}

/** Generate section properties */
function generateSectionProperties(model: OOXMLDocumentModel, section: RTFSection, index: number, geometry: SectionGeometry): JSX.IntrinsicElements {
  const sectPrChildren: JSX.IntrinsicElements[] = []
  const formatting = section.formatting
  const { pageWidth, pageHeight, marginLeft, marginRight, marginTop, marginBottom, gutter } = geometry

  // Headers and footers
  function registerHeader(kind: "first" | "even" | "default", content: RTFElement[]): string {
    const target = `${kind === "first" ? "firstHeader" : kind === "even" ? "evenHeader" : "header"}${index}.xml`

    model.relationshipRegistries[target] ||= createRelationshipRegistry()
    return model.relationshipRegistries["document.xml"].register({
      type: RELATIONSHIP_TYPE_HEADER,
      target,
      data: [
        XML_STANDALONE_HEADER,
        <w:hdr xmlns:w={WORDPROCESSINGML_MAIN_NS} xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS}>
          {generateElements(model, model.relationshipRegistries[target], geometry, content)}
        </w:hdr>,
      ].join(""),
      contentType: CONTENT_TYPE_HEADER,
    })
  }
  function registerFooter(kind: "first" | "even" | "default", content: RTFElement[]): string {
    const target = `${kind === "first" ? "firstFooter" : kind === "even" ? "evenFooter" : "footer"}${index}.xml`

    model.relationshipRegistries[target] ||= createRelationshipRegistry()
    return model.relationshipRegistries["document.xml"].register({
      type: RELATIONSHIP_TYPE_FOOTER,
      target,
      data: [
        XML_STANDALONE_HEADER,
        <w:ftr xmlns:w={WORDPROCESSINGML_MAIN_NS} xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS}>
          {generateElements(model, model.relationshipRegistries[target], geometry, content)}
        </w:ftr>,
      ].join(""),
      contentType: CONTENT_TYPE_FOOTER,
    })
  }

  if (formatting.titlePage && section.firstHeader) {
    const headerId = registerHeader("first", section.firstHeader)

    sectPrChildren.push(<w:headerReference w:type="first" r:id={headerId} />)
  }
  if (section.header) {
    const headerId = registerHeader("default", section.header)
    const evenHeaderId = section.evenHeader !== undefined ? registerHeader("even", section.evenHeader) : headerId

    sectPrChildren.push(<w:headerReference w:type="even" r:id={evenHeaderId} />)
    sectPrChildren.push(<w:headerReference w:type="default" r:id={headerId} />)
  }
  if (formatting.titlePage && section.firstFooter) {
    const footerId = registerFooter("first", section.firstFooter)

    sectPrChildren.push(<w:footerReference w:type="first" r:id={footerId} />)
  }
  if (section.footer) {
    const footerId = registerFooter("default", section.footer)
    const evenFooterId = section.evenFooter !== undefined ? registerFooter("even", section.evenFooter) : footerId

    sectPrChildren.push(<w:footerReference w:type="even" r:id={evenFooterId} />)
    sectPrChildren.push(<w:footerReference w:type="default" r:id={footerId} />)
  }

  const footnoteFormatMap: Record<RTFPageSetup["footnoteNumbering"], string> = {
    decimal: "decimal",
    lowercase: "lowerLetter",
    uppercase: "upperLetter",
    lowerRoman: "lowerRoman",
    upperRoman: "upperRoman",
    chicago: "chicago",
  }
  // const footnotePositionMap: Record<RTFPageSetup["footnotePosition"], string> = {
  //   bottom: "pageBottom",
  //   beneath: "beneathText",
  //   section: "sectEnd",
  //   document: "docEnd",
  // }

  if (model.footnoteRegistry.size > 0 && index === model.sections.length - 1) {
    sectPrChildren.push(
      <w:footnotePr>
        {/* <w:pos w:val={footnotePositionMap[model.pageSetup.footnotePosition || "bottom"]} /> */}
        <w:numFmt w:val={footnoteFormatMap[model.pageSetup.footnoteNumbering || "decimal"]} />
      </w:footnotePr>
    )
  }
  if (model.endnoteRegistry.size > 0 && index === model.sections.length - 1) {
    sectPrChildren.push(
      <w:endnotePr>
        {/* <w:pos w:val="docEnd" /> */}
        <w:numFmt w:val={footnoteFormatMap[model.pageSetup.endnoteNumbering || "decimal"]} />
      </w:endnotePr>
    )
  }

  // Section break type
  if (formatting.sectionBreak) {
    const breakMap: Record<RTFSectionFormatting["sectionBreak"], string> = {
      column: "nextColumn",
      nextPage: "nextPage",
      evenPage: "evenPage",
      oddPage: "oddPage",
      none: "continuous",
    }

    sectPrChildren.push(<w:type w:val={breakMap[formatting.sectionBreak]} />)
  }

  // Paper dimensions
  sectPrChildren.push(
    <w:pgSz
      w:w={pageWidth}
      w:h={pageHeight}
      w:orient={(formatting.landscape !== undefined ? formatting.landscape : model.pageSetup.landscape) ? "landscape" : "portrait"}
    />
  )

  // Page margins
  sectPrChildren.push(
    <w:pgMar
      w:top={marginTop}
      w:right={marginRight}
      w:bottom={marginBottom}
      w:left={marginLeft}
      w:gutter={gutter}
      w:header={toTwip(section.formatting.headerDistance, 708)}
      w:footer={toTwip(section.formatting.footerDistance, 708)}
    />
  )

  // Page borders, spaced from the page edge unless asked from the text
  if (formatting.pageBorders !== undefined) {
    const borders = formatting.pageBorders

    sectPrChildren.push(
      <w:pgBorders w:offsetFrom={formatting.pageBorderOffsetFrom ?? "page"}>
        {borders.top && <w:top {...convertBorderProps(model, borders.top)} />}
        {borders.left && <w:left {...convertBorderProps(model, borders.left)} />}
        {borders.bottom && <w:bottom {...convertBorderProps(model, borders.bottom)} />}
        {borders.right && <w:right {...convertBorderProps(model, borders.right)} />}
      </w:pgBorders>
    )
  }

  // Line numbering (w:start is the number before the first line, as Word writes it)
  if (formatting.lineNumbering !== undefined) {
    const numbering = formatting.lineNumbering
    const restartMap: Record<NonNullable<RTFLineNumbering["restart"]>, string> = { page: "newPage", section: "newSection", continuous: "continuous" }

    sectPrChildren.push(
      <w:lnNumType
        w:countBy={numbering.countBy}
        w:start={numbering.start !== undefined ? numbering.start - 1 : undefined}
        w:distance={numbering.distance !== undefined ? toTwip(numbering.distance) : undefined}
        w:restart={numbering.restart !== undefined ? restartMap[numbering.restart] : undefined}
      />
    )
  }

  // Page numbering (w:start restarts the numbering, at 1 unless pageNumberStart says otherwise)
  const pageNumberStart = formatting.pageNumberRestart ? (formatting.pageNumberStart ?? 1) : undefined

  if (formatting.pageNumberFormat !== undefined || pageNumberStart !== undefined) {
    const numberingMap: Record<RTFSectionFormatting["pageNumberFormat"], string> = {
      decimal: "decimal",
      upperRoman: "upperRoman",
      lowerRoman: "lowerRoman",
      upperLetter: "upperLetter",
      lowerLetter: "lowerLetter",
    }

    sectPrChildren.push(
      <w:pgNumType w:fmt={formatting.pageNumberFormat !== undefined ? numberingMap[formatting.pageNumberFormat] : undefined} w:start={pageNumberStart} />
    )
  }

  // Columns (spaced by 720 twips by default, like rtf), with the width of each column when they differ
  if ((formatting.columnCount || 1) > 1) {
    const space = toTwip(formatting.columnSpacing, 720)
    const widths = formatting.columnWidths

    sectPrChildren.push(
      <w:cols w:num={formatting.columnCount} w:space={space} w:equalWidth={widths === undefined} w:sep={formatting.lineBetweenColumns}>
        {widths?.map((column, index) => (
          <w:col w:w={toTwip(column.width)} w:space={index < widths.length - 1 ? toTwip(column.spacing, space) : undefined} />
        ))}
      </w:cols>
    )
  }

  // Vertical text alignment
  if (formatting.valign !== undefined) {
    const alignMap: Record<RTFSectionFormatting["valign"], string> = {
      top: "top",
      center: "center",
      bottom: "bottom",
      justified: "both",
    }

    sectPrChildren.push(<w:vAlign w:val={alignMap[formatting.valign]} />)
  }

  // Endnotes collected at the end of this section are deferred to the next one (endnotesHere is the docx default)
  if (formatting.suppressEndnotes && !formatting.endnotesHere) {
    sectPrChildren.push(<w:noEndnote />)
  }

  if (formatting.titlePage) {
    sectPrChildren.push(<w:titlePg />)
  }

  return <w:sectPr>{sectPrChildren}</w:sectPr>
}
