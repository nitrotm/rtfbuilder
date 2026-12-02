/**
 * RTF Type Definitions
 */

// ============================================================================
// Document Properties
// ============================================================================

/** Character set options */
export type RTFCharset = "ansi" | "mac" | "pc" | "pca"

/** User-settable document information - use Partial<RTFDocumentInfo> when optional */
export type RTFDocumentInfo = {
  title: string // \title
  subject: string // \subject
  author: string // \author
  manager: string // \manager
  company: string // \company
  operator: string // \operator
  category: string // \category
  keywords: string // \keywords
  comment: string // \comment
  doccomm: string // \doccomm
  hlinkbase: string // \hlinkbase
}

/** Default languages of a document, as BCP-47 tags - \deflang \deflangfe \adeflang / w:lang in the document defaults */
export type RTFDocumentLanguage = {
  latin: string // language of the text (default: "en-US")
  eastAsia?: string // language of East Asian text
  complex?: string // language of complex script (right-to-left) text
}

/** Value of a custom document property - {\*\userprops} / docProps/custom.xml */
export type RTFPropertyValue = string | number | boolean | Date

/** Page setup and margins - use Partial<RTFPageSetup> when optional */
export type RTFPageSetup = {
  paperWidth: RTFSize // \paperwN - paper size
  paperHeight: RTFSize // \paperhN - paper size
  margin: Partial<RTFRect> // \marglN \margrN \margtN \margbN - page margins
  gutter: RTFSize // \gutterN - gutter size
  landscape: boolean // \landscape - landscape orientation
  facingPages: boolean // \facingp - enable facing pages
  marginMirror: boolean // \margmirror - mirror margins for facing pages

  // Footnotes
  footnotePosition: "bottom" | "beneath" | "section" | "document" // \ftnbj, \ftntj, \endnotes, \enddoc
  footnoteNumbering: "decimal" | "lowercase" | "uppercase" | "lowerRoman" | "upperRoman" | "chicago" // \ftnnar, \ftnnalc, etc.
  endnoteNumbering: "decimal" | "lowercase" | "uppercase" | "lowerRoman" | "upperRoman" | "chicago" // \aftnnar, \aftnnalc, etc.
  footnoteRestart: "page" | "section" | "continuous" // \ftnrstpg, \ftnrestart, \ftnrstcont
  footnoteStartNumber: number // \ftnstartN
  endnoteStartNumber: number // \aftnstart
}

/** Document view settings - use Partial<RTFViewSettings> when optional */
export type RTFViewSettings = {
  viewKind: "none" | "pageLayout" | "outline" | "masterDocument" | "normal" | "online" // \viewkindN
  viewScale: number // \viewscaleN
  viewZoomKind: "none" | "fullPage" | "bestFit" | "textWidth" // \viewzkN - 0=none, 1=full page, 2=best fit, 3=text width
}

/** Typography settings - use Partial<RTFTypographySettings> when optional */
export type RTFTypographySettings = {
  autoHyphenation: boolean // \hyphauto
  hyphenationHotZone: RTFSize // \hyphhotzN
  consecutiveHyphens: number // \hyphconsecN
  tabWidth: RTFSize // \deftabN
  hyphenateCaps: boolean // \hyphcaps
}

// ============================================================================
// Basic Types
// ============================================================================

/** Size specification - either twips (number) or with explicit unit */
export type RTFSize =
  | number
  | {
      unit: "mm" | "cm" | "pt" | "in" | "px"
      value: number
    }

/** Margin or padding definition - use Partial<RTFRect> when optional */
export type RTFRect = {
  top: RTFSize
  right: RTFSize
  bottom: RTFSize
  left: RTFSize
}

/** Border definition - use Partial<RTFBorder> when optional */
export type RTFBorder = {
  style: "single" | "double" | "dotted" | "dashed" | "triple" | "wave" | "none" // Border style
  width: RTFSize // Border width
  colorAlias: string // Reference to color by alias
  spacing: RTFSize // Space from text
}

/** Collection of borders for all four sides */
export type RTFBorders = {
  top: Partial<RTFBorder>
  right: Partial<RTFBorder>
  bottom: Partial<RTFBorder>
  left: Partial<RTFBorder>
}

