import { DEFAULT_FONT_ALIAS, DEFAULT_PARAGRAPH_STYLE_ALIAS, DEFAULT_TAB_WIDTH, footnoteContent, resolveSectionFormatting } from "../document"
import { fieldResults } from "../fields"

import { OOXMLGenerationOptions } from "."
import {
  CORE_PROPERTIES_NS,
  DC_ELEMENTS_NS,
  DC_TERMS_NS,
  DCMI_TYPE_NS,
  generateElements,
  OOXMLDocumentModel,
  OOXMLRelationship,
  RELATIONSHIPS_OFFICE_DOCUMENT_NS,
  SectionGeometry,
  styleId,
  WORDPROCESSINGML_MAIN_NS,
  XML_STANDALONE_HEADER,
} from "./base"
import { generateSection } from "./section"
import { RTFFont, RTFFootnoteElement, RTFListLevel, RTFPageSetup, RTFViewSettings } from "../types"
import { listLevelText, pt, RTFRegistry, toHalfPoint, toTwip } from "../utils"
import { generateCharacterStyles } from "./character"
import { generateParagraph, generateParagraphProperties } from "./paragraph"

/** Generate core properties */
export function generateCoreProps(model: OOXMLDocumentModel, options: Partial<OOXMLGenerationOptions>): string {
  const now = new Date().toISOString()
  const info = model.info

  return (
    XML_STANDALONE_HEADER +
    (
      <cp:coreProperties
        xmlns:cp={CORE_PROPERTIES_NS}
        xmlns:dc={DC_ELEMENTS_NS}
        xmlns:dcterms={DC_TERMS_NS}
        xmlns:dcmitype={DCMI_TYPE_NS}
        xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"
      >
        <dc:creator>{options.creator ?? info.author}</dc:creator>
        <dc:description>{options.description ?? info.doccomm ?? info.comment}</dc:description>
        <dc:language>{model.language.latin}</dc:language>
        <dc:subject>{options.subject ?? info.subject}</dc:subject>
        <dc:title>{options.title ?? info.title}</dc:title>
        {info.category && <cp:category>{info.category}</cp:category>}
        <cp:lastModifiedBy>{info.operator}</cp:lastModifiedBy>
        <cp:revision>0</cp:revision>
        <cp:keywords>{options.keywords ?? info.keywords}</cp:keywords>
        <dcterms:created xsi:type="dcterms:W3CDTF">{model.creationDate.toISOString()}</dcterms:created>
        <dcterms:modified xsi:type="dcterms:W3CDTF">{now}</dcterms:modified>
      </cp:coreProperties>
    )
  )
}

/** Generate main document */
export function generateDocument(model: OOXMLDocumentModel): string {
  const bodyContent: JSX.IntrinsicElements[] = []

  // Generate all sections
  // Each section ends with its properties, whose section break type (a new page by default) starts the section
  for (const [index, section] of model.sections.entries()) {
    bodyContent.push(...generateSection(model, section, index))
  }

  // If no sections, add an empty section (an empty paragraph and the section properties of the page setup)
  if (bodyContent.length === 0) {
    bodyContent.push(...generateSection(model, { formatting: {}, content: [] }, 0))
  }

  return (
    XML_STANDALONE_HEADER +
    (
      <w:document xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS} xmlns:w={WORDPROCESSINGML_MAIN_NS}>
        <w:body>{bodyContent}</w:body>
      </w:document>
    )
  )
}

