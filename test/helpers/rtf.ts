import { RichTextDocumentBuilder } from "../../lib"
import { RTFDocument, RTFGenerationOptions } from "../../lib/rtf"
import { RTF_DOCUMENT_VALIDATOR } from "../../lib/validation"

/** Render a builder to RTF, validating the model on the way */
export function renderRtf(builder: RichTextDocumentBuilder, options: Partial<RTFGenerationOptions> = {}, validate = true): string {
  return builder.buildInto(new RTFDocument({ validator: validate ? RTF_DOCUMENT_VALIDATOR : undefined })).render(options)
}

/** RTF control word (`\b`, `\fs24`, `\u-3913`) */
export type RTFWord = { kind: "word"; name: string; param?: number }
/** RTF control symbol (`\\`, `\{`, `\~`, `\*`, `\'b7`) */
export type RTFSymbol = { kind: "symbol"; symbol: string; hex?: number }
/** Literal text */
export type RTFText = { kind: "text"; text: string }
/** `{...}` group */
export type RTFGroup = { kind: "group"; children: RTFNode[] }
export type RTFNode = RTFWord | RTFSymbol | RTFText | RTFGroup

/** Parse RTF into a tree of groups. Throws on unbalanced braces or a dangling backslash. */
export function parseRtf(rtf: string): RTFGroup {
  const root: RTFGroup = { kind: "group", children: [] }
  const stack: RTFGroup[] = [root]
  let i = 0

  function pushText(text: string) {
    const children = stack[stack.length - 1].children
    const last = children[children.length - 1]

    if (last?.kind === "text") {
      last.text += text
    } else {
      children.push({ kind: "text", text })
    }
  }

  while (i < rtf.length) {
    const c = rtf[i]

    if (c === "{") {
      const group: RTFGroup = { kind: "group", children: [] }

      stack[stack.length - 1].children.push(group)
      stack.push(group)
      i++
    } else if (c === "}") {
      if (stack.length === 1) {
        throw new Error(`Unbalanced '}' at offset ${i}`)
      }
      stack.pop()
      i++
    } else if (c === "\\") {
      const next = rtf[i + 1]

      if (next === undefined) {
        throw new Error("Dangling backslash at end of input")
      }
      if (/[a-zA-Z]/.test(next)) {
        const match = /^\\([a-zA-Z]+)(-?\d+)? ?/.exec(rtf.slice(i))!

        stack[stack.length - 1].children.push({ kind: "word", name: match[1], param: match[2] !== undefined ? parseInt(match[2], 10) : undefined })
        i += match[0].length
      } else if (next === "'") {
        const hex = rtf.slice(i + 2, i + 4)

        if (!/^[0-9a-fA-F]{2}$/.test(hex)) {
          throw new Error(`Invalid hex escape at offset ${i}`)
        }
        stack[stack.length - 1].children.push({ kind: "symbol", symbol: "'", hex: parseInt(hex, 16) })
        i += 4
      } else {
        stack[stack.length - 1].children.push({ kind: "symbol", symbol: next })
        i += 2
      }
    } else if (c === "\r" || c === "\n") {
      // raw line breaks are ignored by RTF readers
      i++
    } else {
      pushText(c)
      i++
    }
  }
  if (stack.length !== 1) {
    throw new Error(`Unbalanced '{': ${stack.length - 1} group(s) left open`)
  }
  return root
}

/** Assert that `rtf` is a single balanced `{\rtf1 ...}` group and return it */
export function assertWellFormed(rtf: string): RTFGroup {
  const root = parseRtf(rtf)
  const nodes = root.children.filter((node) => !(node.kind === "text" && node.text.trim() === ""))

  if (nodes.length !== 1 || nodes[0].kind !== "group") {
    throw new Error(`Expected a single top-level group, got ${nodes.length} node(s)`)
  }

  const first = nodes[0].children[0]

  if (first?.kind !== "word" || first.name !== "rtf" || first.param !== 1) {
    throw new Error("Document does not start with {\\rtf1")
  }
  return nodes[0]
}

/** First control word of a group, skipping the `\*` marker */
export function groupDestination(group: RTFGroup): string | undefined {
  for (const child of group.children) {
    if (child.kind === "symbol" && child.symbol === "*") {
      continue
    }
    return child.kind === "word" ? child.name : undefined
  }
  return undefined
}

