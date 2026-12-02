import type {
  RTFBorders,
  RTFColor,
  RTFHighlightColor,
  RTFListLevel,
  RTFNumberFormat,
  RTFPictureData,
  RTFPictureFloat,
  RTFPictureFormatting,
  RTFPictureType,
  RTFSize,
  RTFTableBorders,
  RTFTableElement,
  RTFTableRow,
} from "./types"

// ============================================================================
// Dimension Helper Functions
// ============================================================================

/**
 * Create RTFSize from millimeters
 */
export function mm(value: number): RTFSize {
  return { unit: "mm", value }
}

/**
 * Create RTFSize from centimeters
 */
export function cm(value: number): RTFSize {
  return { unit: "cm", value }
}

/**
 * Create RTFSize from points
 */
export function pt(value: number): RTFSize {
  return { unit: "pt", value }
}

/**
 * Create RTFSize from inches
 */
export function inch(value: number): RTFSize {
  return { unit: "in", value }
}

/**
 * Create RTFSize from CSS pixels (96 px = 1 inch)
 */
export function px(value: number): RTFSize {
  return { unit: "px", value }
}

/**
 * Convert RTFSize to twips
 *
 * If input is a number, assume it's already in twips
 * If input is an object, convert from the specified unit
 * If input is undefined, return defaultValue (default 0 twips)
 */
export function toTwip(dimension: RTFSize | undefined, defaultValue: number = 0): number {
  if (dimension === undefined) {
    return Math.round(defaultValue)
  }
  if (typeof dimension === "number") {
    // Assume input already in twips
    return Math.round(dimension)
  }

  const { unit, value } = dimension

  switch (unit) {
    case "mm":
      return Math.round(value * 56.69291339)
    case "cm":
      return Math.round(value * 566.9291339)
    case "pt":
      return Math.round(value * 20)
    case "in":
      return Math.round(value * 1440)
    case "px":
      return Math.round(value * 15) // 1 px = 1/96 inch
    default:
      throw new Error(`Invalid dimension unit: ${unit as string}`)
  }
}

/**
 * Convert RTFSize to millimeters
 *
 * If input is a number, assume it's in twips and convert to mm
 * If input is an object, convert from the specified unit
 * If input is undefined, return defaultValue (default 0 mm)
 */
export function toMm(dimension: RTFSize | undefined, defaultValue: number = 0): number {
  if (dimension === undefined) {
    return defaultValue
  }
  if (typeof dimension === "number") {
    return dimension / 56.69291339 // Assume input in twips, convert to mm
  }

  const { unit, value } = dimension

  switch (unit) {
    case "mm":
      return value
    case "cm":
      return value * 10
    case "pt":
      return value * 0.352777778 // 1 point = 0.352777778 mm
    case "in":
      return value * 25.4 // 1 inch = 25.4 mm
    case "px":
      return (value * 25.4) / 96 // 1 px = 1/96 inch
    default:
      throw new Error(`Invalid dimension unit: ${unit as string}`)
  }
}

/**
 * Convert RTFSize to half-points
 *
 * If input is a number, assume it's in twips and convert to points
 * If input is an object, convert from the specified unit
 * If input is undefined, return defaultValue (default 0 points)
 */
export function toPoint(dimension: RTFSize | undefined, defaultValue: number = 0): number {
  if (dimension === undefined) {
    return defaultValue
  }
  if (typeof dimension === "number") {
    return Math.round(dimension / 20) // Assume input in twips, convert to points
  }

  const { unit, value } = dimension

  switch (unit) {
    case "mm":
      return Math.round(value * 2.83464567) // 1 mm = 2.83464567 points
    case "cm":
      return Math.round(value * 28.3464567) // 1 cm = 28.3464567 points
    case "pt":
      return Math.round(value)
    case "in":
      return Math.round(value * 72) // 1 inch = 72 points
    case "px":
      return Math.round(value * 0.75) // 1 px = 0.75 points
    default:
      throw new Error(`Invalid font size unit: ${unit as string}`)
  }
}