/** Generate styles */
export function generateStyles(model: OOXMLDocumentModel): string {
  const styles: JSX.IntrinsicElements[] = []
  const defaultFont = model.fontRegistry.get(DEFAULT_FONT_ALIAS)
  const defaultFontName = defaultFont?.item?.name || "Times New Roman"

  styles.push(
    <w:docDefaults>
      <w:rPrDefault>
        <w:rPr>
          <w:rFonts w:ascii={defaultFontName} w:hAnsi={defaultFontName} />
          <w:kern w:val={2} />
          <w:sz w:val={toHalfPoint(pt(12))} />
          <w:szCs w:val={toHalfPoint(pt(12))} />
          <w:lang w:val={model.language.latin} w:eastAsia={model.language.eastAsia} w:bidi={model.language.complex} />
        </w:rPr>
      </w:rPrDefault>
      <w:pPrDefault>
        <w:pPr>
          <w:suppressAutoHyphens />
        </w:pPr>
      </w:pPrDefault>
    </w:docDefaults>
  )

  for (const styleEntry of model.styleRegistry.entries()) {
    const style = styleEntry.item
    const styleChildren: JSX.IntrinsicElements[] = []

    // WordprocessingML has no section styles
    if (style.type === "section") {
      continue
    }

    // Add style name
    styleChildren.push(<w:name w:val={style.name || styleEntry.name} />)
    if (style.baseStyleAlias !== undefined) {
      styleChildren.push(<w:basedOn w:val={styleId(model, style.baseStyleAlias)} />)
    } else if ((style.type || "paragraph") === "paragraph" && styleEntry.name !== DEFAULT_PARAGRAPH_STYLE_ALIAS) {
      // paragraph styles inherit from the default paragraph style (character styles cannot be based on a paragraph style)
      styleChildren.push(<w:basedOn w:val={DEFAULT_PARAGRAPH_STYLE_ALIAS} />)
    }
    styleChildren.push(<w:next w:val={style.nextStyleAlias !== undefined ? styleId(model, style.nextStyleAlias) : styleEntry.name} />)

    // Add qFormat for quick styles (assuming all styles are quick styles for now)
    styleChildren.push(<w:qFormat />)

    // Paragraph properties (paragraph styles only) and run properties, written like those of paragraphs and runs
    const pPrChildren = (style.type || "paragraph") === "paragraph" ? generateParagraphProperties(model, style.paragraphFormatting || {}) : []
    const rPrChildren = generateCharacterStyles(model, style.characterFormatting || {})

    if (pPrChildren.length > 0) {
      styleChildren.push(<w:pPr>{pPrChildren}</w:pPr>)
    }
    if (rPrChildren.length > 0) {
      styleChildren.push(<w:rPr>{rPrChildren}</w:rPr>)
    }

    styles.push(
      <w:style w:type={style.type || "paragraph"} w:styleId={styleEntry.name}>
        {styleChildren}
      </w:style>
    )
  }

  return XML_STANDALONE_HEADER + <w:styles xmlns:w={WORDPROCESSINGML_MAIN_NS}>{styles}</w:styles>
}

/** Generate font table */
export function generateFontTable(model: OOXMLDocumentModel): string {
  const fonts: JSX.IntrinsicElements[] = []

  // Iterate through all registered fonts
  for (const fontEntry of model.fontRegistry.entries()) {
    const font = fontEntry.item

    // Create font element properties
    const fontProps: any = {}

    if (font.name) {
      fontProps["w:name"] = font.name
    }

    const fontChildren: JSX.IntrinsicElements[] = []

    // Add font alternate name if present
    if (font.falt) {
      fontChildren.push(<w:altName w:val={font.falt} />)
    }

    // <w:charset w:val="00" w:characterSet="windows-1252" />
    // <w:charset w:val="01" w:characterSet="utf-8" />
    // <w:charset w:val="02" />

    // Add font family
    if (font.family) {
      const familyMap: Record<RTFFont["family"], string> = {
        roman: "roman",
        swiss: "swiss",
        modern: "modern",
        script: "script",
        decor: "decorative",
        tech: "auto",
        nil: "auto",
      }

      fontChildren.push(<w:family w:val={familyMap[font.family]} />)
    }

    // Add font pitch
    if (font.pitch) {
      fontChildren.push(<w:pitch w:val={font.pitch} />)
    }

    // Add font signature - use defaults for now
    // In a full implementation, this would be based on the actual font characteristics
    // fontChildren.push(<w:sig w:usb="E0002AFF" w:usb1="C0007841" w:usb2="00000009" w:usb3="00000000" w:csb0="000001FF" w:csb1="00000000" />)

    fonts.push(<w:font {...fontProps}>{fontChildren}</w:font>)
  }

  return (
    XML_STANDALONE_HEADER +
    (
      <w:fonts xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS} xmlns:w={WORDPROCESSINGML_MAIN_NS}>
        {fonts}
      </w:fonts>
    )
  )
}

