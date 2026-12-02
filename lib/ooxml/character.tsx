import { RTFCharacterElement, RTFCharacterFormatting, RTFPictureData, RTFPictureFormatting } from "../types"
import {
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  escapeFieldArgument,
  formatFieldDateTime,
  lcidToLanguageTag,
  RTFRegistry,
  toHalfPoint,
  toTwip,
} from "../utils"

import {
  convertColorToHex,
  DRAWINGML_MAIN_NS,
  DRAWINGML_PICTURE_NS,
  OOXMLDocumentModel,
  RELATIONSHIP_TYPE_IMAGE,
  SectionGeometry,
  DRAWINGML_WORDPROCESSING_NS,
  OOXMLRelationship,
  styleId,
} from "./base"

function spacePreserve(text: string): string | undefined {
  return text.match(/^\s/) || text.match(/\s$/) ? "preserve" : undefined
}

/**
 * Runs of a complex field (begin, instruction, separate, cached result, end): unlike w:fldSimple, every run carries
 * the run properties, so the field result keeps the formatting of its chunk
 */
function fieldRuns(instruction: string, result: string, formattingChildren: JSX.IntrinsicElements[]): JSX.IntrinsicElements[] {
  const properties = formattingChildren.length > 0 && <w:rPr>{formattingChildren}</w:rPr>

  return [
    <w:r>
      {properties}
      <w:fldChar w:fldCharType="begin" />
    </w:r>,
    <w:r>
      {properties}
      <w:instrText xml:space="preserve">{` ${instruction} `}</w:instrText>
    </w:r>,
    <w:r>
      {properties}
      <w:fldChar w:fldCharType="separate" />
    </w:r>,
    <w:r>
      {properties}
      <w:t xml:space={spacePreserve(result)}>{result}</w:t>
    </w:r>,
    <w:r>
      {properties}
      <w:fldChar w:fldCharType="end" />
    </w:r>,
  ]
}

/** EMUs per twip and per pixel (at 96 dpi) */
const EMU_PER_TWIP = 635
const EMU_PER_PIXEL = 9525

/**
 * Displayed size of a picture in EMUs: the display size when given, keeping the aspect ratio when only one side is given,
 * otherwise the picture size in pixels at 96 dpi
 */
function pictureExtent(picture: RTFPictureData, formatting: Partial<RTFPictureFormatting>): { cx: number; cy: number } {
  const width = formatting.displayWidth !== undefined ? toTwip(formatting.displayWidth) * EMU_PER_TWIP : undefined
  const height = formatting.displayHeight !== undefined ? toTwip(formatting.displayHeight) * EMU_PER_TWIP : undefined
  const ratio = picture.width > 0 && picture.height > 0 ? picture.height / picture.width : 1

  if (width !== undefined && height !== undefined) {
    return { cx: width, cy: height }
  } else if (width !== undefined) {
    return { cx: width, cy: Math.round(width * ratio) }
  } else if (height !== undefined) {
    return { cx: Math.round(height / ratio), cy: height }
  }
  return { cx: picture.width * EMU_PER_PIXEL, cy: picture.height * EMU_PER_PIXEL }
}

/** Picture crop (in pixels) as a percentage of the picture size */
function cropPercentage(crop: number | undefined, size: number): string {
  return `${crop !== undefined && size > 0 ? (crop * 100) / size : 0}%`
}

function wrapHyperlink(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  element: RTFCharacterElement,
  children: JSX.IntrinsicElements[]
): JSX.IntrinsicElements[] {
  switch (element.link?.type) {
    case "bookmark":
      return [<w:hyperlink w:anchor={model.bookmarkRegistry.get(element.link.bookmarkAlias).item}>{children}</w:hyperlink>]
    case "external":
      return [
        <w:hyperlink
          r:id={relationshipRegistry.register({
            type: "http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink",
            target: element.link.url,
            targetMode: "External",
            standalone: true,
          })}
        >
          {children}
        </w:hyperlink>,
      ]
  }
  return children
}