/** Table border properties including horizontal and vertical inside borders */
export type RTFTableBorders = RTFBorders & {
  horizontal: Partial<RTFBorder>
  vertical: Partial<RTFBorder>
}

// ============================================================================
// Registries
// ============================================================================

/** Style definition */
export type RTFStyle = {
  type: "character" | "paragraph" | "section" // \cs, \s or \ds
  baseStyleAlias?: string // Reference to base style by alias
  nextStyleAlias?: string // Reference to next style by alias
  name?: string // RTF style name shown to user (defaults to alias if not provided)
  characterFormatting?: Partial<RTFCharacterFormatting>
  paragraphFormatting?: Partial<RTFParagraphFormatting>
  sectionFormatting?: Partial<RTFSectionFormatting>
}

/** Color definition */
export type RTFColor = {
  red: number // 0-255
  green: number // 0-255
  blue: number // 0-255
}

/** Font definition */
export type RTFFont = {
  name: string // Font name (e.g., "Arial")
  family: "roman" | "swiss" | "modern" | "script" | "decor" | "tech" | "nil" // Font family
  charset?: number // Font charset code (e.g., 0=ANSI, 1=Default, 2=Symbol, etc.)
  pitch?: "fixed" | "variable" | "default" // Font pitch
  falt?: string // Font alternate name
}

/** Number format of list levels (\levelnfcN, w:numFmt) */
export type RTFNumberFormat = "decimal" | "lowerRoman" | "upperRoman" | "lowerLetter" | "upperLetter"

/** List level definition - use Partial<RTFListLevelSettings> when optional */
export type RTFListLevel = {
  // Level numbering
  format: RTFNumberFormat | "bullet" | "none" // \levelnfcN - numbers (1, i, I, a, A), a bullet or nothing
  text?: string // \leveltext - number text with %1-%9 for the numbers of levels 1-9, e.g. "%1.%2." (default: "%N." with the level's own number)
  bullet?: { char: string; fontAlias?: string } // bullet character and font (default: • ◦ ▪ ▫ by level, in the paragraph font)
  justification?: "left" | "center" | "right" // \leveljcN - Number/bullet alignment (0=left, 1=center, 2=right)
  startAt?: number // \levelstartatN - Starting number for this level (default: 1)
  restartAfterLevel?: number // w:lvlRestart - Restart numbering after this 1-based level (0=never, 1=level 1, etc.; default: after any higher level)

  // Indentation and spacing
  leftIndent?: RTFSize // \liN - Left indent for paragraph
  firstLineIndent?: RTFSize // \fiN - First line indent (usually negative for hanging)
}

/** List definition in list table - use Partial<RTFListDefinition> when optional */
export type RTFList = {
  // List levels (up to 9 levels, 0-8)
  levels: RTFListLevel[] // \listlevel definitions

  // List options
  restartEachSection?: boolean // \listrestarthdnN - Restart numbering each section
}

// ============================================================================
// Paragraphs and Characters
// ============================================================================

/**
 * Supported picture types - \pngblip, \jpegblip, \emfblip, \wmetafile8; gif and svg have no rtf picture type, rtf writes their
 * png or jpeg fallback instead (docx writes svg pictures with their fallback for readers without svg)
 */
export type RTFPictureType = "png" | "jpeg" | "emf" | "wmf" | "gif" | "svg"

/** Picture data with format and dimensions */
export type RTFPictureData = {
  format: RTFPictureType // Picture format
  data: Uint8Array // Binary image data
  width: number // \picwN - original width in pixels (at 96 dpi for metafiles and svg)
  height: number // \pichN - original height in pixels (at 96 dpi for metafiles and svg)
  fallback?: RTFPictureData // png or jpeg version of a gif or svg picture (required for them)
}