/** Generate settings */
export function generateSettings(model: OOXMLDocumentModel): string {
  const settings: JSX.IntrinsicElements[] = []

  const viewKindMap: Record<RTFViewSettings["viewKind"], string> = {
    none: "none",
    pageLayout: "print",
    outline: "outline",
    masterDocument: "masterPages",
    normal: "normal",
    online: "web",
  }

  settings.push(<w:view w:val={viewKindMap[model.viewSettings.viewKind || "normal"]} />)

  const zoomKindMap: Record<RTFViewSettings["viewZoomKind"], JSX.IntrinsicElements["w:zoom"]["w:val"]> = {
    none: "none",
    fullPage: "fullPage",
    bestFit: "bestFit",
    textWidth: "textFit",
  }

  settings.push(
    <w:zoom
      w:val={model.viewSettings.viewZoomKind !== undefined ? zoomKindMap[model.viewSettings.viewZoomKind] : undefined}
      w:percent={`${model.viewSettings.viewScale || 100}%`}
    />
  )

  // mirror margins are a document setting in docx: a section mirroring its margins mirrors those of the whole document
  if (model.pageSetup.marginMirror || model.sections.some((section) => resolveSectionFormatting(model, section.formatting).marginMirror)) {
    settings.push(<w:mirrorMargins />)
  }
  settings.push(<w:defaultTabStop w:val={toTwip(model.typography.tabWidth || DEFAULT_TAB_WIDTH)} />)
  if (model.typography.autoHyphenation) {
    settings.push(<w:autoHyphenation />)
  }
  if (model.typography.consecutiveHyphens !== undefined) {
    settings.push(<w:consecutiveHyphenLimit w:val={model.typography.consecutiveHyphens} />)
  }
  if (model.typography.hyphenationHotZone !== undefined) {
    settings.push(<w:hyphenationZone w:val={toTwip(model.typography.hyphenationHotZone)} />)
  }
  if (model.typography.hyphenateCaps !== undefined && !model.typography.hyphenateCaps) {
    settings.push(<w:doNotHyphenateCaps />)
  }
  if (model.pageSetup.facingPages) {
    settings.push(<w:evenAndOddHeaders />)
  }
  // ask Word to update the fields (page numbers of the tables of contents) when the document opens
  if (fieldResults(model).updateOnOpen) {
    settings.push(<w:updateFields w:val={true} />)
  }

  const footnoteFormatMap: Record<RTFPageSetup["footnoteNumbering"], string> = {
    decimal: "decimal",
    lowercase: "lowerLetter",
    uppercase: "upperLetter",
    lowerRoman: "lowerRoman",
    upperRoman: "upperRoman",
    chicago: "chicago",
  }
  const footnoteRestartMap: Record<RTFPageSetup["footnoteRestart"], string> = {
    continuous: "continuous",
    page: "eachPage",
    section: "eachSection",
  }
  const footnotePositionMap: Record<RTFPageSetup["footnotePosition"], string> = {
    bottom: "pageBottom",
    beneath: "beneathText",
    section: "sectEnd",
    document: "docEnd",
  }

  settings.push(
    <w:footnotePr>
      <w:pos w:val={footnotePositionMap[model.pageSetup.footnotePosition || "bottom"]} />
      <w:numFmt w:val={footnoteFormatMap[model.pageSetup.footnoteNumbering || "decimal"]} />
      <w:numStart w:val={model.pageSetup.footnoteStartNumber || 1} />
      <w:numRestart w:val={footnoteRestartMap[model.pageSetup.footnoteRestart || "continuous"]} />
    </w:footnotePr>
  )
  settings.push(
    <w:endnotePr>
      <w:pos w:val="docEnd" />
      <w:numFmt w:val={footnoteFormatMap[model.pageSetup.endnoteNumbering || "decimal"]} />
      <w:numStart w:val={model.pageSetup.endnoteStartNumber || 1} />
      <w:numRestart w:val="continuous" />
    </w:endnotePr>
  )

  // Compatibility settings: without doNotUseHTMLParagraphAutoSpacing, LibreOffice collapses the space after a paragraph and
  // the space before the next one to the larger of the two, instead of adding them like Word does (and like it does for
  // rtf); Word itself only applies this setting to automatic (HTML) paragraph spacing, which is never written
  settings.push(
    <w:compat>
      <w:doNotUseHTMLParagraphAutoSpacing />
      <w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="12" />
    </w:compat>
  )

  // document variables, shown by DOCVARIABLE fields
  const variables = Object.entries(model.variables)

  if (variables.length > 0) {
    settings.push(
      <w:docVars>
        {variables.map(([name, value]) => (
          <w:docVar w:name={name} w:val={value} />
        ))}
      </w:docVars>
    )
  }

  // languages of the theme fonts, the default languages of the document
  settings.push(<w:themeFontLang w:val={model.language.latin} w:eastAsia={model.language.eastAsia} w:bidi={model.language.complex} />)

  return XML_STANDALONE_HEADER + <w:settings xmlns:w={WORDPROCESSINGML_MAIN_NS}>{settings}</w:settings>
}

