import { RichTextDocumentModel, FOOTNOTE_BACKGROUND_COLOR_ALIAS, FOOTNOTE_COLOR_ALIAS, footnoteContent } from "../document"
import { fieldInstruction, fieldResult, isDanglingField } from "../fields"
import { RTFCharacterElement, RTFCharacterFlag, RTFCharacterFormatting, RTFFootnoteElement, RTFPictureElement, RTFPictureFloat, RTFPictureType } from "../types"
import {
  bookmarkName,
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  escapeFieldArgument,
  floatDistance,
  formatFieldDateTime,
  languageLcid,
  pictureLayout,
  toHalfPoint,
  toTwip,
} from "../utils"

import { escapeRTFText, generateDTTMTimestamp, generateElements, SectionGeometry } from "./base"
import { highlightColorIndex } from "./colors"

/** Generate character formatting control words */
export function generateCharacterFormatting(model: RichTextDocumentModel, formatting: Partial<RTFCharacterFormatting> = {}): string {
  const parts: string[] = []

  // Associated properties of complex script text (with \rtlch, for right-to-left runs) and of East Asian text (\dbch), like
  // LibreOffice writes them: \loch then switches back to the font of the other text
  const complexLanguage = formatting.complexLanguage !== undefined ? languageLcid(formatting.complexLanguage) : undefined
  const eastAsianLanguage = formatting.eastAsianLanguage !== undefined ? languageLcid(formatting.eastAsianLanguage) : undefined

  if (formatting.complexFontAlias !== undefined || complexLanguage !== undefined || formatting.rtl) {
    parts.push("\\rtlch")
    if (formatting.complexFontAlias !== undefined) parts.push(`\\af${model.fontRegistry.index(formatting.complexFontAlias)}`)
    if (complexLanguage !== undefined) parts.push(`\\alang${complexLanguage}`)
    if (formatting.rtl) {
      // complex script text has bold, italic and size properties of its own
      if (formatting.bold) parts.push("\\ab")
      if (formatting.italic) parts.push("\\ai")
      if (formatting.fontSize !== undefined) parts.push(`\\afs${toHalfPoint(formatting.fontSize)}`)
    } else {
      parts.push("\\ltrch")
    }
  }
  if (formatting.eastAsianFontAlias !== undefined || eastAsianLanguage !== undefined) {
    if (formatting.eastAsianFontAlias !== undefined) parts.push(`\\dbch\\af${model.fontRegistry.index(formatting.eastAsianFontAlias)}`)
    if (eastAsianLanguage !== undefined) parts.push(`\\langfe${eastAsianLanguage}`)
    if (formatting.eastAsianFontAlias !== undefined) parts.push("\\loch")
  }

  // Character style
  const language = formatting.language !== undefined ? languageLcid(formatting.language) : undefined

  if (formatting.fontAlias !== undefined) parts.push(`\\f${model.fontRegistry.index(formatting.fontAlias)}`)
  if (formatting.fontSize !== undefined) parts.push(`\\fs${toHalfPoint(formatting.fontSize)}`)
  if (language !== undefined) parts.push(`\\lang${language}`)
  if (formatting.kerning !== undefined) parts.push(`\\kerning${toHalfPoint(formatting.kerning)}`)
  if (formatting.characterSpacing !== undefined) parts.push(`\\expndtw${toTwip(formatting.characterSpacing)}`)
  if (formatting.horizontalScaling !== undefined) parts.push(`\\charscalex${Math.round(formatting.horizontalScaling * 100)}`)
  if (formatting.colorAlias !== undefined) parts.push(`\\cf${model.colorRegistry.index(formatting.colorAlias)}`)
  // shading (any color) and highlighting (a highlighter color, from the colors appended to the color table)
  if (formatting.highlightColorAlias !== undefined) parts.push(`\\chshdng0\\chcbpat${model.colorRegistry.index(formatting.highlightColorAlias)}`)
  if (formatting.highlight !== undefined) parts.push(`\\highlight${highlightColorIndex(model, formatting.highlight)}`)
  if (formatting.position !== undefined && toHalfPoint(formatting.position) !== 0) {
    const position = toHalfPoint(formatting.position)

    parts.push(position > 0 ? `\\up${position}` : `\\dn${-position}`)
  }
  if (formatting.bold) parts.push("\\b")
  if (formatting.italic) parts.push("\\i")
  if (formatting.underline !== undefined) {
    if (formatting.underline === true) {
      parts.push("\\ul")
    } else if (formatting.underline === "double") {
      parts.push("\\uldb")
    } else if (formatting.underline === "dotted") {
      parts.push("\\uld")
    } else if (formatting.underline === "dash") {
      parts.push("\\uldash")
    } else if (formatting.underline === "wave") {
      parts.push("\\ulwave")
    }
  }
  if (formatting.strikethrough !== undefined) {
    if (formatting.strikethrough === true) {
      parts.push("\\strike")
    } else if (formatting.strikethrough === "double") {
      parts.push("\\striked")
    }
  }

  // Character flags
  const flagsMap: Record<RTFCharacterFlag, string> = {
    superscript: "\\super",
    subscript: "\\sub",
    smallCaps: "\\scaps",
    allCaps: "\\caps",
    hidden: "\\v",
    noProof: "\\noproof",
    outline: "\\outl",
    shadow: "\\shad",
    emboss: "\\embo", // LibreOffice writes it too, but does not read it back
    imprint: "\\impr",
  }
  const flags = formatting.flags || []

  flags.forEach((flag) => parts.push(flagsMap[flag] || ""))
  return parts.join("")
}