/**
 * Convert RTFSize to half-points
 *
 * If input is a number, assume it's in twips and convert to half-points
 * If input is an object, convert from the specified unit
 * If input is undefined, return defaultValue (default 0 half-points)
 */
export function toHalfPoint(dimension: RTFSize | undefined, defaultValue: number = 0): number {
  if (dimension === undefined) {
    return defaultValue
  }
  if (typeof dimension === "number") {
    return Math.round(dimension / 10) // Assume input in twips, convert to half-points
  }

  const { unit, value } = dimension

  switch (unit) {
    case "mm":
      return Math.round(value * 5.669291339) // 1 mm = 5.669291339 half-points
    case "cm":
      return Math.round(value * 56.69291339) // 1 cm = 56.69291339 half-points
    case "pt":
      return Math.round(value * 2) // 1 point = 2 half-points
    case "in":
      return Math.round(value * 144) // 1 inch = 144 half-points
    case "px":
      return Math.round(value * 1.5) // 1 px = 1.5 half-points
    default:
      throw new Error(`Invalid font size unit: ${unit as string}`)
  }
}

/**
 * Convert RTFSize to half-points
 *
 * If input is a number, assume it's in twips and convert to one-eightth of a points
 * If input is an object, convert from the specified unit
 * If input is undefined, return defaultValue (default 0 one-eightth of a points)
 */
export function toEighthPoint(dimension: RTFSize | undefined, defaultValue: number = 0): number {
  if (dimension === undefined) {
    return defaultValue
  }
  if (typeof dimension === "number") {
    return Math.round(dimension / 2.5) // Assume input in twips, convert to one-eighth of a points
  }

  const { unit, value } = dimension

  switch (unit) {
    case "mm":
      return Math.round(value * 22.67716535) // 1 mm = 22.67716535 one-eighth of a points
    case "cm":
      return Math.round(value * 226.7716535) // 1 cm = 226.7716535 one-eighth of a points
    case "pt":
      return Math.round(value * 8) // 1 point = 8 one-eighth of a points
    case "in":
      return Math.round(value * 576) // 1 inch = 576 one-eighth of a points
    case "px":
      return Math.round(value * 6) // 1 px = 6 one-eighth of a points
    default:
      throw new Error(`Invalid font size unit: ${unit as string}`)
  }
}

// ============================================================================
// Language Helper Functions
// ============================================================================

/** Language tags of common Windows language ids (LCID) */
const LANGUAGE_TAGS: Record<number, string> = {
  1025: "ar-SA",
  1026: "bg-BG",
  1027: "ca-ES",
  1028: "zh-TW",
  1029: "cs-CZ",
  1030: "da-DK",
  1031: "de-DE",
  1032: "el-GR",
  1033: "en-US",
  1035: "fi-FI",
  1036: "fr-FR",
  1037: "he-IL",
  1038: "hu-HU",
  1039: "is-IS",
  1040: "it-IT",
  1041: "ja-JP",
  1042: "ko-KR",
  1043: "nl-NL",
  1044: "nb-NO",
  1045: "pl-PL",
  1046: "pt-BR",
  1048: "ro-RO",
  1049: "ru-RU",
  1050: "hr-HR",
  1051: "sk-SK",
  1053: "sv-SE",
  1054: "th-TH",
  1055: "tr-TR",
  1057: "id-ID",
  1058: "uk-UA",
  1060: "sl-SI",
  1061: "et-EE",
  1062: "lv-LV",
  1063: "lt-LT",
  1066: "vi-VN",
  1081: "hi-IN",
  2052: "zh-CN",
  2055: "de-CH",
  2057: "en-GB",
  2058: "es-MX",
  2060: "fr-BE",
  2064: "it-CH",
  2067: "nl-BE",
  2070: "pt-PT",
  3076: "zh-HK",
  3079: "de-AT",
  3081: "en-AU",
  3082: "es-ES",
  3084: "fr-CA",
  4105: "en-CA",
  4108: "fr-CH",
  5129: "en-NZ",
  6153: "en-IE",
}