/** Generate list numbering */
export function generateNumbering(model: OOXMLDocumentModel): string {
  const children: JSX.IntrinsicElements[] = []

  for (const entry of model.listRegistry.entries()) {
    const list = entry.item
    const levels: JSX.IntrinsicElements[] = []

    list.levels.forEach((level, levelIndex) => {
      const formattingChildren: JSX.IntrinsicElements[] = []
      const indAttrs: Partial<JSX.IntrinsicElements["w:ind"]> = {}
      const tabWidth = toTwip(model.typography.tabWidth || DEFAULT_TAB_WIDTH)
      const leftIndent = toTwip(level.leftIndent, tabWidth * (1 + levelIndex / 2))
      const firstLineIndent = toTwip(level.firstLineIndent, -tabWidth / 2)

      formattingChildren.push(
        <w:tabs>
          <w:tab w:val="num" w:pos={0} />
        </w:tabs>
      )

      indAttrs["w:start"] = leftIndent
      if (firstLineIndent < 0) {
        indAttrs["w:hanging"] = Math.abs(firstLineIndent)
      } else {
        indAttrs["w:firstLine"] = firstLineIndent
      }
      formattingChildren.push(<w:ind {...indAttrs} />)

      // Numbering format
      const levelChildren: JSX.IntrinsicElements[] = []

      levelChildren.push(<w:start w:val={level.startAt || 1} />)

      const numFmtMap: Record<RTFListLevel["format"], string> = {
        none: "none",
        decimal: "decimal",
        lowerRoman: "lowerRoman",
        upperRoman: "upperRoman",
        lowerLetter: "lowerLetter",
        upperLetter: "upperLetter",
        bullet: "bullet",
      }

      levelChildren.push(<w:numFmt w:val={numFmtMap[level.format]} />)
      if (level.restartAfterLevel !== undefined) {
        levelChildren.push(<w:lvlRestart w:val={level.restartAfterLevel} />)
      }

      const levelText = listLevelText(level, levelIndex)

      if (levelText !== "" || level.text !== undefined) {
        levelChildren.push(<w:lvlText w:val={levelText} />)
      }

      const alignMap: Record<Exclude<RTFListLevel["justification"], undefined>, string> = {
        left: "start",
        center: "center",
        right: "end",
      }

      levelChildren.push(<w:lvlJc w:val={alignMap[level.justification || "left"]} />)
      levelChildren.push(<w:pPr>{formattingChildren}</w:pPr>)
      if (level.format === "bullet" && level.bullet?.fontAlias !== undefined) {
        const font = model.fontRegistry.get(level.bullet.fontAlias).item.name

        levelChildren.push(
          <w:rPr>
            <w:rFonts w:ascii={font} w:hAnsi={font} w:cs={font} w:hint="default" />
          </w:rPr>
        )
      }

      levels.push(<w:lvl w:ilvl={levelIndex}>{levelChildren}</w:lvl>)
    })
    children.push(<w:abstractNum w:abstractNumId={entry.index}>{levels}</w:abstractNum>)
  }
  for (const entry of model.listRegistry.entries()) {
    children.push(
      <w:num w:numId={entry.index}>
        <w:abstractNumId w:val={entry.index} />
      </w:num>
    )
  }
  // lists restarting in each section: one numbering instance per later section, restarting every level
  for (const override of model.numberingOverrides.values()) {
    const list = [...model.listRegistry.entries()].find((entry) => entry.index === override.abstractNumId)
    const levels = list?.item.levels || []

    children.push(
      <w:num w:numId={override.numId}>
        <w:abstractNumId w:val={override.abstractNumId} />
        {levels.map((level, levelIndex) => (
          <w:lvlOverride w:ilvl={levelIndex}>
            <w:startOverride w:val={level.startAt ?? 1} />
          </w:lvlOverride>
        ))}
      </w:num>
    )
  }

  return (
    XML_STANDALONE_HEADER +
    (
      <w:numbering xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS} xmlns:w={WORDPROCESSINGML_MAIN_NS}>
        {children}
      </w:numbering>
    )
  )
}