/** Generate a character element */
export function generateCharacter(model: RichTextDocumentModel, geometry: SectionGeometry, element: RTFCharacterElement): string {
  const parts: string[] = []
  let style = element.formatting.styleAlias !== undefined ? model.styleRegistry.get(element.formatting.styleAlias) : undefined
  let formatting = { ...(style?.item?.characterFormatting || {}), ...element.formatting, styleAlias: undefined }
  let needSpace: boolean = false

  while (style?.item?.baseStyleAlias !== undefined && style.item.baseStyleAlias !== style.name) {
    style = model.styleRegistry.get(style.item.baseStyleAlias)
    formatting = { ...(style.item.characterFormatting || {}), ...formatting, styleAlias: undefined }
  }
  if (element.formatting.styleAlias !== undefined) {
    parts.push(`\\cs${model.styleRegistry.index(element.formatting.styleAlias)}`)
    needSpace = true
  }

  // Content preamble
  const formattingData = generateCharacterFormatting(model, formatting)

  if (formattingData.length > 0) {
    parts.push(formattingData)
    needSpace = true
  }

  // Any formatting control word written above must be scoped to this run with a group
  const grouped = parts.length > 0

  // Bookmark start
  if (element.bookmarkAlias !== undefined) {
    parts.push(`{\\*\\bkmkstart ${escapeRTFText(bookmarkName(model.bookmarkRegistry, element.bookmarkAlias))}}`)
    needSpace = false
  }

  // Comment start
  const commentIndex = element.comment !== undefined ? model.commentRegistry.index(element.comment.alias) : -1
  // a run without text has no first word: its comment covers the whole run
  const highlightFirstWord = element.comment?.highlight === "firstWord" && element.content.some((item) => item.type === "text")
  let commentEnded = false

  if (element.comment !== undefined && !highlightFirstWord) {
    parts.push(`{\\*\\atrfstart ${commentIndex}}`)
    needSpace = false
  }

  // Links (a link to an unknown bookmark is written as plain text)
  const link = element.link?.type === "bookmark" && !model.bookmarkRegistry.has(element.link.bookmarkAlias) ? undefined : element.link

  if (link?.type !== undefined) {
    switch (link.type) {
      case "bookmark":
        // the \l switch is field code text, so its backslash is escaped in RTF
        parts.push(`{\\field{\\*\\fldinst HYPERLINK \\\\l "${escapeRTFText(bookmarkName(model.bookmarkRegistry, link.bookmarkAlias))}"}{\\fldrslt{`)
        break
      case "external":
        parts.push(`{\\field{\\*\\fldinst HYPERLINK "${escapeRTFText(escapeFieldArgument(link.url))}"}{\\fldrslt{`)
        break
      default:
        throw new Error(`Unknown hyperlink type: ${(link as any).type}`)
    }
    needSpace = false
  }

  // Content
  for (const item of element.content) {
    let chunk: string

    switch (item.type) {
      case "text":
        if (needSpace) {
          parts.push(" ")
        }
        if (highlightFirstWord && !commentEnded) {
          const match = item.text.match(/^([ \t\r\n.,:;!?|-]*)([^ \t\r\n.,:;!?|-][^ \t\r\n,:;!?|]*)(\s.*)$/)
          const prefix = match ? match[1] : ""
          const first = match ? match[2] : item.text
          const remaining = match ? match[3] : ""

          chunk = escapeRTFContent(prefix)
          chunk += `{\\*\\atrfstart ${commentIndex}}`
          chunk += escapeRTFContent(first)
          chunk += `{\\*\\atrfend ${commentIndex}}`
          if (remaining.length > 0) {
            chunk += escapeRTFContent(remaining)
          }
          commentEnded = true
        } else {
          chunk = escapeRTFContent(item.text)
        }
        needSpace = false
        break
      case "footnote":
        chunk = generateFootnoteContent(model, geometry, item)
        needSpace = false
        break
      case "picture":
        chunk = generatePicture(model, geometry, item)
        needSpace = false
        break
      case "pageBreak":
        chunk = "\\page"
        needSpace = true
        break
      case "lineBreak":
        chunk = "\\line"
        needSpace = true
        break
      case "tab":
        chunk = "\\tab"
        needSpace = true
        break
      // control symbols take no delimiter
      case "nonBreakingSpace":
        chunk = "\\~"
        needSpace = false
        break
      case "nonBreakingHyphen":
        chunk = "\\_"
        needSpace = false
        break
      case "optionalHyphen":
        chunk = "\\-"
        needSpace = false
        break
      case "pageNumber":
        chunk = "{\\field{\\*\\fldinst PAGE}{\\fldrslt 1}}"
        needSpace = false
        break
      case "totalPages":
        chunk = "{\\field{\\*\\fldinst NUMPAGES}{\\fldrslt 1}}"
        needSpace = false
        break
      case "sectionPages":
        chunk = generateField("SECTIONPAGES", "1")
        needSpace = false
        break
      case "date":
      case "time": {
        // same instruction and cached result as the docx field
        const format = item.format ?? (item.type === "date" ? DEFAULT_DATE_FORMAT : DEFAULT_TIME_FORMAT)

        chunk = generateField(`${item.type.toUpperCase()} \\@ "${escapeFieldArgument(format)}"`, formatFieldDateTime(item.value || new Date(), format))
        needSpace = false
        break
      }
      case "field":
        // a reference to an unknown bookmark is written as its result only
        chunk = isDanglingField(model, item.field)
          ? escapeRTFContent(fieldResult(model, item))
          : generateField(fieldInstruction(model, item.field), fieldResult(model, item))
        needSpace = false
        break
      default:
        throw new Error(`Unknown character content type: ${(item as any).type}`)
    }
    parts.push(chunk)
  }

  // Close link group
  if (link?.type !== undefined) {
    parts.push("}}}")
    needSpace = false
  }

  // Bookmark end
  if (element.bookmarkAlias !== undefined) {
    parts.push(`{\\*\\bkmkend ${escapeRTFText(bookmarkName(model.bookmarkRegistry, element.bookmarkAlias))}}`)
    needSpace = false
  }

  // Comment end
  if (element.comment !== undefined) {
    const timestamp = element.comment.timestamp || model.creationDate
    const author = element.comment.author || model.author
    const initials = author.match(/\b\w/g)?.join("")?.toUpperCase() || "NA"

    if (!commentEnded) {
      parts.push(`{\\*\\atrfend ${commentIndex}}`)
    }
    parts.push(`{\\*\\atnid ${escapeRTFText(initials)}}{\\*\\atnauthor ${escapeRTFText(author)}}`)
    parts.push(`\\chatn{\\*\\annotation{\\*\\atndate ${generateDTTMTimestamp(timestamp)}}{\\*\\atnref ${commentIndex}}`)
    // the annotation group ends the last paragraph of the comment
    parts.push(generateElements(model, { ...geometry, tableDepth: undefined }, element.comment.content, "", true))
    parts.push("}")
    needSpace = false
  }

  // Content postamble
  if (grouped) {
    parts.unshift("{")
    parts.push("}")
    needSpace = false
  }
  if (needSpace) {
    parts.push(" ")
  }
  return parts.join("")
}

