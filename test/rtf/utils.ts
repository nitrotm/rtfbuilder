import { RichTextDocumentBuilder } from "../../lib"
import { RTFGenerationOptions } from "../../lib/rtf"
import { assertWellFormed, controlWords, findGroups, RTFGroup, RTFNode } from "../helpers/rtf"
import { renderRtf } from "../helpers/rtf"

/** Render with validation and check the output is a single balanced {\rtf1 ...} group */
export function rtfOf(builder: RichTextDocumentBuilder, options: Partial<RTFGenerationOptions> = {}): string {
  const rtf = renderRtf(builder, options)

  assertWellFormed(rtf)
  return rtf
}

/** The document content, from the first \sectd to the end (header tables and document settings excluded) */
export function bodyOf(rtf: string): RTFGroup {
  const root = assertWellFormed(rtf)
  const start = root.children.findIndex((node) => node.kind === "word" && node.name === "sectd")

  if (start < 0) {
    throw new Error("No \\sectd found")
  }
  return { kind: "group", children: root.children.slice(start) }
}

/** The document preamble, before the first \sectd */
export function preambleOf(rtf: string): RTFGroup {
  const root = assertWellFormed(rtf)
  const start = root.children.findIndex((node) => node.kind === "word" && node.name === "sectd")

  return { kind: "group", children: start < 0 ? root.children : root.children.slice(0, start) }
}

/** Control words of the document content only */
export function bodyWords(rtf: string): string[] {
  return controlWords(bodyOf(rtf))
}

/** The single group with the given destination (throws if there is not exactly one) */
export function onlyGroup(rtf: string | RTFGroup, name: string): RTFGroup {
  const groups = findGroups(rtf, name)

  if (groups.length !== 1) {
    throw new Error(`Expected exactly one {\\${name}} group, found ${groups.length}`)
  }
  return groups[0]
}

/**
 * Literal text of a group as a reader decodes it: text and escaped symbols are kept (including nested groups),
 * control words are dropped. Useful for field instructions and destination text.
 */
export function literalText(group: RTFGroup): string {
  return group.children
    .map((node: RTFNode) => {
      switch (node.kind) {
        case "text":
          return node.text
        case "symbol":
          return node.symbol === "\\" || node.symbol === "{" || node.symbol === "}" ? node.symbol : ""
        case "group":
          return literalText(node)
        default:
          return ""
      }
    })
    .join("")
}

/** Count occurrences of a control word (by name, any parameter) */
export function countWord(words: string[], name: string): number {
  return words.filter((word) => new RegExp(`^\\\\${name}-?\\d*$`).test(word)).length
}