/** Content of a footnote or endnote: its first paragraph starts with the note mark, the other elements follow */
function generateNoteContent(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  geometry: SectionGeometry,
  item: RTFFootnoteElement
): JSX.IntrinsicElements[] {
  const [first, ...rest] = footnoteContent(item)

  if (first?.type !== "paragraph") {
    return generateElements(model, relationshipRegistry, geometry, footnoteContent(item))
  }
  return [
    generateParagraph(model, relationshipRegistry, geometry, first, { endnote: item.endnote === true }),
    ...generateElements(model, relationshipRegistry, geometry, rest),
  ]
}

/** Generate footnotes */
export function generateFootnotes(model: OOXMLDocumentModel): string {
  const children: JSX.IntrinsicElements[] = []
  const pageWidth: number = toTwip(model.pageSetup.paperWidth)
  const pageHeight: number = toTwip(model.pageSetup.paperHeight)
  const marginLeft: number = toTwip(model.pageSetup.margin?.left)
  const marginRight: number = toTwip(model.pageSetup.margin?.right)
  const marginTop: number = toTwip(model.pageSetup.margin?.top)
  const marginBottom: number = toTwip(model.pageSetup.margin?.bottom)
  const gutter = toTwip(model.pageSetup.gutter)
  const geometry: SectionGeometry = {
    pageWidth,
    pageHeight,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    gutter,
    contentWidth: pageWidth - marginLeft - marginRight - gutter,
    contentHeight: pageHeight - marginTop - marginBottom,
  }

  children.push(
    <w:footnote w:id={0} w:type="separator">
      <w:p>
        <w:r />
      </w:p>
    </w:footnote>,
    <w:footnote w:id={1} w:type="continuationSeparator">
      <w:p>
        <w:r />
      </w:p>
    </w:footnote>
  )
  for (const entry of model.footnoteRegistry.entries()) {
    children.push(<w:footnote w:id={entry.index}>{generateNoteContent(model, model.relationshipRegistries["footnotes.xml"], geometry, entry.item)}</w:footnote>)
  }
  return (
    XML_STANDALONE_HEADER +
    (
      <w:footnotes xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS} xmlns:w={WORDPROCESSINGML_MAIN_NS}>
        {children}
      </w:footnotes>
    )
  )
}