export function generateCharacterStyles(
  model: OOXMLDocumentModel,
  baseFormatting: Partial<RTFCharacterFormatting>,
  element?: RTFCharacterElement
): JSX.IntrinsicElements[] {
  const formattingChildren: JSX.IntrinsicElements[] = []
  let style = element?.formatting.styleAlias !== undefined ? model.styleRegistry.get(element.formatting.styleAlias) : undefined
  let formatting = { ...baseFormatting, ...(style?.item?.characterFormatting || {}), ...(element?.formatting || {}), styleAlias: undefined }

  while (style?.item?.baseStyleAlias !== undefined && style.item.baseStyleAlias !== style.name) {
    style = model.styleRegistry.get(style.item.baseStyleAlias)
    formatting = { ...(style.item.characterFormatting || {}), ...formatting, styleAlias: undefined }
  }

  const styleName = element?.formatting?.styleAlias

  if (styleName !== undefined) {
    formattingChildren.push(<w:rStyle w:val={styleId(model, styleName)} />)
  }

  const flags = formatting.flags || []

  if (formatting.fontAlias !== undefined) {
    const fontEntry = model.fontRegistry.get(formatting.fontAlias)
    const fontName = fontEntry?.item.name || "Times New Roman"

    formattingChildren.push(<w:rFonts w:ascii={fontName} w:hAnsi={fontName} />)
  }
  if (formatting.bold) {
    formattingChildren.push(<w:b />)
  }
  if (formatting.italic) {
    formattingChildren.push(<w:i />)
  }
  if (flags.includes("allCaps")) {
    formattingChildren.push(<w:caps />)
  }
  if (flags.includes("smallCaps")) {
    formattingChildren.push(<w:smallCaps />)
  }
  if (formatting.strikethrough) {
    if (formatting.strikethrough === "double") {
      formattingChildren.push(<w:dstrike />)
    } else {
      formattingChildren.push(<w:strike />)
    }
  }
  if (flags.includes("noProof")) {
    formattingChildren.push(<w:noProof />)
  }
  if (flags.includes("hidden")) {
    formattingChildren.push(<w:vanish />)
  }
  if (formatting.colorAlias !== undefined) {
    formattingChildren.push(<w:color w:val={convertColorToHex(model.colorRegistry.get(formatting.colorAlias).item)} />)
  }
  if (formatting.characterSpacing !== undefined) {
    formattingChildren.push(<w:spacing w:val={toTwip(formatting.characterSpacing)} />)
  }
  if (formatting.horizontalScaling !== undefined) {
    formattingChildren.push(<w:w w:val={`${Math.round(formatting.horizontalScaling * 100)}%`} />)
  }
  if (formatting.kerning !== undefined) {
    formattingChildren.push(<w:kern w:val={toHalfPoint(formatting.kerning)} />)
  }
  if (formatting.fontSize !== undefined) {
    formattingChildren.push(<w:sz w:val={toHalfPoint(formatting.fontSize)} />)
    formattingChildren.push(<w:szCs w:val={toHalfPoint(formatting.fontSize)} />)
  }
  if (formatting.highlightColorAlias !== undefined) {
    formattingChildren.push(<w:shd w:val="clear" w:fill={convertColorToHex(model.colorRegistry.get(formatting.highlightColorAlias).item)} />)
  }
  if (formatting.underline) {
    const underlineVal = typeof formatting.underline === "string" ? formatting.underline : "single"

    formattingChildren.push(<w:u w:val={underlineVal} />)
  }
  if (flags.includes("subscript")) {
    formattingChildren.push(<w:vertAlign w:val="subscript" />)
  } else if (flags.includes("superscript")) {
    formattingChildren.push(<w:vertAlign w:val="superscript" />)
  }
  if (formatting.language !== undefined) {
    formattingChildren.push(<w:lang w:val={lcidToLanguageTag(formatting.language)} />)
  }
  return formattingChildren
}