/** Language of a Windows language id (LCID) as written by w:lang: a language tag, or the LCID in hexadecimal when unknown */
export function lcidToLanguageTag(lcid: number): string {
  return LANGUAGE_TAGS[lcid] ?? lcid.toString(16).toUpperCase().padStart(4, "0")
}

/**
 * LCID of a BCP-47 language tag (ignoring case), or of the first LCID of its primary language ("fr" is 1036), undefined when
 * the language is unknown
 */
export function languageTagToLcid(tag: string): number | undefined {
  const entries = Object.entries(LANGUAGE_TAGS)
  const lower = tag.toLowerCase()
  const primary = lower.split("-")[0]
  const found = entries.find(([, value]) => value.toLowerCase() === lower) ?? entries.find(([, value]) => value.toLowerCase().split("-")[0] === primary)

  return found !== undefined ? Number(found[0]) : undefined
}

/** Language tag of a language given as an LCID or a tag */
export function languageTag(language: number | string): string {
  return typeof language === "number" ? lcidToLanguageTag(language) : language
}

/** LCID of a language given as an LCID or a tag, undefined when the tag is unknown */
export function languageLcid(language: number | string): number | undefined {
  return typeof language === "number" ? language : languageTagToLcid(language)
}

// ============================================================================
// Field Helper Functions
// ============================================================================

// ============================================================================
// Highlight colors
// ============================================================================

/** Highlight colors with their RGB values (as Word displays them) */
export const HIGHLIGHT_COLORS: Record<RTFHighlightColor, RTFColor> = {
  black: { red: 0, green: 0, blue: 0 },
  blue: { red: 0, green: 0, blue: 255 },
  cyan: { red: 0, green: 255, blue: 255 },
  green: { red: 0, green: 255, blue: 0 },
  magenta: { red: 255, green: 0, blue: 255 },
  red: { red: 255, green: 0, blue: 0 },
  yellow: { red: 255, green: 255, blue: 0 },
  white: { red: 255, green: 255, blue: 255 },
  darkBlue: { red: 0, green: 0, blue: 128 },
  darkCyan: { red: 0, green: 128, blue: 128 },
  darkGreen: { red: 0, green: 128, blue: 0 },
  darkMagenta: { red: 128, green: 0, blue: 128 },
  darkRed: { red: 128, green: 0, blue: 0 },
  darkYellow: { red: 128, green: 128, blue: 0 },
  darkGray: { red: 128, green: 128, blue: 128 },
  lightGray: { red: 192, green: 192, blue: 192 },
}

// ============================================================================
// Numbering
// ============================================================================

const ROMAN_DIGITS: [number, string][] = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
]

/** Number as Word displays it in a number format (letters repeat after z: 27 is "aa", 28 "bb"; roman numbers from 1) */
export function formatNumber(value: number, format: RTFNumberFormat): string {
  switch (format) {
    case "lowerRoman":
    case "upperRoman": {
      if (value < 1) {
        return String(value)
      }

      let rest = value
      let roman = ""

      for (const [digit, text] of ROMAN_DIGITS) {
        while (rest >= digit) {
          roman += text
          rest -= digit
        }
      }
      return format === "upperRoman" ? roman.toUpperCase() : roman
    }
    case "lowerLetter":
    case "upperLetter": {
      if (value < 1) {
        return String(value)
      }

      const letter = String.fromCharCode(97 + ((value - 1) % 26)).repeat(Math.ceil(value / 26))

      return format === "upperLetter" ? letter.toUpperCase() : letter
    }
    default:
      return String(value)
  }
}

/** Bullets of the list levels without a bullet character, by level (the first one after the fourth level) */
export const DEFAULT_LIST_BULLETS = ["\u2022", "\u25E6", "\u25AA", "\u25AB"]

/** Whether a list level format is a number format */
export function isNumberFormat(format: RTFListLevel["format"] | undefined): format is RTFNumberFormat {
  return format !== undefined && format !== "bullet" && format !== "none"
}

/** Bullet character of a list level */
export function listLevelBullet(level: RTFListLevel | undefined, levelIndex: number): string {
  return level?.bullet?.char ?? (levelIndex < DEFAULT_LIST_BULLETS.length ? DEFAULT_LIST_BULLETS[levelIndex] : DEFAULT_LIST_BULLETS[0])
}