/** Shape ids of the floating pictures of each document, counted from 1 by renderers */
const shapeCounters = new WeakMap<RichTextDocumentModel, { count: number }>()

/** Restart the shape ids of the floating pictures of a document (for each rendering) */
export function resetShapeIds(model: RichTextDocumentModel): void {
  shapeCounters.set(model, { count: 0 })
}

/**
 * Generate a floating picture: a picture shape ({\shp}) with its position from its references (aligned or at an offset), its
 * distance to the text and how the text wraps around it; readers without shapes show the inline picture of \shprslt
 */
function generateFloatingPicture(model: RichTextDocumentModel, geometry: SectionGeometry, element: RTFPictureElement, float: RTFPictureFloat): string {
  const counter = shapeCounters.get(model) ?? { count: 0 }
  const id = ++counter.count
  const { float: _, altText, title, ...pictureFormatting } = element.formatting
  const picture = generatePicture(model, geometry, { ...element, formatting: pictureFormatting })
  const fallback = generatePicture(model, geometry, { ...element, formatting: { ...pictureFormatting, altText, title } })
  const layout = pictureLayout(element.picture, element.formatting)
  const distance = floatDistance(float)
  const emu = (twips: number) => Math.round(twips * 635)
  const property = (name: string, value: string | number) => `{\\sp{\\sn ${name}}{\\sv ${value}}}`
  const width = Math.round(layout.width)
  const wrap = float.wrap ?? "square"
  const horizontal = float.horizontalRelativeTo ?? "column"
  // an aligned picture is also placed at its aligned position, for readers that ignore the alignment (posh) like LibreOffice
  const reference = horizontal === "page" ? geometry.pageWidth : geometry.contentWidth
  const alignedLeft = { left: 0, center: Math.round((reference - width) / 2), right: reference - width }
  const left = float.align !== undefined ? alignedLeft[float.align] : toTwip(float.x ?? 0)
  const top = toTwip(float.y ?? 0)
  const vertical = float.verticalRelativeTo ?? "paragraph"
  const bxMap = { margin: "\\shpbxmargin", page: "\\shpbxpage", column: "\\shpbxcolumn" }
  const byMap = { margin: "\\shpbymargin", page: "\\shpbypage", paragraph: "\\shpbypara" }
  // \shpwrN: 1 top and bottom, 2 around (square), 3 none (in front of or behind the text)
  const wrapMap = { square: 2, topAndBottom: 1, none: 3, behind: 3 }
  const poshMap = { left: 1, center: 2, right: 3 }
  const posrelhMap = { margin: 0, page: 1, column: 2 }
  const posrelvMap = { margin: 0, page: 1, paragraph: 2 }

  shapeCounters.set(model, counter)
  return [
    "{\\shp{\\*\\shpinst",
    `\\shpleft${left}\\shptop${top}\\shpright${left + width}\\shpbottom${top + Math.round(layout.height)}`,
    `\\shpfhdr0${bxMap[horizontal]}\\shpbxignore${byMap[vertical]}\\shpbyignore`,
    // \shpwrk0 (both sides) only applies to the square wrapping, readers take it for that wrapping otherwise
    `\\shpwr${wrapMap[wrap]}${wrap === "square" ? "\\shpwrk0" : ""}\\shpfblwtxt${wrap === "behind" ? 1 : 0}\\shpz${id}\\shplid${1024 + id}`,
    property("shapeType", 75),
    property("fFlipH", 0),
    property("fFlipV", 0),
    `{\\sp{\\sn pib}{\\sv ${picture}}}`,
    property("posh", float.align !== undefined ? poshMap[float.align] : 0),
    property("posrelh", posrelhMap[horizontal]),
    property("posv", 0),
    property("posrelv", posrelvMap[vertical]),
    property("dxWrapDistLeft", emu(distance.left)),
    property("dyWrapDistTop", emu(distance.top)),
    property("dxWrapDistRight", emu(distance.right)),
    property("dyWrapDistBottom", emu(distance.bottom)),
    wrap === "behind" ? property("fBehindDocument", 1) : "",
    altText !== undefined ? property("wzDescription", escapeRTFText(altText)) : "",
    title !== undefined ? property("wzName", escapeRTFText(title)) : "",
    property("fLayoutInCell", 1),
    "}",
    `{\\shprslt ${fallback}}`,
    "}",
  ].join("")
}