/** Position and text wrapping of a floating picture - {\shp} / wp:anchor */
export type RTFPictureFloat = {
  align?: "left" | "center" | "right" // horizontal alignment on the horizontal reference (instead of x)
  x?: RTFSize // horizontal offset from the horizontal reference (default: 0)
  y?: RTFSize // vertical offset from the vertical reference (default: 0)
  horizontalRelativeTo?: "margin" | "page" | "column" // horizontal reference (default: column)
  verticalRelativeTo?: "paragraph" | "margin" | "page" // vertical reference (default: paragraph)
  wrap?: "square" | "topAndBottom" | "none" | "behind" // text wraps around the picture, above and below it, or not (in front of or behind the text)
  distance?: RTFSize | Partial<RTFRect> // distance between the picture and the text (default: 0)
}

/** Picture properties */
export type RTFPictureFormatting = {
  displayWidth: RTFSize // \picwgoalN - desired display width
  displayHeight: RTFSize // \pichgoalN - desired display height
  cropTop: number // \piccroptN - pixels to crop from top
  cropBottom: number // \piccropbN - pixels to crop from bottom
  cropLeft: number // \piccroplN - pixels to crop from left
  cropRight: number // \piccroprN - pixels to crop from right
  altText: string // {\sp{\sn wzDescription}} / wp:docPr descr - text alternative for readers that cannot see the picture
  title: string // {\sp{\sn wzName}} / wp:docPr title - title of the picture
  float: RTFPictureFloat // floating picture, positioned on its own with the text wrapping around it (default: inline)
}

/** Raw text element */
export type RTFTextElement = { type: "text"; text: string }

/** Footnote or endnote element - \footnote and \chftn */
export type RTFFootnoteElement = {
  type: "footnote"
  customMark?: string // Custom mark like *, †, ‡, etc.
  endnote?: boolean // \ftnalt
  content: RTFParagraphElement | RTFElement[] // Content of the footnote, starting with the paragraph of its mark (a single paragraph is accepted)
}

/** Picture element with image data and formatting - \pict */
export type RTFPictureElement = {
  type: "picture"
  picture: RTFPictureData
  formatting: Partial<RTFPictureFormatting>
}

/** Page break element - \page */
export type RTFPageBreakElement = { type: "pageBreak" }

/** Line break element - \line */
export type RTFLineBreakElement = { type: "lineBreak" }

/** Tab character element - \tab */
export type RTFTabElement = { type: "tab" }

/** Non-breaking space element - \~ */
export type RTFNonBreakingSpaceElement = { type: "nonBreakingSpace" }

/** Non-breaking hyphen element - \_ */
export type RTFNonBreakingHyphenElement = { type: "nonBreakingHyphen" }

/** Optional hyphen element - \- */
export type RTFOptionalHyphenElement = { type: "optionalHyphen" }

/** Page number element - \chpgn */
export type RTFPageNumberElement = { type: "pageNumber" }
export type RTFTotalPagesElement = { type: "totalPages" }

/** Page count of the section field element - SECTIONPAGES */
export type RTFSectionPagesElement = { type: "sectionPages" }

/** Field code of a general field */
export type RTFField =
  | { kind: "sequence"; name: string; format?: RTFNumberFormat } // SEQ name \* ARABIC - numbering of captions (Figure 1, Table 2...)
  | { kind: "ref"; bookmarkAlias: string } // REF name \h - text of a bookmark, linked to it
  | { kind: "pageRef"; bookmarkAlias: string } // PAGEREF name \h - page number of a bookmark, linked to it
  | { kind: "docVariable"; name: string } // DOCVARIABLE name - value of a document variable
  | { kind: "docProperty"; name: string } // DOCPROPERTY "name" - value of a document property (custom, or title, author...)
  | { kind: "custom"; instruction: string } // any field code, e.g. "AUTHOR \* Upper"

/** General field element - \field / w:fldChar, with its cached result (computed from the document when not given) */
export type RTFFieldElement = { type: "field"; field: RTFField; result?: string }

/** Date/time field element, with an optional Word date-time picture (\@ switch, default "dd.MM.yyyy" and "HH:mm:ss") */
export type RTFDateElement = { type: "date"; value?: Date; format?: string }
export type RTFTimeElement = { type: "time"; value?: Date; format?: string }

/** Character-level flags: \super \sub \scaps \caps \v \noproof \outl \shad \embo \impr */
export type RTFCharacterFlag = "superscript" | "subscript" | "smallCaps" | "allCaps" | "hidden" | "noProof" | "outline" | "shadow" | "emboss" | "imprint"