/**
 * Number text of a list level, with %1-%9 for the numbers of levels 1-9 (\leveltext, w:lvlText): its text, otherwise its own
 * number followed by a dot, its bullet, or nothing
 */
export function listLevelText(level: RTFListLevel | undefined, levelIndex: number): string {
  if (level?.text !== undefined) {
    return level.text
  }
  if (level === undefined || level.format === "bullet") {
    return listLevelBullet(level, levelIndex)
  }
  return isNumberFormat(level.format) ? `%${levelIndex + 1}.` : ""
}

/**
 * Number or bullet of a list item, as readers display it: the text of its level with the numbers of the levels (values, by
 * level; the start number of a level without a value), each in the format of its level (decimal for levels without numbers)
 */
export function expandListLevelText(levels: RTFListLevel[], levelIndex: number, values: (number | undefined)[]): string {
  return listLevelText(levels[levelIndex], levelIndex).replace(/%([1-9])/g, (_, digit: string) => {
    const index = parseInt(digit) - 1
    const level = levels[index] as RTFListLevel | undefined

    return formatNumber(values[index] ?? level?.startAt ?? 1, isNumberFormat(level?.format) ? level.format : "decimal")
  })
}

/** Default date-time picture (\@ switch) of DATE fields */
export const DEFAULT_DATE_FORMAT = "dd.MM.yyyy"

/** Default date-time picture (\@ switch) of TIME fields */
export const DEFAULT_TIME_FORMAT = "HH:mm:ss"

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"]

/**
 * Format a local date like Word formats the result of a field with a date-time picture switch (\@ "picture"):
 * yyyy/yy year, MMMM/MMM/MM/M month, dddd/ddd/dd/d day, HH/H and hh/h hours (24 and 12 hours), mm/m minutes,
 * ss/s seconds, AM/PM or am/pm, and 'quoted' literal text
 */
export function formatFieldDateTime(date: Date, picture: string): string {
  const pad2 = (value: number) => value.toString().padStart(2, "0")

  return picture.replace(/'([^']*)'|AM\/PM|am\/pm|y+|M+|d+|H+|h+|m+|s+/g, (token: string, literal: string | undefined) => {
    if (literal !== undefined) {
      return literal
    }
    switch (token[0]) {
      case "A":
        return date.getHours() < 12 ? "AM" : "PM"
      case "a":
        return date.getHours() < 12 ? "am" : "pm"
      case "y":
        return token.length > 2 ? date.getFullYear().toString() : pad2(date.getFullYear() % 100)
      case "M":
        if (token.length > 3) return MONTH_NAMES[date.getMonth()]
        if (token.length === 3) return MONTH_NAMES[date.getMonth()].slice(0, 3)
        return token.length === 2 ? pad2(date.getMonth() + 1) : (date.getMonth() + 1).toString()
      case "d":
        if (token.length > 3) return DAY_NAMES[date.getDay()]
        if (token.length === 3) return DAY_NAMES[date.getDay()].slice(0, 3)
        return token.length === 2 ? pad2(date.getDate()) : date.getDate().toString()
      case "H":
        return token.length > 1 ? pad2(date.getHours()) : date.getHours().toString()
      case "h":
        return token.length > 1 ? pad2(date.getHours() % 12 || 12) : (date.getHours() % 12 || 12).toString()
      case "m":
        return token.length > 1 ? pad2(date.getMinutes()) : date.getMinutes().toString()
      default:
        return token.length > 1 ? pad2(date.getSeconds()) : date.getSeconds().toString()
    }
  })
}

