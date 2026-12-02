import { fieldInstruction, fieldResult, isDanglingField } from "../fields"
import { RTFCharacterElement, RTFCharacterFormatting, RTFPictureData, RTFPictureFloat, RTFPictureType } from "../types"
import {
  bookmarkName,
  DEFAULT_DATE_FORMAT,
  DEFAULT_TIME_FORMAT,
  escapeFieldArgument,
  floatDistance,
  formatFieldDateTime,
  languageTag,
  pictureLayout,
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

/** Media file extensions of the picture formats */
const MEDIA_EXTENSIONS: Record<RTFPictureType, string> = { png: ".png", jpeg: ".jpg", emf: ".emf", wmf: ".wmf", gif: ".gif", svg: ".svg" }

/** Extension of a blip with an svg version of the picture, and its namespace */
const SVG_BLIP_EXTENSION_URI = "{96DAC541-7B7A-43D3-8B79-37D633B846F1}"
const DRAWINGML_SVG_NS = "http://schemas.microsoft.com/office/drawing/2016/SVG/main"

/** EMUs per twip */
const EMU_PER_TWIP = 635

/**
 * wp:anchor of a floating picture: its position from its horizontal and vertical references (aligned or at an offset), its
 * distance to the text and how the text wraps around it (in front of the text when it does not wrap, unless behind)
 */
function anchorDrawing(
  float: RTFPictureFloat,
  extent: { cx: number; cy: number },
  drawingId: number,
  docPr: JSX.IntrinsicElements,
  graphic: JSX.IntrinsicElements
): JSX.IntrinsicElements {
  const emu = (twips: number) => Math.round(twips * EMU_PER_TWIP)
  const distance = floatDistance(float)
  const wrap = float.wrap ?? "square"

  return (
    <wp:anchor
      xmlns:wp={DRAWINGML_WORDPROCESSING_NS}
      distT={emu(distance.top)}
      distB={emu(distance.bottom)}
      distL={emu(distance.left)}
      distR={emu(distance.right)}
      simplePos={false}
      relativeHeight={251658240 + drawingId}
      behindDoc={wrap === "behind"}
      locked={false}
      layoutInCell={true}
      allowOverlap={true}
    >
      <wp:simplePos x={0} y={0} />
      <wp:positionH relativeFrom={float.horizontalRelativeTo ?? "column"}>
        {float.align !== undefined ? <wp:align>{float.align}</wp:align> : <wp:posOffset>{String(emu(toTwip(float.x ?? 0)))}</wp:posOffset>}
      </wp:positionH>
      <wp:positionV relativeFrom={float.verticalRelativeTo ?? "paragraph"}>
        <wp:posOffset>{String(emu(toTwip(float.y ?? 0)))}</wp:posOffset>
      </wp:positionV>
      <wp:extent cx={extent.cx} cy={extent.cy} />
      <wp:effectExtent l={0} t={0} r={0} b={0} />
      {wrap === "square" ? <wp:wrapSquare wrapText="bothSides" /> : wrap === "topAndBottom" ? <wp:wrapTopAndBottom /> : <wp:wrapNone />}
      {docPr}
      <wp:cNvGraphicFramePr />
      {graphic}
    </wp:anchor>
  )
}

/** Crop fraction in thousandths of a percent (a:srcRect values as Word writes them in transitional documents) */
function cropValue(fraction: number): number {
  return Math.round(fraction * 100000)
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

function wrapHyperlink(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  element: RTFCharacterElement,
  children: JSX.IntrinsicElements[]
): JSX.IntrinsicElements[] {
  switch (element.link?.type) {
    case "bookmark":
      // a link to an unknown bookmark is written as plain text
      if (!model.bookmarkRegistry.has(element.link.bookmarkAlias)) {
        return children
      }
      return [<w:hyperlink w:anchor={bookmarkName(model.bookmarkRegistry, element.link.bookmarkAlias)}>{children}</w:hyperlink>]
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

  // fonts of the text, of East Asian text and of complex script text
  const fontName = (alias: string | undefined) => (alias !== undefined ? model.fontRegistry.get(alias)?.item.name || "Times New Roman" : undefined)

  if (formatting.fontAlias !== undefined || formatting.eastAsianFontAlias !== undefined || formatting.complexFontAlias !== undefined) {
    formattingChildren.push(
      <w:rFonts
        w:ascii={fontName(formatting.fontAlias)}
        w:hAnsi={fontName(formatting.fontAlias)}
        w:eastAsia={fontName(formatting.eastAsianFontAlias)}
        w:cs={fontName(formatting.complexFontAlias)}
      />
    )
  }
  // complex script (right-to-left) text has bold and italic properties of its own
  if (formatting.bold) {
    formattingChildren.push(<w:b />)
    if (formatting.rtl) formattingChildren.push(<w:bCs />)
  }
  if (formatting.italic) {
    formattingChildren.push(<w:i />)
    if (formatting.rtl) formattingChildren.push(<w:iCs />)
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
  if (flags.includes("outline")) {
    formattingChildren.push(<w:outline />)
  }
  if (flags.includes("shadow")) {
    formattingChildren.push(<w:shadow />)
  }
  if (flags.includes("emboss")) {
    formattingChildren.push(<w:emboss />)
  }
  if (flags.includes("imprint")) {
    formattingChildren.push(<w:imprint />)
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
  if (formatting.position !== undefined && toHalfPoint(formatting.position) !== 0) {
    formattingChildren.push(<w:position w:val={toHalfPoint(formatting.position)} />)
  }
  if (formatting.fontSize !== undefined) {
    formattingChildren.push(<w:sz w:val={toHalfPoint(formatting.fontSize)} />)
    formattingChildren.push(<w:szCs w:val={toHalfPoint(formatting.fontSize)} />)
  }
  if (formatting.highlight !== undefined) {
    formattingChildren.push(<w:highlight w:val={formatting.highlight} />)
  }
  if (formatting.underline) {
    const underlineVal = typeof formatting.underline === "string" ? formatting.underline : "single"

    formattingChildren.push(<w:u w:val={underlineVal} />)
  }
  if (formatting.highlightColorAlias !== undefined) {
    formattingChildren.push(<w:shd w:val="clear" w:fill={convertColorToHex(model.colorRegistry.get(formatting.highlightColorAlias).item)} />)
  }
  if (flags.includes("subscript")) {
    formattingChildren.push(<w:vertAlign w:val="subscript" />)
  } else if (flags.includes("superscript")) {
    formattingChildren.push(<w:vertAlign w:val="superscript" />)
  }
  if (formatting.rtl) {
    formattingChildren.push(<w:rtl />)
  }
  if (formatting.language !== undefined || formatting.eastAsianLanguage !== undefined || formatting.complexLanguage !== undefined) {
    const tag = (language: number | string | undefined) => (language !== undefined ? languageTag(language) : undefined)

    formattingChildren.push(<w:lang w:val={tag(formatting.language)} w:eastAsia={tag(formatting.eastAsianLanguage)} w:bidi={tag(formatting.complexLanguage)} />)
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
        const registerMedia = (picture: RTFPictureData) =>
          relationshipRegistry.register({
            type: RELATIONSHIP_TYPE_IMAGE,
            target: `media/image${model.mediaCount++}${MEDIA_EXTENSIONS[picture.format] ?? ".dat"}`,
            data: picture.data,
          })
        // an svg picture is embedded with its fallback, which readers without svg display
        const svgFallback = item.picture.format === "svg" ? item.picture.fallback : undefined
        const pictureId = registerMedia(svgFallback ?? item.picture)
        const svgId = svgFallback !== undefined ? registerMedia(item.picture) : undefined
        const drawingId = ++model.drawingCount
        const layout = pictureLayout(item.picture, item.formatting)
        const extent = { cx: Math.round(layout.width * EMU_PER_TWIP), cy: Math.round(layout.height * EMU_PER_TWIP) }

        const docPr = <wp:docPr id={drawingId} name="Image" descr={item.formatting.altText ?? ""} title={item.formatting.title ?? ""} />
        const graphic = (
          <a:graphic xmlns:a={DRAWINGML_MAIN_NS}>
            <a:graphicData uri={DRAWINGML_PICTURE_NS}>
              <pic:pic xmlns:pic={DRAWINGML_PICTURE_NS}>
                <pic:nvPicPr>
                  <pic:cNvPr id={drawingId} name="Image" descr={item.formatting.altText ?? ""} title={item.formatting.title ?? ""} />
                  <pic:cNvPicPr>
                    <a:picLocks noChangeAspect="1" noChangeArrowheads="1" />
                  </pic:cNvPicPr>
                </pic:nvPicPr>
                <pic:blipFill>
                  <a:blip r:embed={pictureId}>
                    {svgId !== undefined && (
                      <a:extLst>
                        <a:ext uri={SVG_BLIP_EXTENSION_URI}>
                          <asvg:svgBlip xmlns:asvg={DRAWINGML_SVG_NS} r:embed={svgId} />
                        </a:ext>
                      </a:extLst>
                    )}
                  </a:blip>
                  <a:srcRect
                    l={cropValue(layout.crop.left)}
                    r={cropValue(layout.crop.right)}
                    t={cropValue(layout.crop.top)}
                    b={cropValue(layout.crop.bottom)}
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
        )

        lastRun.push(
          <w:drawing>
            {item.formatting.float !== undefined ? (
              anchorDrawing(item.formatting.float, extent, drawingId, docPr, graphic)
            ) : (
              <wp:inline xmlns:wp={DRAWINGML_WORDPROCESSING_NS} distT={0} distB={0} distL={0} distR={0}>
                <wp:extent cx={extent.cx} cy={extent.cy} />
                <wp:effectExtent l={0} t={0} r={0} b={0} />
                {docPr}
                {graphic}
              </wp:inline>
            )}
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
      case "sectionPages":
        flushLastRun()
        children.push(...fieldRuns("SECTIONPAGES", "1", formattingChildren))
        break
      case "field": {
        const result = fieldResult(model, item)

        // a reference to an unknown bookmark is written as its result only
        if (isDanglingField(model, item.field)) {
          lastRun.push(<w:t xml:space={spacePreserve(result)}>{result}</w:t>)
        } else {
          flushLastRun()
          children.push(...fieldRuns(fieldInstruction(model, item.field), result, formattingChildren))
        }
        break
      }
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
    run.unshift(
      <w:bookmarkStart w:id={model.bookmarkRegistry.index(element.bookmarkAlias)} w:name={bookmarkName(model.bookmarkRegistry, element.bookmarkAlias)} />
    )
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