/** All groups (at any depth) whose destination is `name`, e.g. `findGroups(rtf, "footnote")` */
export function findGroups(rtf: string | RTFGroup, name: string): RTFGroup[] {
  const result: RTFGroup[] = []

  function visit(group: RTFGroup) {
    if (groupDestination(group) === name) {
      result.push(group)
    }
    for (const child of group.children) {
      if (child.kind === "group") {
        visit(child)
      }
    }
  }
  visit(typeof rtf === "string" ? parseRtf(rtf) : rtf)
  return result
}

/** Control words (at any depth) in document order, formatted back as `\name` or `\nameN` */
export function controlWords(rtf: string | RTFGroup): string[] {
  const result: string[] = []

  function visit(group: RTFGroup) {
    for (const child of group.children) {
      if (child.kind === "word") {
        result.push(`\\${child.name}${child.param ?? ""}`)
      } else if (child.kind === "group") {
        visit(child)
      }
    }
  }
  visit(typeof rtf === "string" ? parseRtf(rtf) : rtf)
  return result
}

/** Destinations that do not contribute to the visible body text */
const HIDDEN_DESTINATIONS = new Set([
  "fonttbl",
  "colortbl",
  "stylesheet",
  "listtable",
  "listoverridetable",
  "info",
  "generator",
  "pict",
  "listtext",
  "fldinst",
  "bkmkstart",
  "bkmkend",
  "atnid",
  "atnauthor",
  "atndate",
  "atnref",
  "atrfstart",
  "atrfend",
  "ftnsep",
  "falt",
  "nonesttables",
])
const NOTE_DESTINATIONS = new Set(["footnote", "annotation"])
const HEADER_DESTINATIONS = new Set(["header", "headerl", "headerr", "headerf", "footer", "footerl", "footerr", "footerf"])

export type PlainTextOptions = {
  /** Include footnote/endnote and annotation (comment) text */
  notes?: boolean
  /** Include header/footer text */
  headers?: boolean
}

/**
 * Extract visible text: `\par`/`\line` become "\n", `\tab` becomes "\t", unicode and hex escapes are decoded.
 * Destinations such as tables of fonts/colors/styles, info, pictures and field instructions are skipped.
 */
export function plainText(rtf: string | RTFGroup, options: PlainTextOptions = {}): string {
  let result = ""

  function visit(group: RTFGroup, skipFallback: { count: number }) {
    const destination = groupDestination(group)
    const starred = group.children[0]?.kind === "symbol" && (group.children[0] as RTFSymbol).symbol === "*"

    if (destination !== undefined && (HIDDEN_DESTINATIONS.has(destination) || (starred && !NOTE_DESTINATIONS.has(destination)))) {
      return
    }
    if (destination !== undefined && NOTE_DESTINATIONS.has(destination) && !options.notes) {
      return
    }
    if (destination !== undefined && HEADER_DESTINATIONS.has(destination) && !options.headers) {
      return
    }
    for (const child of group.children) {
      switch (child.kind) {
        case "group":
          visit(child, skipFallback)
          break
        case "text":
          if (skipFallback.count > 0) {
            result += child.text.slice(skipFallback.count)
            skipFallback.count = 0
          } else {
            result += child.text
          }
          break
        case "symbol":
          if (child.symbol === "'") {
            if (skipFallback.count > 0) {
              skipFallback.count--
            } else {
              result += String.fromCharCode(child.hex!)
            }
          } else if (child.symbol === "\\" || child.symbol === "{" || child.symbol === "}") {
            result += child.symbol
          } else if (child.symbol === "~") {
            result += " "
          } else if (child.symbol === "_") {
            result += "‑"
          }
          break
        case "word":
          switch (child.name) {
            case "par":
            case "line":
            case "sect":
            case "page":
            case "column":
              result += "\n"
              break
            case "tab":
              result += "\t"
              break
            case "cell":
            case "nestcell":
              result += "|"
              break
            case "row":
            case "nestrow":
              result += "\n"
              break
            case "u": {
              const code = child.param! < 0 ? child.param! + 65536 : child.param!

              result += String.fromCharCode(code)
              skipFallback.count = 1
              break
            }
          }
          break
      }
    }
  }
  visit(typeof rtf === "string" ? parseRtf(rtf) : rtf, { count: 0 })
  return result
}