/** Escape a quoted field code argument: backslashes are doubled and quotes escaped */
export function escapeFieldArgument(text: string): string {
  return text.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

// ============================================================================
// Image Helper Functions
// ============================================================================

/** Displayed size of a picture (in twips) and its crop (as fractions of the picture size on each side) */
export type RTFPictureLayout = {
  width: number
  height: number
  crop: { top: number; right: number; bottom: number; left: number }
}

/**
 * Layout of a picture, the same in every format: the crop (in picture pixels) selects part of the picture, which is
 * displayed at the display size when given (keeping the aspect ratio of the cropped picture when only one side is
 * given), otherwise at the size of the cropped picture in pixels at 96 dpi
 */
export function pictureLayout(picture: RTFPictureData, formatting: Partial<RTFPictureFormatting>): RTFPictureLayout {
  const fraction = (crop: number | undefined, size: number) => (crop !== undefined && size > 0 ? Math.min(Math.max(crop / size, 0), 1) : 0)
  const crop = {
    top: fraction(formatting.cropTop, picture.height),
    right: fraction(formatting.cropRight, picture.width),
    bottom: fraction(formatting.cropBottom, picture.height),
    left: fraction(formatting.cropLeft, picture.width),
  }
  const croppedWidth = picture.width * Math.max(0, 1 - crop.left - crop.right)
  const croppedHeight = picture.height * Math.max(0, 1 - crop.top - crop.bottom)
  const ratio = croppedWidth > 0 && croppedHeight > 0 ? croppedHeight / croppedWidth : 1
  const width = formatting.displayWidth !== undefined ? toTwip(formatting.displayWidth) : undefined
  const height = formatting.displayHeight !== undefined ? toTwip(formatting.displayHeight) : undefined

  if (width !== undefined && height !== undefined) {
    return { width, height, crop }
  } else if (width !== undefined) {
    return { width, height: width * ratio, crop }
  } else if (height !== undefined) {
    return { width: height / ratio, height, crop }
  }
  return { width: croppedWidth * 15, height: croppedHeight * 15, crop }
}

/** Distance in twips between a floating picture and the text, on each side */
export function floatDistance(float: RTFPictureFloat): { top: number; right: number; bottom: number; left: number } {
  const distance = float.distance

  if (distance !== undefined && typeof distance === "object" && !("unit" in distance)) {
    return { top: toTwip(distance.top), right: toTwip(distance.right), bottom: toTwip(distance.bottom), left: toTwip(distance.left) }
  }

  const all = toTwip(distance)

  return { top: all, right: all, bottom: all, left: all }
}

type RTFBinarySource = File | Blob | ReadableStream<Uint8Array<ArrayBuffer>>
type RTFImageSource = HTMLImageElement | HTMLCanvasElement | OffscreenCanvas

/**
 * Reads base64 data and returns it as a Uint8Array
 */
export function readBase64(source: string): Uint8Array<ArrayBuffer> {
  const data = atob(source)
  const buffer = new Uint8Array(data.length)

  for (let i = 0; i < data.length; i++) {
    buffer[i] = data.charCodeAt(i)
  }
  return buffer
}

/**
 * Reads binary data from various sources and returns it as a Uint8Array
 */
export async function readBinary(source: RTFBinarySource): Promise<Uint8Array<ArrayBuffer>> {
  if (source instanceof File || source instanceof Blob) {
    return new Uint8Array(await source.arrayBuffer())
  }
  if (source instanceof ReadableStream) {
    const reader = source.getReader()

    try {
      const chunks: Uint8Array<ArrayBuffer>[] = []

      while (true) {
        const { done, value } = await reader.read()

        if (done) break
        if (value) {
          chunks.push(value)
        }
      }
      return await readBinary(new Blob(chunks))
    } finally {
      reader.releaseLock()
    }
  }
  throw new Error("Unsupported binary source type.")
}

/**
 * Reads binary picture data from various sources and returns it as RTFPictureData
 */
export async function createPictureDataFromBinary(source: RTFBinarySource, format: RTFPictureType, width: number, height: number): Promise<RTFPictureData> {
  const data = await readBinary(source)

  return {
    format,
    data,
    width,
    height,
  }
}

/**
 * Reads image data from various sources and returns it as a Uint8Array
 */
export async function createPictureDataFromImage(source: RTFImageSource, format: "png" | "jpeg", quality: number = 0.9): Promise<RTFPictureData> {
  const mimetype = format === "png" ? "image/png" : "image/jpeg"
  // an image is drawn at its natural size, which may differ from its displayed size (source.width/height)
  const canvas = source instanceof HTMLImageElement ? await imageToCanvas(source) : source
  const blob = await (async () => {
    if (canvas instanceof OffscreenCanvas) {
      return canvas.convertToBlob({ type: mimetype, quality })
    }

    return await new Promise<Blob>((resolve, reject) => {
      try {
        canvas.toBlob((b) => (b !== null ? resolve(b) : reject(new Error("Failed to read image from canvas."))), mimetype, quality)
      } catch (e) {
        reject(e)
      }
    })
  })()

  return await createPictureDataFromBinary(blob, format, canvas.width, canvas.height)
}

async function imageToCanvas(image: HTMLImageElement): Promise<HTMLCanvasElement> {
  if (image.complete) {
    if (image.naturalWidth === 0) {
      throw new Error("Image element has no content.")
    }

    const canvas = document.createElement("canvas")

    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight

    const ctx = canvas.getContext("2d")

    if (!ctx) {
      throw new Error("Failed to create canvas context.")
    }

    ctx.drawImage(image, 0, 0)
    return canvas
  }

  return await new Promise<HTMLCanvasElement>((resolve, reject) => {
    image.addEventListener("load", () => imageToCanvas(image).then(resolve).catch(reject), { once: true })
    // <img> fires a plain Event without details when loading fails
    image.addEventListener("error", () => reject(new Error("Failed to load image.")), { once: true })
  })
}

// ============================================================================
// Internal Helper Functions
// ============================================================================

/** Internal registry entry for named resources */
export type RegistryEntry<T> = {
  index: number // Index in the RTF table
  name: string // Entry name
  item: T // The actual resource data
}

export type RTFRegistryOptions<T> = {
  eq: (a: Partial<T>, b: Partial<T>) => boolean
  prefix?: string
  startAt?: number
}

/** Internal item registry */
export class RTFRegistry<T> {
  private _entries: RegistryEntry<T>[] = []
  private _aliasToIndex: Map<string, number> = new Map()

  constructor(private readonly _options: RTFRegistryOptions<T>) {}

  get empty(): boolean {
    return this._entries.length === 0
  }
  get size(): number {
    return this._entries.length
  }

  has(alias: string | null | undefined): boolean {
    if (alias === null || alias === undefined) {
      return false
    }
    return this._aliasToIndex.has(alias)
  }

  exists(item: T): boolean {
    return this._entries.some((entry) => this._options.eq(entry.item, item))
  }

  index(alias: string): number {
    return this.get(alias).index
  }

  get(alias: string | null | undefined): RegistryEntry<T> {
    const index = this._aliasToIndex.get(alias || "")

    if (index === undefined || index >= this._entries.length) {
      throw new Error(`Alias "${alias}" not found in this registry.`)
    }
    return this._entries[index]
  }

  *entries(): IterableIterator<RegistryEntry<T>> {
    for (const entry of this._entries) {
      yield entry
    }
  }

  register(item: T, alias?: string): string {
    const existingEntry = this._entries.find((entry) => this._options.eq(entry.item, item))

    if (alias && alias.length === 0) {
      throw new Error("Alias cannot be empty")
    }
    if (existingEntry) {
      const existingIndex = this._entries.indexOf(existingEntry)

      if (alias && alias !== existingEntry.name) {
        if (this._aliasToIndex.get(alias) === existingIndex) {
          return alias
        }
        if (this._aliasToIndex.has(alias)) {
          throw new Error(`Alias "${alias}" is already in use in this registry.`)
        }
        this._aliasToIndex.set(alias, existingIndex)
        return alias
      }
      return existingEntry.name
    }

    const newIndex = this._entries.length
    const name = alias || this.generateName(newIndex)

    if (this._aliasToIndex.has(name)) {
      throw new Error(`Alias "${name}" is already in use in this registry.`)
    }

    this._entries.push({ index: newIndex + (this._options.startAt || 0), name, item })
    this._aliasToIndex.set(name, newIndex)
    return name
  }

  /** First free generated name, starting from the entry index (an explicit alias may already use it) */
  private generateName(newIndex: number): string {
    const prefix = this._options.prefix || "d"
    let n = newIndex + (this._options.startAt || 0)

    while (this._aliasToIndex.has(`${prefix}${n}`)) {
      n++
    }
    return `${prefix}${n}`
  }

  registerAsIndex(item: T, alias?: string): number {
    return this.get(this.register(item, alias)).index
  }

  copyFrom(other: RTFRegistry<T>): void {
    this._entries = deepCopy(other._entries)
    this._aliasToIndex = new Map(other._aliasToIndex)
  }
}

/**
 * Bookmark name valid for Word (and kept as is in RTF): at most 40 letters, digits and underscores, starting with a
 * letter, and unique without case among the names already taken (the new name is added to them)
 */
export function sanitizeBookmarkName(name: string, taken: Set<string>): string {
  let base = name
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9_]/g, "_")

  if (!/^[A-Za-z]/.test(base)) {
    base = `bk_${base}`
  }
  base = base.slice(0, 40)

  let candidate = base

  for (let n = 2; taken.has(candidate.toLowerCase()); n++) {
    const suffix = `_${n}`

    candidate = base.slice(0, 40 - suffix.length) + suffix
  }
  taken.add(candidate.toLowerCase())
  return candidate
}