/** Highlight colors (the colors of Word's highlighter, w:highlight) */
export type RTFHighlightColor =
  | "black"
  | "blue"
  | "cyan"
  | "green"
  | "magenta"
  | "red"
  | "yellow"
  | "white"
  | "darkBlue"
  | "darkCyan"
  | "darkGreen"
  | "darkMagenta"
  | "darkRed"
  | "darkYellow"
  | "darkGray"
  | "lightGray"

/** Inline content elements - Union of all possible text elements */
export type RTFCharacterContentElement =
  | RTFTextElement
  | RTFFootnoteElement
  | RTFPictureElement
  | RTFPageBreakElement
  | RTFLineBreakElement
  | RTFTabElement
  | RTFNonBreakingSpaceElement
  | RTFNonBreakingHyphenElement
  | RTFOptionalHyphenElement
  | RTFPageNumberElement
  | RTFTotalPagesElement
  | RTFSectionPagesElement
  | RTFDateElement
  | RTFTimeElement
  | RTFFieldElement

/** Character-level formatting properties */
export type RTFCharacterFormatting = {
  styleAlias: string // \csN - Reference to character style by alias
  language: number | string // \langN / w:lang - Language as a Windows LCID (1033) or a BCP-47 tag ("en-US")
  eastAsianLanguage: number | string // \langfeN / w:lang w:eastAsia - Language of East Asian text
  complexLanguage: number | string // \alangN / w:lang w:bidi - Language of complex script (right-to-left) text
  rtl: boolean // \rtlch / w:rtl - Right-to-left run (Arabic, Hebrew...), with the complex script font and properties

  // Font styles & decorations
  fontAlias: string // \fN - Reference to font by alias
  eastAsianFontAlias: string // \dbch\afN / w:rFonts w:eastAsia - Font of East Asian text
  complexFontAlias: string // \afN / w:rFonts w:cs - Font of complex script (right-to-left) text
  fontSize: RTFSize // \fsN - Font size in half-points (e.g., 24 = 12pt)
  kerning: RTFSize // \kerningN - Minimum font size for kerning in half-points (0=off)
  characterSpacing: RTFSize // \expndtwN - Character spacing (positive expands, negative compresses)
  horizontalScaling: number // \charscalexN - Character width scaling ratio, 0.2-2.0 (default 1 = 100%)
  colorAlias: string // \cfN - Reference to text color by alias
  highlightColorAlias: string // \chcbpatN - Reference to the background (shading) color by alias, any color
  highlight: RTFHighlightColor // \highlightN - Highlighter color, one of Word's highlight colors
  bold: boolean // \b
  italic: boolean // \i
  underline: boolean | "double" | "dotted" | "dash" | "wave" // \ul, \ulnone, \ulc, \uldb, \uld, \uldash, \ulw
  strikethrough: boolean | "double" // \strike or \striked - single or double strikethrough
  position: RTFSize // \upN \dnN - raise (positive) or lower (negative) the text from the baseline

  // Advanced text properties
  flags: RTFCharacterFlag[]
}

/** Hyperlink definition - supports external URLs, internal bookmarks, email, and file links */
export type RTFHyperlink =
  | {
      // Hyperlink types
      type: "bookmark"
      bookmarkAlias: string // For internal document navigation (\l "bookmark")
    }
  | {
      // Hyperlink types
      type: "external"
      url: string // For http:// or https:// or file:/// links
    }

/** Comment definition - \annotation */
export type RTFComment = {
  alias: string
  timestamp?: Date
  author?: string
  highlight: "firstWord" | "all"
  content: RTFParagraphElement[] // Content of the comment
}

/** Character element with inline content and formatting */
export type RTFCharacterElement = {
  type: "character"
  formatting: Partial<RTFCharacterFormatting>
  bookmarkAlias?: string
  link?: RTFHyperlink
  comment?: RTFComment
  content: RTFCharacterContentElement[]
}