/** Generate endnotes */
export function generateEndnotes(model: OOXMLDocumentModel): string {
  const children: JSX.IntrinsicElements[] = []
  const pageWidth: number = toTwip(model.pageSetup.paperWidth)
  const pageHeight: number = toTwip(model.pageSetup.paperHeight)
  const marginLeft: number = toTwip(model.pageSetup.margin?.left)
  const marginRight: number = toTwip(model.pageSetup.margin?.right)
  const marginTop: number = toTwip(model.pageSetup.margin?.top)
  const marginBottom: number = toTwip(model.pageSetup.margin?.bottom)
  const gutter = toTwip(model.pageSetup.gutter)
  const geometry: SectionGeometry = {
    pageWidth,
    pageHeight,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    gutter,
    contentWidth: pageWidth - marginLeft - marginRight - gutter,
    contentHeight: pageHeight - marginTop - marginBottom,
  }

  children.push(
    <w:endnote w:id={0} w:type="separator">
      <w:p>
        <w:r />
      </w:p>
    </w:endnote>,
    <w:endnote w:id={1} w:type="continuationSeparator">
      <w:p>
        <w:r />
      </w:p>
    </w:endnote>
  )
  for (const entry of model.endnoteRegistry.entries()) {
    children.push(<w:endnote w:id={entry.index}>{generateNoteContent(model, model.relationshipRegistries["endnotes.xml"], geometry, entry.item)}</w:endnote>)
  }
  return (
    XML_STANDALONE_HEADER +
    (
      <w:endnotes xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS} xmlns:w={WORDPROCESSINGML_MAIN_NS}>
        {children}
      </w:endnotes>
    )
  )
}

/** Generate comments */
export function generateComments(model: OOXMLDocumentModel): string {
  const children: JSX.IntrinsicElements[] = []
  const pageWidth: number = toTwip(model.pageSetup.paperWidth)
  const pageHeight: number = toTwip(model.pageSetup.paperHeight)
  const marginLeft: number = toTwip(model.pageSetup.margin?.left)
  const marginRight: number = toTwip(model.pageSetup.margin?.right)
  const marginTop: number = toTwip(model.pageSetup.margin?.top)
  const marginBottom: number = toTwip(model.pageSetup.margin?.bottom)
  const gutter = toTwip(model.pageSetup.gutter)
  const geometry: SectionGeometry = {
    pageWidth,
    pageHeight,
    marginLeft,
    marginRight,
    marginTop,
    marginBottom,
    gutter,
    contentWidth: pageWidth - marginLeft - marginRight - gutter,
    contentHeight: pageHeight - marginTop - marginBottom,
  }

  for (const entry of model.commentRegistry.entries()) {
    const timestamp = entry.item.timestamp || model.creationDate
    const author = entry.item.author || model.author
    const initials = author.match(/\b\w/g)?.join("")?.toUpperCase() || "NA"

    children.push(
      <w:comment w:id={entry.index} w:author={author} w:initials={initials} w:date={timestamp.toISOString()}>
        {generateElements(model, model.relationshipRegistries["comments.xml"], geometry, entry.item.content)}
      </w:comment>
    )
  }
  return (
    XML_STANDALONE_HEADER +
    (
      <w:comments xmlns:r={RELATIONSHIPS_OFFICE_DOCUMENT_NS} xmlns:w={WORDPROCESSINGML_MAIN_NS}>
        {children}
      </w:comments>
    )
  )
}