/** Valid bookmark names of the entries of a bookmark registry (by entry index), with the names they were computed from */
const bookmarkNamesCache = new WeakMap<RTFRegistry<string>, { names: string[]; byIndex: Map<number, string> }>()

/** Valid bookmark name of a bookmark alias, the same in every format (computed once per bookmark registry state) */
export function bookmarkName(registry: RTFRegistry<string>, alias: string): string {
  const entries = [...registry.entries()]
  let cached = bookmarkNamesCache.get(registry)

  if (cached === undefined || cached.names.length !== entries.length || cached.names.some((name, index) => name !== entries[index].item)) {
    const taken = new Set<string>()

    cached = { names: entries.map((entry) => entry.item), byIndex: new Map(entries.map((entry) => [entry.index, sanitizeBookmarkName(entry.item, taken)])) }
    bookmarkNamesCache.set(registry, cached)
  }
  return cached.byIndex.get(registry.index(alias))!
}

/**
 * Deep equality check utility function
 */
export function deepEqual(a: any, b: any): boolean {
  if (a === b) return true
  if (typeof a !== typeof b) return false
  if (a === null || b === null) return false
  if (typeof a !== "object") return false
  if (a instanceof Date || b instanceof Date) {
    return a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
  }
  if (Array.isArray(a) !== Array.isArray(b)) return false
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) {
      if (!deepEqual(a[i], b[i])) return false
    }
    return true
  }
  const aKeys = Object.keys(a)
  const bKeys = Object.keys(b)
  if (aKeys.length !== bKeys.length) return false
  for (const key of aKeys) {
    if (!b.hasOwnProperty(key) || !deepEqual(a[key], b[key])) return false
  }
  return true
}