/** Generate run from RTFCharacterElement */
export function generateCharacterElement(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  _geometry: SectionGeometry,
  baseFormatting: Partial<RTFCharacterFormatting>,
  element: RTFCharacterElement
): JSX.IntrinsicElements[] {
  // Process content elements
  const formattingChildren = generateCharacterStyles(model, baseFormatting, element)
  const children: JSX.IntrinsicElements[] = []
  let lastRun: JSX.IntrinsicElements[] = []
  const flushLastRun = (overrideFormatting?: Partial<RTFCharacterFormatting>) => {
    if (lastRun.length > 0) {
      const formattingChildrenWithOverride = overrideFormatting
        ? generateCharacterStyles(model, { ...baseFormatting, ...overrideFormatting })
        : formattingChildren

      children.push(
        <w:r>
          {formattingChildrenWithOverride.length > 0 && <w:rPr>{formattingChildrenWithOverride}</w:rPr>}
          {lastRun}
        </w:r>
      )
      lastRun = []
    }
  }
  const commentId = element.comment !== undefined ? model.commentRegistry.index(element.comment.alias) : -1
  let commentRendered = false

  for (const item of element.content) {
    switch (item.type) {
      case "text":
        if (element.comment !== undefined && element.comment.highlight === "firstWord" && !commentRendered) {
          const match = item.text.match(/^([ \t\r\n.,:;!?|-]*)([^ \t\r\n.,:;!?|-][^ \t\r\n,:;!?|]*)(\s.*)$/)
          const prefix = match ? match[1] : ""
          const first = match ? match[2] : item.text
          const remaining = match ? match[3] : ""

          if (prefix.length > 0) {
            lastRun.push(<w:t xml:space={spacePreserve(prefix)}>{prefix}</w:t>)
          }
          flushLastRun()

          children.push(<w:commentRangeStart w:id={commentId} />)
          lastRun.push(<w:t>{first}</w:t>)
          flushLastRun()

          children.push(
            <w:commentRangeEnd w:id={commentId} />,
            <w:r>
              <w:commentReference w:id={commentId} />
            </w:r>
          )
          if (remaining.length > 0) {
            lastRun.push(<w:t xml:space={spacePreserve(remaining)}>{remaining}</w:t>)
          }
          commentRendered = true
        } else if (item.text.length > 0) {
          lastRun.push(<w:t xml:space={spacePreserve(item.text)}>{item.text}</w:t>)
        }
        break
      case "footnote":
        flushLastRun()
        if (item.endnote) {
          lastRun.push(<w:endnoteReference w:id={model.endnoteRegistry.registerAsIndex(item)} w:customMarkFollows={item.customMark !== undefined} />)
        } else {
          lastRun.push(<w:footnoteReference w:id={model.footnoteRegistry.registerAsIndex(item)} w:customMarkFollows={item.customMark !== undefined} />)
        }
        if (item.customMark !== undefined) {
          lastRun.push(<w:t xml:space={spacePreserve(item.customMark)}>{item.customMark}</w:t>)
        }
        flushLastRun({ flags: ["superscript"] })
        break
      case "picture":
        const pictureId = relationshipRegistry.register({
          type: RELATIONSHIP_TYPE_IMAGE,
          target: `media/image${model.mediaCount++}${item.picture.format === "png" ? ".png" : item.picture.format === "jpeg" ? ".jpg" : ".dat"}`,
          data: item.picture.data,
        })
        const drawingId = ++model.drawingCount
        const extent = pictureExtent(item.picture, item.formatting)

        lastRun.push(
          <w:drawing>
            <wp:inline xmlns:wp={DRAWINGML_WORDPROCESSING_NS} distT={0} distB={0} distL={0} distR={0}>
              <wp:extent cx={extent.cx} cy={extent.cy} />
              <wp:effectExtent l={0} t={0} r={0} b={0} />
              <wp:docPr id={drawingId} name="Image" descr="" title="" />
              <a:graphic xmlns:a={DRAWINGML_MAIN_NS}>
                <a:graphicData uri={DRAWINGML_PICTURE_NS}>
                  <pic:pic xmlns:pic={DRAWINGML_PICTURE_NS}>
                    <pic:nvPicPr>
                      <pic:cNvPr id={drawingId} name="Image" descr="" title="" />
                      <pic:cNvPicPr>
                        <a:picLocks noChangeAspect="1" noChangeArrowheads="1" />
                      </pic:cNvPicPr>
                    </pic:nvPicPr>
                    <pic:blipFill>
                      <a:blip r:embed={pictureId} />
                      <a:srcRect
                        l={cropPercentage(item.formatting.cropLeft, item.picture.width)}
                        r={cropPercentage(item.formatting.cropRight, item.picture.width)}
                        t={cropPercentage(item.formatting.cropTop, item.picture.height)}
                        b={cropPercentage(item.formatting.cropBottom, item.picture.height)}
                      />
                      <a:stretch>
                        <a:fillRect />
                      </a:stretch>
                    </pic:blipFill>
                    <pic:spPr bwMode="auto">
                      <a:xfrm>
                        <a:off x={0} y={0} />
                        <a:ext cx={extent.cx} cy={extent.cy} />
                      </a:xfrm>
                      <a:prstGeom prst="rect">
                        <a:avLst />
                      </a:prstGeom>
                      <a:noFill />
                    </pic:spPr>
                  </pic:pic>
                </a:graphicData>
              </a:graphic>
            </wp:inline>
          </w:drawing>
        )
        break
      case "pageBreak":
        flushLastRun()
        children.push(
          <w:r>
            <w:br w:type="page" />
          </w:r>
        )
        break
      case "lineBreak":
        flushLastRun()
        children.push(
          <w:r>
            <w:br />
          </w:r>
        )
        break
      case "tab":
        lastRun.push(<w:tab />)
        break
      case "nonBreakingSpace":
        lastRun.push(<w:t>&#160;</w:t>)
        break
      case "nonBreakingHyphen":
        lastRun.push(<w:noBreakHyphen />)
        break
      case "optionalHyphen":
        lastRun.push(<w:softHyphen />)
        break
      case "pageNumber":
        flushLastRun()
        children.push(...fieldRuns("PAGE", "1", formattingChildren))
        break
      case "totalPages":
        flushLastRun()
        children.push(...fieldRuns("NUMPAGES", "1", formattingChildren))
        break
      case "date":
      case "time": {
        // same instruction and cached result as the rtf field
        const format = item.format ?? (item.type === "date" ? DEFAULT_DATE_FORMAT : DEFAULT_TIME_FORMAT)

        flushLastRun()
        children.push(
          ...fieldRuns(
            `${item.type.toUpperCase()} \\@ "${escapeFieldArgument(format)}"`,
            formatFieldDateTime(item.value || new Date(), format),
            formattingChildren
          )
        )
        break
      }
      default:
        throw new Error(`Unknown character content type: ${(item as any).type}`)
    }
  }
  flushLastRun()

  const run = wrapHyperlink(model, relationshipRegistry, element, children)

  if (element.bookmarkAlias !== undefined) {
    run.unshift(<w:bookmarkStart w:id={model.bookmarkRegistry.index(element.bookmarkAlias)} w:name={model.bookmarkRegistry.get(element.bookmarkAlias).item} />)
    run.push(<w:bookmarkEnd w:id={model.bookmarkRegistry.index(element.bookmarkAlias)} />)
  }
  if (element.comment !== undefined && !commentRendered) {
    run.unshift(<w:commentRangeStart w:id={commentId} />)
    run.push(
      <w:commentRangeEnd w:id={commentId} />,
      <w:r>
        <w:commentReference w:id={commentId} />
      </w:r>
    )
  }
  return run
}