/** Field group with its field code (escaped, so the backslashes of its switches are field code text) and its cached result */
export function generateField(instruction: string, result: string): string {
  return `{\\field{\\*\\fldinst ${escapeRTFText(instruction)}}{\\fldrslt ${escapeRTFContent(result)}}}`
}

/** Escape the text of a run: like escapeRTFText, and line breaks become \line (readers ignore raw newlines) */
export function escapeRTFContent(text: string): string {
  return escapeRTFText(text).replace(/\r\n|\r|\n/g, "\\line ")
}

/** Generate footnote content */
export function generateFootnoteContent(model: RichTextDocumentModel, geometry: SectionGeometry, item: RTFFootnoteElement): string {
  const parts: string[] = []

  // Footnote preamble
  parts.push(`{\\super\\cf${model.colorRegistry.index(FOOTNOTE_COLOR_ALIAS)}\\cb${model.colorRegistry.index(FOOTNOTE_BACKGROUND_COLOR_ALIAS)} `)
  if ((item.customMark || "").length > 0) {
    parts.push(escapeRTFText(item.customMark || ""))
  } else {
    parts.push("\\chftn")
  }
  parts.push("{")
  parts.push("\\footnote")
  if (item.endnote) parts.push("\\ftnalt")

  // Add the reference mark
  if ((item.customMark || "").length > 0) {
    parts.push(" ")
    parts.push(escapeRTFText(item.customMark || ""))
  } else {
    parts.push("\\chftn")
  }
  parts.push("\\tab")

  // Add the footnote content (the footnote group ends its paragraph)
  const data = generateElements(model, { ...geometry, tableDepth: undefined }, footnoteContent(item), "", true)

  parts.push(" ")
  parts.push(data)

  // Footnote postamble
  parts.push("}}")
  return parts.join("")
}

