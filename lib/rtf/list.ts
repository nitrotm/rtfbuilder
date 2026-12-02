import { RichTextDocumentModel } from "../document"
import { RTFColumnBreakElement, RTFElement, RTFListLevel, RTFParagraphElement } from "../types"
import { expandListLevelText } from "../utils"

import { escapeRTFText } from "./base"

/** Bullet of each list level (the last one repeats), as written by \leveltext, with its fallback for readers without unicode */
const BULLETS: { code: number; fallback: string }[] = [
  { code: 8226, fallback: "\\'95" }, // •
  { code: 9702, fallback: "o" }, // ◦
  { code: 9642, fallback: "\\'95" }, // ▪
  { code: 9643, fallback: "o" }, // ▫
]

/** Bullet of a list level, as written by \leveltext */
export function levelBullet(levelIndex: number): { code: number; fallback: string } {
  return levelIndex < BULLETS.length ? BULLETS[levelIndex] : BULLETS[0]
}

/**
 * RTF text of the number or bullet of a list item, like its list level displays it (\leveltext), from the numbers of the levels
 * (values, by level)
 */
export function listItemText(model: RichTextDocumentModel, levels: RTFListLevel[], levelIndex: number, values: (number | undefined)[]): string {
  const level = levels[levelIndex] as RTFListLevel | undefined

  if ((level?.format ?? "bullet") === "bullet" && level?.text === undefined && level?.bullet?.char === undefined) {
    const bullet = levelBullet(levelIndex)

    return `\\u${bullet.code}${bullet.fallback}`
  }

  const text = escapeRTFText(expandListLevelText(levels, levelIndex, values))

  return level?.format === "bullet" && level.bullet?.fontAlias !== undefined ? `\\f${model.fontRegistry.index(level.bullet.fontAlias)} ${text}` : text
}

/** RTF text of the number or bullet of each list item of the document (for \listtext), computed by renderers */
const listTextsByModel = new WeakMap<RichTextDocumentModel, WeakMap<RTFParagraphElement, string>>()

/**
 * Compute the number or bullet of each list item of the document body, in document order, like RTF readers number them:
 * a level starts at its start number, and restarts after an item of a higher level unless it never restarts
 * (restartAfterLevel 0); the levels of a list restarting in each section restart at each section
 */
export function computeListTexts(model: RichTextDocumentModel): WeakMap<RTFParagraphElement, string> {
  const texts = new WeakMap<RTFParagraphElement, string>()
  const counters = new Map<number, (number | undefined)[]>()

  const visit = (elements: (RTFElement | RTFColumnBreakElement)[]) => {
    for (const element of elements) {
      switch (element.type) {
        case "paragraph": {
          const formatting = element.formatting

          if (formatting.listAlias === undefined || !formatting.listItem || !model.listRegistry.has(formatting.listAlias)) {
            break
          }

          const list = model.listRegistry.get(formatting.listAlias)
          const levels = list.item.levels || []
          const levelIndex = formatting.listLevel || 0
          const values = counters.get(list.index) ?? []

          // like RTF readers: a deeper level restarts after this item unless it never restarts (\levelnorestart1)
          for (let deeper = levelIndex + 1; deeper < values.length; deeper++) {
            if (levels[deeper]?.restartAfterLevel !== 0) {
              values[deeper] = undefined
            }
          }
          values[levelIndex] = values[levelIndex] === undefined ? (levels[levelIndex]?.startAt ?? 1) : values[levelIndex] + 1
          counters.set(list.index, values)
          texts.set(element, listItemText(model, levels, levelIndex, values))
          break
        }
        case "container":
          visit(element.content)
          break
        case "table":
          for (const row of element.rows) {
            for (const cell of row.cells) {
              visit(cell.content)
            }
          }
          break
      }
    }
  }

  for (const section of model.sections) {
    for (const entry of model.listRegistry.entries()) {
      if (entry.item.restartEachSection) {
        counters.delete(entry.index)
      }
    }
    visit(section.content)
  }
  listTextsByModel.set(model, texts)
  return texts
}

/**
 * RTF text of the number or bullet of a list item: computed for the items of the document body, otherwise (headers,
 * notes...) the first number or bullet of its level
 */
export function listTextOf(model: RichTextDocumentModel, element: RTFParagraphElement): string {
  const text = (listTextsByModel.get(model) ?? computeListTexts(model)).get(element)

  if (text !== undefined) {
    return text
  }

  const levels = model.listRegistry.get(element.formatting.listAlias!).item.levels || []
  const levelIndex = element.formatting.listLevel || 0

  return listItemText(model, levels, levelIndex, [])
}