/**
 * Deep copy utility function
 */
export function deepCopy<T>(value: T): T {
  if (value === null || typeof value !== "object") {
    return value
  }

  if (value instanceof Date) {
    return new Date(value.getTime()) as T
  }

  if (value instanceof Uint8Array) {
    return value.slice() as T
  }

  if (value instanceof Array) {
    return value.map((item) => deepCopy(item)) as T
  }

  if (typeof value === "object") {
    const copy = {} as T
    for (const key in value) {
      if (value.hasOwnProperty(key)) {
        copy[key] = deepCopy(value[key])
      }
    }
    return copy
  }

  return value
}

/** Geometry of a table, in twips */
export type RTFTableGeometry = {
  /** Position of the left edge of the table (its left indent) */
  left: number
  /** Width available to the columns: the table width, or the content width between the left and right indents */
  containerWidth: number
  /** Width of each grid column */
  columnWidths: number[]
  /** Width of the table: the sum of the column widths */
  tableWidth: number
}

/**
 * Geometry of a table, the same in every format: fixed columns keep their width and flexible columns share the rest of
 * the table width by weight; a table without a width spans the content width between its left and right indents
 */
export function computeTableGeometry(element: RTFTableElement, contentWidth: number): RTFTableGeometry {
  const formatting = element.formatting
  const left = toTwip(formatting.leftIndent)
  const containerWidth = toTwip(formatting.width, contentWidth - left - toTwip(formatting.rightIndent))
  const fixedWidth = element.columns.reduce((sum, column) => sum + toTwip(column.width, 0), 0)
  const flexibleWeight = element.columns.filter((column) => column.width === undefined).reduce((sum, column) => sum + (column.weight || 1), 0)
  const flexibleWidth = Math.max(0, containerWidth - fixedWidth)
  const columnWidths = element.columns.map((column) => {
    if (column.width !== undefined) {
      return toTwip(column.width, 0)
    }
    return flexibleWeight > 0 ? Math.floor(flexibleWidth * ((column.weight || 1) / flexibleWeight)) : 0
  })

  return { left, containerWidth, columnWidths, tableWidth: columnWidths.reduce((sum, width) => sum + width, 0) }
}