/** Custom tab stop - \txN after its alignment (\tqc \tqr \tqdec) and leader (\tldot \tlmdot \tlhyph \tlul \tlth) */
export type RTFTabStop = {
  position: RTFSize // \txN - position from the left margin
  align?: "left" | "center" | "right" | "decimal" // text alignment at the stop (default: left)
  leader?: "none" | "dot" | "middleDot" | "hyphen" | "underscore" | "heavy" // characters filling the space before the stop (default: none)
}

/**
 * Positioned frame of a paragraph - \absw \absh \posx \posy \phmrg \pvpara... / w:framePr: the paragraph is placed at a position
 * of its own, and the text wraps around it; consecutive paragraphs with the same frame share it
 */
export type RTFFrame = {
  width?: RTFSize // \abswN - width of the frame (default: the width of its content)
  height?: RTFSize // \abshN - height of the frame (default: the height of its content)
  heightRule?: "atLeast" | "exact" // the height is a minimum (default) or exact
  x?: RTFSize | "left" | "center" | "right" | "inside" | "outside" // \posxN \posxl... - from the horizontal anchor, or aligned on it
  y?: RTFSize | "top" | "center" | "bottom" | "inline" // \posyN \posyt... - from the vertical anchor, or aligned on it
  horizontalAnchor?: "margin" | "page" | "column" // \phmrg \phpg \phcol - reference of x (default: column)
  verticalAnchor?: "margin" | "page" | "paragraph" // \pvmrg \pvpg \pvpara - reference of y (default: paragraph)
  wrap?: "around" | "none" | "notBeside" | "through" | "tight" | "auto" // how text wraps around the frame (default: auto)
  distance?: RTFSize | { horizontal?: RTFSize; vertical?: RTFSize } // \dfrmtxtxN \dfrmtxtyN - distance between the frame and the text
}

/** Paragraph flags: \keep \keepn \pagebb \noline \nosupersub \contextualspace \hyphpar \nowidctlpar */
export type RTFParagraphFlag =
  "keepLines" | "keepNext" | "pageBreakBefore" | "suppressLineNumbers" | "contextualSpacing" | "suppressHyphenation" | "noWidowControl"

/** Paragraph-level formatting properties */
export type RTFParagraphFormatting = {
  styleAlias: string // \sN - Reference to paragraph style by alias
  align: "left" | "center" | "right" | "justify" | "distribute" // \ql, \qc, \qr, \qj, \qd - left and right are the start and end of the line
  rtl: boolean // \rtlpar / w:bidi - Right-to-left paragraph (it starts on the right)

  // Spacing & indentation
  lineSpacing: RTFSize // \slN - line height, or with the "auto" rule a plain number in 240ths of a single line (360 = 1.5 lines)
  /**
   * Meaning of lineSpacing (the same in RTF and DOCX):
   * - "atLeast" (default): lines are at least lineSpacing high (\slN\slmult0, w:lineRule="atLeast")
   * - "exact": lines are exactly lineSpacing high (\sl-N\slmult0, w:lineRule="exact")
   * - "auto": multiple of single line spacing, lineSpacing in 240ths of a line (\slN\slmult1, w:lineRule="auto")
   */
  lineSpacingRule: "atLeast" | "exact" | "auto"
  firstLineIndent: RTFSize // \fiN
  leftIndent: RTFSize // \liN
  rightIndent: RTFSize // \riN
  spaceBefore: RTFSize // \sbN
  spaceAfter: RTFSize // \saN
  tabs: RTFTabStop[] // custom tab stops, ordered by position

  // Style & effects
  borders: Partial<RTFBorders> // table borders
  backgroundColorAlias: string // \cbpatN - Paragraph background color

  // Advanced paragraph properties
  flags: RTFParagraphFlag[]
  frame: RTFFrame // positioned frame of the paragraph
  outlineLevel: number // \outlinelevelN - Outline level 0-8 (heading 1-9): navigation pane, table of contents, PDF bookmarks

  // List formatting (internal use only - set automatically when list item)
  listAlias: string // \lsN - Reference to list override by alias
  listItem: boolean // if true, this paragraph is a list item
  listLevel: number // \ilvl - List level (0-8)
  listText: string // \pntext - Actual list number/bullet text for this item

  // Footnote formatting
  footnoteMark: string | true
}

