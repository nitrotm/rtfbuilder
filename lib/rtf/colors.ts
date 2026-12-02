import { footnoteContent, RichTextDocumentModel } from "../document"
import { RTFCharacterFormatting, RTFColumnBreakElement, RTFElement, RTFHighlightColor } from "../types"
import { HIGHLIGHT_COLORS } from "../utils"

/** Highlight colors used by each document, appended to its color table, computed by renderers */
const highlightColorsByModel = new WeakMap<RichTextDocumentModel, RTFHighlightColor[]>()

/**
 * Compute the highlight colors used by a document (styles, section content, notes and comments), in the order of
 * HIGHLIGHT_COLORS: \highlightN references the color table, so these colors are appended to it
 */
export function computeHighlightColors(model: RichTextDocumentModel): RTFHighlightColor[] {
  const used = new Set<RTFHighlightColor>()
  const visitFormatting = (formatting: Partial<RTFCharacterFormatting> | undefined) => {
    if (formatting?.highlight !== undefined) {
      used.add(formatting.highlight)
    }
  }
  const visitElements = (elements: (RTFElement | RTFColumnBreakElement)[] = []) => {
    for (const element of elements) {
      switch (element.type) {
        case "paragraph":
          for (const chunk of element.content) {
            visitFormatting(chunk.formatting)
            for (const item of chunk.content) {
              if (item.type === "footnote") {
                visitElements(footnoteContent(item))
              }
            }
          }
          break
        case "container":
          visitElements(element.content)
          break
        case "table":
          element.rows.forEach((row) => row.cells.forEach((cell) => visitElements(cell.content)))
          break
      }
    }
  }

  for (const entry of model.styleRegistry.entries()) {
    visitFormatting(entry.item.characterFormatting)
  }
  for (const entry of model.commentRegistry.entries()) {
    visitElements(entry.item.content)
  }
  for (const section of model.sections) {
    for (const elements of [
      section.content,
      section.header,
      section.evenHeader,
      section.firstHeader,
      section.footer,
      section.evenFooter,
      section.firstFooter,
    ]) {
      visitElements(elements)
    }
  }

  const colors = (Object.keys(HIGHLIGHT_COLORS) as RTFHighlightColor[]).filter((color) => used.has(color))

  highlightColorsByModel.set(model, colors)
  return colors
}

/** Highlight colors appended to the color table of a document */
export function highlightColorsOf(model: RichTextDocumentModel): RTFHighlightColor[] {
  return highlightColorsByModel.get(model) ?? computeHighlightColors(model)
}

/** Color table index of a highlight color (after the colors of the registry) */
export function highlightColorIndex(model: RichTextDocumentModel, color: RTFHighlightColor): number {
  return model.colorRegistry.size + highlightColorsOf(model).indexOf(color)
}
