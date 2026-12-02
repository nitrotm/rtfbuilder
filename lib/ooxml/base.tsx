import { RTFRegistry, toEighthPoint, toPoint } from "../utils"
import { DEFAULT_COLOR_ALIAS, RichTextDocumentModel } from "../document"
import {
  RTFBorder,
  RTFColor,
  RTFColumnBreakElement,
  RTFElement,
  RTFFootnoteElement,
  RTFParagraphElement,
  RTFPropertyValue,
  RTFTableElement,
  RTFTableOfContentsElement,
} from "../types"

import { generateParagraph } from "./paragraph"
import { generateTableOfContents } from "./fields"
import { generateTable } from "./table"

const XML_HEADER = `<?xml version="1.0" encoding="UTF-8"?>`

export const XML_STANDALONE_HEADER = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>`

export const CONTENT_TYPES_NS = "http://schemas.openxmlformats.org/package/2006/content-types"
export const CONTENT_TYPE_RELATIONSHIPS = "application/vnd.openxmlformats-package.relationships+xml"
export const CONTENT_TYPE_CORE_PROPERTIES = "application/vnd.openxmlformats-package.core-properties+xml"
export const CONTENT_TYPE_EXTENDED_PROPERTIES = "application/vnd.openxmlformats-officedocument.extended-properties+xml"
export const CONTENT_TYPE_CUSTOM_PROPERTIES = "application/vnd.openxmlformats-officedocument.custom-properties+xml"
export const CONTENT_TYPE_THEME = "application/vnd.openxmlformats-officedocument.theme+xml"
export const CONTENT_TYPE_DOCUMENT = "application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"
export const CONTENT_TYPE_STYLES = "application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"
export const CONTENT_TYPE_FONT_TABLE = "application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"
export const CONTENT_TYPE_SETTINGS = "application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"
export const CONTENT_TYPE_NUMBERING = "application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"
export const CONTENT_TYPE_FOOTNOTES = "application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml"
export const CONTENT_TYPE_ENDNOTES = "application/vnd.openxmlformats-officedocument.wordprocessingml.endnotes+xml"
export const CONTENT_TYPE_HEADER = "application/vnd.openxmlformats-officedocument.wordprocessingml.header+xml"
export const CONTENT_TYPE_FOOTER = "application/vnd.openxmlformats-officedocument.wordprocessingml.footer+xml"
export const CONTENT_TYPE_COMMENTS = "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml"

export const RELATIONSHIPS_NS = "http://schemas.openxmlformats.org/package/2006/relationships"
export const RELATIONSHIP_TYPE_CORE_PROPERTIES = "http://schemas.openxmlformats.org/officedocument/2006/relationships/metadata/core-properties"
export const RELATIONSHIP_TYPE_CUSTOM_PROPERTIES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/custom-properties"
export const RELATIONSHIP_TYPE_EXTENDED_PROPERTIES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/extended-properties"
export const RELATIONSHIP_TYPE_OFFICE_DOCUMENT = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument"
export const RELATIONSHIP_TYPE_IMAGE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/image"
export const RELATIONSHIP_TYPE_STYLES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles"
export const RELATIONSHIP_TYPE_THEME = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/theme"
export const RELATIONSHIP_TYPE_FONT_TABLE = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable"
export const RELATIONSHIP_TYPE_SETTINGS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings"
export const RELATIONSHIP_TYPE_NUMBERING = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering"
export const RELATIONSHIP_TYPE_FOOTNOTES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes"
export const RELATIONSHIP_TYPE_ENDNOTES = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/endnotes"
export const RELATIONSHIP_TYPE_HEADER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/header"
export const RELATIONSHIP_TYPE_FOOTER = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/footer"
export const RELATIONSHIP_TYPE_COMMENTS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships/comments"

export const CORE_PROPERTIES_NS = "http://schemas.openxmlformats.org/package/2006/metadata/core-properties"
export const EXTENDED_PROPERTIES_NS = "http://schemas.openxmlformats.org/officeDocument/2006/extended-properties" // "http://purl.oclc.org/ooxml/officeDocument/extendedProperties"
export const CUSTOM_PROPERTIES_NS = "http://schemas.openxmlformats.org/officeDocument/2006/custom-properties" // "http://purl.oclc.org/ooxml/officeDocument/customProperties"
export const DOC_PROPS_VTYPES_NS = "http://schemas.openxmlformats.org/officeDocument/2006/docPropsVTypes" // "http://purl.oclc.org/ooxml/officeDocument/docPropsVTypes"
export const DC_ELEMENTS_NS = "http://purl.org/dc/elements/1.1/"
export const DC_TERMS_NS = "http://purl.org/dc/terms/"
export const DCMI_TYPE_NS = "http://purl.org/dc/dcmitype/"

export const RELATIONSHIPS_OFFICE_DOCUMENT_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships" // "http://purl.oclc.org/ooxml/officeDocument/relationships"
export const WORDPROCESSINGML_MAIN_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main" // "http://purl.oclc.org/ooxml/wordprocessingml/main"
export const DRAWINGML_MAIN_NS = "http://schemas.openxmlformats.org/drawingml/2006/main" // "http://purl.oclc.org/ooxml/drawingml/main"
export const DRAWINGML_PICTURE_NS = "http://schemas.openxmlformats.org/drawingml/2006/picture" // "http://purl.oclc.org/ooxml/drawingml/picture"
export const DRAWINGML_WORDPROCESSING_NS = "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" // "http://purl.oclc.org/ooxml/drawingml/wordprocessingDrawing"

export type OOXMLContentTypeOverride = {
  partName: string
  contentType: string
}

export type OOXMLRelationship = {
  type: string
  target: string
  targetMode?: "External"
  data?: string | Uint8Array<ArrayBufferLike>
  contentType?: string
  standalone?: boolean
}

export function createRelationshipRegistry() {
  return new RTFRegistry<OOXMLRelationship>({
    eq: (a, b) => a.type === b.type && a.target === b.target && a.targetMode === b.targetMode && !a.standalone && !b.standalone,
    prefix: "rId",
    startAt: 1,
  })
}

export type OOXMLDocumentModel = RichTextDocumentModel & {
  contentTypeOverrides: OOXMLContentTypeOverride[]
  packageRelationshipRegistry: RTFRegistry<OOXMLRelationship>
  footnoteRegistry: RTFRegistry<RTFFootnoteElement>
  endnoteRegistry: RTFRegistry<RTFFootnoteElement>
  relationshipRegistries: Record<string, RTFRegistry<OOXMLRelationship>>
  /** Number of media parts allocated so far, to keep their names unique across the package */
  mediaCount: number
  /** Number of drawing objects written so far, to keep their ids unique across the package */
  drawingCount: number
  /** First section using each list (by list index), for lists restarting in each section */
  listFirstSections: Map<number, number>
  /** Numbering instances restarting a list in a later section (by `${listIndex}:${sectionIndex}`), written to numbering.xml */
  numberingOverrides: Map<string, { numId: number; abstractNumId: number }>
}

/**
 * Numbering instance (w:numId) of a list paragraph: the list itself, or for a list restarting in each section, a
 * numbering instance of that list restarting its levels in each later section using it
 */
export function numberingId(model: OOXMLDocumentModel, listAlias: string, sectionIndex: number | undefined): number {
  const list = model.listRegistry.get(listAlias)

  if (!list.item.restartEachSection || sectionIndex === undefined) {
    return list.index
  }

  const firstSection = model.listFirstSections.get(list.index)

  if (firstSection === undefined || firstSection === sectionIndex) {
    model.listFirstSections.set(list.index, sectionIndex)
    return list.index
  }

  const key = `${list.index}:${sectionIndex}`
  let override = model.numberingOverrides.get(key)

  if (override === undefined) {
    // list numbering instances are numbered 1..size, the overrides follow them
    override = { numId: model.listRegistry.size + model.numberingOverrides.size + 1, abstractNumId: list.index }
    model.numberingOverrides.set(key, override)
  }
  return override.numId
}

/** Style id of a style alias (identical styles share one registry entry, written under the name of that entry) */
export function styleId(model: OOXMLDocumentModel, alias: string): string {
  return model.styleRegistry.get(alias).name
}

/** Convert RTFColor to hex string */
export function convertColorToHex(color: Partial<RTFColor>): string {
  return [
    (color.red || 0).toString(16).padStart(2, "0"),
    (color.green || 0).toString(16).padStart(2, "0"),
    (color.blue || 0).toString(16).padStart(2, "0"),
  ].join("")
}

export function convertBorderProps(model: OOXMLDocumentModel, border: Partial<RTFBorder>) {
  return {
    "w:val": border.style || "single",
    "w:sz": border.width !== undefined ? toEighthPoint(border.width) : undefined,
    "w:space": border.spacing !== undefined ? toPoint(border.spacing) : undefined,
    "w:color": convertColorToHex(model.colorRegistry.get(border.colorAlias || DEFAULT_COLOR_ALIAS).item),
  }
}

function encodeXmlAttribute(value: string | undefined): string {
  if (value === undefined) return ""
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&apos;")
}

/** Content types of the picture formats besides png and jpeg */
const MEDIA_CONTENT_TYPES: Record<string, string> = { emf: "image/x-emf", wmf: "image/x-wmf", gif: "image/gif", svg: "image/svg+xml" }

/** Content Types XML */
export function generateContentTypes(model: OOXMLDocumentModel) {
  const parts = [
    XML_HEADER,
    `<Types xmlns="${CONTENT_TYPES_NS}">`,
    '<Default Extension="xml" ContentType="application/xml" />',
    `<Default Extension="rels" ContentType="${encodeXmlAttribute(CONTENT_TYPE_RELATIONSHIPS)}" />`,
    '<Default Extension="png" ContentType="image/png" />',
    '<Default Extension="jpeg" ContentType="image/jpeg" />',
    '<Default Extension="jpg" ContentType="image/jpeg" />',
  ]

  // other picture formats, when the package has some
  const targets = Object.values(model.relationshipRegistries).flatMap((registry) => [...registry.entries()].map((entry) => entry.item.target))

  for (const [extension, contentType] of Object.entries(MEDIA_CONTENT_TYPES)) {
    if (targets.some((target) => target.endsWith(`.${extension}`))) {
      parts.push(`<Default Extension="${extension}" ContentType="${contentType}" />`)
    }
  }

  for (const override of model.contentTypeOverrides.sort((a, b) => a.partName.localeCompare(b.partName))) {
    parts.push(`<Override PartName="${encodeXmlAttribute(override.partName)}" ContentType="${encodeXmlAttribute(override.contentType)}" />`)
  }
  parts.push("</Types>")
  return parts.join("")
}

/** Generate document relationships */
export function generateRelationships(registry: RTFRegistry<OOXMLRelationship>) {
  const parts = [XML_HEADER, `<Relationships xmlns="${RELATIONSHIPS_NS}">`]

  for (const entry of registry.entries()) {
    parts.push(
      `<Relationship Id="${encodeXmlAttribute(entry.name)}"`,
      ` Type="${encodeXmlAttribute(entry.item.type)}"`,
      ` Target="${encodeXmlAttribute(entry.item.target)}"`
    )

    if (entry.item.targetMode) {
      parts.push(` TargetMode="${encodeXmlAttribute(entry.item.targetMode)}"`)
    }
    parts.push(" />")
  }
  parts.push("</Relationships>")
  return parts.join("")
}

/** Application properties */
export function generateApplicationProperties(model: OOXMLDocumentModel) {
  const optional = (name: string, value: string | undefined) => (value ? [`<${name}>${encodeXmlAttribute(value)}</${name}>`] : [])

  return [
    XML_STANDALONE_HEADER,
    `<Properties xmlns="${EXTENDED_PROPERTIES_NS}" xmlns:vt="${DOC_PROPS_VTYPES_NS}">`,
    "<Template></Template>",
    ...optional("Manager", model.info.manager),
    ...optional("Company", model.info.company),
    ...optional("HyperlinkBase", model.info.hlinkbase),
    "<TotalTime>0</TotalTime>",
    "<Application>rtfbuilder/1.0</Application>",
    "<AppVersion>1.0000</AppVersion>",
    "<Pages>1</Pages>",
    "<Words>0</Words>",
    "<Characters>0</Characters>",
    "<CharactersWithSpaces>0</CharactersWithSpaces>",
    "<Paragraphs>0</Paragraphs>",
    "</Properties>",
  ].join("")
}

/** Custom properties */
/** Format id of custom document properties */
const CUSTOM_PROPERTY_FMTID = "{D5CDD505-2E9C-101B-9397-08002B2CF9AE}"

/** Variant of a custom document property: 32-bit integer, real number, boolean, date (UTC) or text */
function customPropertyVariant(value: RTFPropertyValue): string {
  if (value instanceof Date) return `<vt:filetime>${value.toISOString().replace(/\.\d{3}Z$/, "Z")}</vt:filetime>`
  if (typeof value === "boolean") return `<vt:bool>${value}</vt:bool>`
  if (typeof value === "number") return Number.isInteger(value) && Math.abs(value) <= 2147483647 ? `<vt:i4>${value}</vt:i4>` : `<vt:r8>${value}</vt:r8>`
  return `<vt:lpwstr>${encodeXmlAttribute(value)}</vt:lpwstr>`
}

/** Generate the custom document properties (identifiers from 2, as readers expect) */
export function generateCustomProperties(model: OOXMLDocumentModel) {
  return [
    XML_STANDALONE_HEADER,
    `<Properties xmlns="${CUSTOM_PROPERTIES_NS}" xmlns:vt="${DOC_PROPS_VTYPES_NS}">`,
    ...Object.entries(model.properties).map(
      ([name, value], index) =>
        `<property fmtid="${CUSTOM_PROPERTY_FMTID}" pid="${index + 2}" name="${encodeXmlAttribute(name)}">${customPropertyVariant(value)}</property>`
    ),
    "</Properties>",
  ].join("")
}

/** Section geometry for layout calculations */
export type SectionGeometry = {
  pageWidth: number
  pageHeight: number
  marginLeft: number
  marginRight: number
  marginTop: number
  marginBottom: number
  gutter: number
  contentWidth: number
  contentHeight: number
  /** Index of the section being generated (unset for notes and comments) */
  sectionIndex?: number
}

/** Generate document content */
export function generateElements(
  model: OOXMLDocumentModel,
  relationshipRegistry: RTFRegistry<OOXMLRelationship>,
  geometry: SectionGeometry,
  elements: (RTFElement | RTFColumnBreakElement)[]
): JSX.IntrinsicElements[] {
  const content: JSX.IntrinsicElements[] = []
  // containers only group elements: flattened, the neighbours of a column break are known
  const flat = flattenElements(elements)

  for (const [index, element] of flat.entries()) {
    const previous = flat[index - 1]
    const next = flat[index + 1]

    switch (element.type) {
      case "paragraph":
        // a column break is a run of the next paragraph, or of the previous one when no paragraph follows (like in rtf,
        // where \column is written between paragraphs), so that it does not add an empty paragraph
        content.push(
          generateParagraph(model, relationshipRegistry, geometry, element, {
            columnBreakBefore: previous?.type === "columnBreak",
            columnBreakAfter: next?.type === "columnBreak" && flat[index + 2]?.type !== "paragraph",
          })
        )
        break
      case "table":
        content.push(generateTable(model, relationshipRegistry, geometry, element))
        break
      case "tableOfContents":
        content.push(...generateTableOfContents(model, element))
        break
      case "columnBreak":
        if (next?.type !== "paragraph" && previous?.type !== "paragraph") {
          content.push(
            <w:p>
              <w:r>
                <w:br w:type="column" />
              </w:r>
            </w:p>
          )
        }
        break
      default:
        throw new Error(`Unknown element type: ${(element as any).type}`)
    }
  }
  return content
}

/** Paragraphs, tables and column breaks of elements, with the content of containers in their place */
function flattenElements(
  elements: (RTFElement | RTFColumnBreakElement)[]
): (RTFParagraphElement | RTFTableElement | RTFTableOfContentsElement | RTFColumnBreakElement)[] {
  return elements.flatMap((element) => (element.type === "container" ? flattenElements(element.content) : [element]))
}