/** Paragraph element with inline text content and formatting */
export type RTFParagraphElement = { type: "paragraph"; formatting: Partial<RTFParagraphFormatting>; content: RTFCharacterElement[] } // \pard with formatting

// ============================================================================
// Tables
// ============================================================================

/** Complete table properties - use Partial<RTFTable> when optional */
export type RTFTableFormatting = {
  // Table type and alignment
  align: "left" | "center" | "right" // \trqc, \trql, \trqr - Table alignment
  nestedLevel: number // \itapN - Nesting level (0=document, 1=table, 2=nested, etc.)
  caption: string // {\*\tblcaption} / w:tblCaption - title of the table for accessibility (not displayed)
  description: string // {\*\tbldescription} / w:tblDescription - description of the table for accessibility (not displayed)

  // Table dimensions and sizing
  width: RTFSize // fixed table width (default: the content width between the left and right indents)
  layout: "fixed" | "auto" // \trautofit1 / w:tblLayout - fixed column widths (default), or widths fitted to the content by readers
  leftIndent: RTFSize // \trleftN - position of the left edge of the table
  rightIndent: RTFSize // space between a table without a width and the right margin (no control word: it narrows the table)

  // Table style
  borders: Partial<RTFTableBorders> // row borders
  backgroundColorAlias: string // \clcbpatN - background color
  cellSpacing: RTFSize // \trspdbN - space between cells
  cellPadding: Partial<RTFRect> // default cell padding
}

/** Table column properties */
export type RTFTableColumn = {
  width: RTFSize // \cellxN - Cell width
  weight: number // for auto table layout - relative weight of this cell vs others
}

/** Table row flags: \trhdr \trkeep \trlastrow */
export type RTFTableRowFlag = "repeatHeader" | "keepTogether" | "lastRow"

/** Table row properties */
export type RTFTableRowFormatting = {
  // Row dimensions and sizing
  height: RTFSize // \trrhN - row height (negative for exact height)

  // Row style
  borders: Partial<RTFTableBorders> // row borders
  backgroundColorAlias: string // \clcbpatN - background color

  // Advanced row properties
  flags: RTFTableRowFlag[]
}

/** Table row properties */
export type RTFTableRow = {
  formatting: Partial<RTFTableRowFormatting>
  cells: RTFTableCell[]
}

/** Table-level formatting properties */
export type RTFTableCellFormatting = {
  // Cell spans
  hspan: "none" | "first" | "next" // \clmgf, \clmrg - Cell merge (1=first in merge, 2+=merged)
  vspan: "none" | "first" | "next" // \clvmgf, \clvmrg - Vertical cell merge (1=first in merge, 2+=merged)

  // Content alignment
  valign: "top" | "center" | "bottom" // \clvertalt, \clvertalc, \clvertalb
  textDirection: "lrtb" | "tbrl" | "btlr" // \cltxlrtb, \cltxtbrl, \cltxbtlr - horizontal, vertical top to bottom, vertical bottom to top

  // Preferred width of the cell, honored by tables with the auto layout (fixed tables use the column widths)
  width: RTFSize // \clwWidthN / w:tcW

  // Style & effects
  borders: Partial<RTFBorders> // \clbrdrt, \clbrdrl, \clbrdrb, \clbrdrr - Cell borders
  padding: Partial<RTFRect> // \clpadlN, \clpadtN, \clpadrN, \clpadbN - Cell padding
  backgroundColorAlias: string // \clcbpatN - background color
}

/** Table row properties */
export type RTFTableCell = {
  formatting: Partial<RTFTableCellFormatting>
  content: RTFElement[]
}

/** Table element with rows and columns */
export type RTFTableElement = { type: "table"; formatting: Partial<RTFTableFormatting>; columns: Partial<RTFTableColumn>[]; rows: RTFTableRow[] } // \trowd with table definition

// ============================================================================
// Sections
// ============================================================================

/** Line numbering of a section - \linemodN \linexN \linestartsN with \lineppage \linerestart \linecont */
export type RTFLineNumbering = {
  countBy: number // number every countBy lines (1 numbers every line)
  start?: number // first line number (default: 1)
  distance?: RTFSize // distance between the numbers and the text
  restart?: "page" | "section" | "continuous" // restart the numbers at each page, at each section, or never
}