/** Generate a picture element */
export function generatePicture(model: RichTextDocumentModel, geometry: SectionGeometry, element: RTFPictureElement): string {
  const picture = element.picture
  const formatting = element.formatting
  const parts: string[] = []

  if (formatting.float !== undefined) {
    return generateFloatingPicture(model, geometry, element, formatting.float)
  }

  // gif and svg pictures have no rtf picture type: their png or jpeg fallback is written, displayed (and cropped) the same
  if (picture.format === "gif" || picture.format === "svg") {
    const fallback = picture.fallback

    if (fallback === undefined) {
      return ""
    }

    const layout = pictureLayout(picture, formatting)

    return generatePicture(model, geometry, {
      type: "picture",
      picture: fallback,
      formatting: {
        ...formatting,
        displayWidth: Math.round(layout.width),
        displayHeight: Math.round(layout.height),
        cropTop: Math.round(layout.crop.top * fallback.height),
        cropBottom: Math.round(layout.crop.bottom * fallback.height),
        cropLeft: Math.round(layout.crop.left * fallback.width),
        cropRight: Math.round(layout.crop.right * fallback.width),
      },
    })
  }

  // Start picture group, with the alternative text and title as shape properties (as Word and LibreOffice write them: the
  // title is wzName; LibreOffice does not read them back from inline pictures)
  parts.push("{\\pict")
  if (formatting.altText !== undefined || formatting.title !== undefined) {
    parts.push("{\\*\\picprop")
    if (formatting.altText !== undefined) parts.push(`{\\sp{\\sn wzDescription}{\\sv ${escapeRTFText(formatting.altText)}}}`)
    if (formatting.title !== undefined) parts.push(`{\\sp{\\sn wzName}{\\sv ${escapeRTFText(formatting.title)}}}`)
    parts.push("}")
  }

  // Picture preamble
  const formatMap: Record<RTFPictureType, string> = {
    png: "\\pngblip",
    jpeg: "\\jpegblip",
    emf: "\\emfblip",
    wmf: "\\wmetafile8",
    gif: "\\pngblip",
    svg: "\\pngblip",
  }
  const metafile = picture.format === "emf" || picture.format === "wmf"

  parts.push(formatMap[picture.format] || "\\pngblip")

  // Original dimensions (in pixels, or in hundredths of millimeters for metafiles)
  parts.push(`\\picw${metafile ? Math.round((picture.width * 2540) / 96) : picture.width}`)
  parts.push(`\\pich${metafile ? Math.round((picture.height * 2540) / 96) : picture.height}`)

  // Displayed size, the same as in docx
  const layout = pictureLayout(picture, formatting)
  const cropped = layout.crop.top > 0 || layout.crop.right > 0 || layout.crop.bottom > 0 || layout.crop.left > 0

  if (cropped) {
    // like Word: the goal is the uncropped picture size, the crop (in twips of that size) is taken off it, and the scale
    // (in percent) sizes what remains to the displayed size
    const goalWidth = picture.width * 15
    const goalHeight = picture.height * 15
    const crop = {
      top: Math.round(layout.crop.top * goalHeight),
      right: Math.round(layout.crop.right * goalWidth),
      bottom: Math.round(layout.crop.bottom * goalHeight),
      left: Math.round(layout.crop.left * goalWidth),
    }
    const scale = (displayed: number, visible: number) => (visible > 0 ? Math.round((displayed * 100) / visible) : 100)

    parts.push(`\\picscalex${scale(layout.width, goalWidth - crop.left - crop.right)}`)
    parts.push(`\\picscaley${scale(layout.height, goalHeight - crop.top - crop.bottom)}`)
    parts.push(`\\picwgoal${goalWidth}`)
    parts.push(`\\pichgoal${goalHeight}`)
    parts.push(`\\piccropt${crop.top}\\piccropb${crop.bottom}\\piccropl${crop.left}\\piccropr${crop.right}`)
  } else if (formatting.displayWidth !== undefined || formatting.displayHeight !== undefined) {
    // display size (both sides, keeping the aspect ratio when only one is given)
    parts.push(`\\picwgoal${Math.round(layout.width)}`)
    parts.push(`\\pichgoal${Math.round(layout.height)}`)
  }

  // Add space before hex data
  parts.push(" ")

  // Convert binary data to hex string
  parts.push(
    Array.from(picture.data)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")
  )

  // Picture postamble
  parts.push("}")
  return parts.join("")
}