/**
 * Number of grid columns covered by the cell at index of a row: a cell starting a horizontal merge covers the merged cells
 * after it
 */
export function cellColumnSpan(row: RTFTableRow, index: number, columnCount: number): number {
  let span = 1

  if (row.cells[index]?.formatting.hspan === "first") {
    while (index + span < columnCount && index + span < row.cells.length && row.cells[index + span].formatting.hspan === "next") {
      span++
    }
  }
  return span
}

/** Width of the grid columns covered by span cells from index */
export function cellGridWidth(tableGeometry: RTFTableGeometry, index: number, span: number = 1): number {
  return tableGeometry.columnWidths.slice(index, index + span).reduce((sum, width) => sum + (width || 0), 0)
}

/** Merge row and cell borders for a cell */
export function mergeCellBorders(
  tableBorders: Partial<RTFTableBorders> = {},
  rowBorders: Partial<RTFTableBorders> = {},
  cellBorders: Partial<RTFBorders> = {},
  isFirstRow?: boolean,
  isLastRow?: boolean,
  isFirstCell?: boolean,
  isLastCell?: boolean
): Partial<RTFBorders> | undefined {
  const merged: Partial<RTFBorders> = {}

  // precedence: cell, then row, then the table outer border on the outer edges or the table inside border between cells
  if (cellBorders.top !== undefined || rowBorders.top !== undefined) {
    merged.top = cellBorders.top || rowBorders.top
  } else if (isFirstRow) {
    if (tableBorders.top !== undefined) merged.top = tableBorders.top
  } else if (tableBorders.horizontal !== undefined) {
    merged.top = tableBorders.horizontal
  }
  if (cellBorders.bottom !== undefined || rowBorders.bottom !== undefined) {
    merged.bottom = cellBorders.bottom || rowBorders.bottom
  } else if (isLastRow) {
    if (tableBorders.bottom !== undefined) merged.bottom = tableBorders.bottom
  } else if (tableBorders.horizontal !== undefined) {
    merged.bottom = tableBorders.horizontal
  }
  if (cellBorders.left !== undefined) {
    merged.left = cellBorders.left
  } else if (isFirstCell) {
    if (rowBorders.left !== undefined || tableBorders.left !== undefined) merged.left = rowBorders.left || tableBorders.left
  } else if (tableBorders.vertical !== undefined || rowBorders.vertical !== undefined) {
    merged.left = rowBorders.vertical || tableBorders.vertical
  }
  if (cellBorders.right !== undefined) {
    merged.right = cellBorders.right
  } else if (isLastCell) {
    if (rowBorders.right !== undefined || tableBorders.right !== undefined) merged.right = rowBorders.right || tableBorders.right
  } else if (tableBorders.vertical !== undefined || rowBorders.vertical !== undefined) {
    merged.right = rowBorders.vertical || tableBorders.vertical
  }
  return Object.keys(merged).length > 0 ? merged : undefined
}