/** Width of a column of a section, and the space after it - \colwN \colsrN */
export type RTFColumnWidth = {
  width: RTFSize
  spacing?: RTFSize // space to the next column (default: columnSpacing)
}

/** Section-level settings */
export type RTFSectionFormatting = {
  styleAlias: string // \dsN - section style number
  sectionBreak: "none" | "column" | "nextPage" | "evenPage" | "oddPage" // \sbknone, \sbkpage, \sbkeven, \sbkodd - section break type
  pageWidth: RTFSize // \pgwsxnN
  pageHeight: RTFSize // \pghsxnN
  margin: Partial<RTFRect> // \marglsxN \margrsxn \margtsxn \margbsxn - section margins
  gutter: RTFSize // \guttersxn - gutter size
  landscape: boolean // \lndscpsxn - landscape orientation
  valign: "top" | "center" | "bottom" | "justified" // \vertalt, \vertalc, \vertalb, \vertalj

  // Header/footer distances
  titlePage: boolean // \titlepg - first page has special format
  marginMirror: boolean // \margmirsxn - mirror margins for facing pages
  headerDistance: RTFSize // \headeryN - header distance from top (default: 720)
  footerDistance: RTFSize // \footeryN - footer distance from bottom (default: 720)

  // Column layout
  columnCount: number // \colsN - number of columns (default: 1)
  columnSpacing: RTFSize // \colsxN - space between columns (default: 720 twips)
  lineBetweenColumns: boolean // \linebetcol - draw line between columns
  columnWidths: RTFColumnWidth[] // \colnoN \colwN \colsrN - width of each column, for columns of different widths

  // Line numbering and page borders
  lineNumbering: RTFLineNumbering
  pageBorders: Partial<RTFBorders> // \pgbrdrt \pgbrdrl \pgbrdrb \pgbrdrr - borders around the pages of the section
  pageBorderOffsetFrom: "text" | "page" // border spacing measured from the text or from the page edge (default: page)

  // Page numbering
  pageNumberStart: number // \pgnstartsN - starting page number (default: 1)
  pageNumberRestart: boolean // \pgnrestart - restart numbering each section (vs \pgncont)
  pageNumberFormat: "decimal" | "upperRoman" | "lowerRoman" | "upperLetter" | "lowerLetter" // \pgndec, \pgnucrm, \pgnlcrm, \pgnucltr, \pgnlcltr
  endnotesHere: boolean // \endnhere - include endnotes in this section
  suppressEndnotes: boolean // \noendnotes - suppress endnotes in this section
}

/** Column break element */
export type RTFColumnBreakElement = { type: "columnBreak" } // \column

/**
 * Table of contents - TOC field listing the headings of the document (paragraphs with an outline level), with entries in the
 * built-in "toc 1" to "toc 9" styles; readers update the page numbers when they update the field
 */
export type RTFTableOfContentsElement = {
  type: "tableOfContents"
  levels: [number, number] // heading levels 1-9 listed (outline levels 0-8), e.g. [1, 3] - TOC \o "1-3"
  hyperlinks: boolean // entries link to their heading - \h
  updateOnOpen?: boolean // ask Word to update the fields when the document opens (DOCX w:updateFields, default: true)
  placeholder?: string // text of the table when the document has no headings to list
}

/** Container element for grouping other elements */
export type RTFContainerElement = { type: "container"; content: RTFElement[] }

/** Content element types - Union of all possible content */
export type RTFElement = RTFParagraphElement | RTFContainerElement | RTFTableElement | RTFTableOfContentsElement

/** Complete section definition */
export type RTFSection = {
  // Section-level formatting
  formatting: Partial<RTFSectionFormatting>

  // Main content
  content: (RTFElement | RTFColumnBreakElement)[]

  // Headers
  header?: RTFElement[] // Default header
  evenHeader?: RTFElement[] // Even page header (optional)
  firstHeader?: RTFElement[] // First page header (optional)

  // Footers
  footer?: RTFElement[] // Default footer
  evenFooter?: RTFElement[] // Even page footer (optional)
  firstFooter?: RTFElement[] // First page header (optional)
}
