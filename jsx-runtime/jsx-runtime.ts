/** `<Comment>…</Comment>` will be converted into `<!--…-->` */
export const Comment = () => undefined

/** `<CData>…</CData>` will be converted into `<![CDATA[…]]>` */
export const CData = () => undefined

/** `<>…</>` will be flattened */
export const Fragment = () => undefined

/** Characters that are not allowed anywhere in an XML 1.0 document, not even as character references */
const ILLEGAL_XML_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g

function encodeXmlAttribute(value: string): string {
  // tabs and line breaks are written as character references, as parsers normalize them to spaces in attribute values
  return value
    .replace(ILLEGAL_XML_CHARS, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;")
    .replace(/\t/g, "&#9;")
    .replace(/\n/g, "&#10;")
    .replace(/\r/g, "&#13;")
}

function encodeXmlContent(value: string): string {
  return value.replace(ILLEGAL_XML_CHARS, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
}

class XmlComment {
  constructor(public content: unknown) {}

  toString(): string {
    return `<!--${this.content}-->`
  }
}

class XmlCData {
  constructor(public content: unknown) {}

  toString(): string {
    return `<![CDATA[${this.content}]]>`
  }
}

class XmlFragment {
  constructor(public children: (Element | XmlComment | XmlCData | string | number | boolean)[]) {}

  toString(): string {
    return (this.children.flat(Infinity) as typeof this.children)
      .filter((child) => child !== undefined && child !== null && child !== false)
      .map((child) => (typeof child === "string" ? encodeXmlContent(child) : child.toString()))
      .join("")
  }
}

class XmlElement extends XmlFragment {
  constructor(
    public name: string,
    public props: Record<string, unknown>,
    children: (Element | XmlComment | XmlCData | string | number | boolean)[]
  ) {
    super(children)
  }

  toString(): string {
    let propsString = Object.entries(this.props)
      .filter(([, v]) => v !== undefined && v !== null)
      .map(([k, v]) => `${k}="${encodeXmlAttribute(`${v}`)}"`)
      .join(" ")
    const childrenString = super.toString()

    propsString &&= ` ${propsString}`
    return childrenString ? `<${this.name}${propsString}>${childrenString}</${this.name}>` : `<${this.name}${propsString} />`
  }
}

/** Children of an element as a list: a single child is kept even when falsy (0, ""), only a missing one gives no children */
function childList(children: unknown): (Element | XmlComment | XmlCData | string | number | boolean)[] {
  if (children === undefined || children === null) return []
  return Array.isArray(children) ? children : [children as Element | XmlComment | XmlCData | string | number | boolean]
}

/** stringifies a JSX tree */
export const jsx = (name: string | ((props: unknown) => unknown), { children, ...props }: Record<string, unknown>) => {
  // JSX fragment
  if (name === undefined || name === Fragment) return new XmlFragment(childList(children))

  // special components
  if (name === Comment) return new XmlComment(children)
  if (name === CData) return new XmlCData(children)

  // custom components
  if (typeof name === "function") {
    throw new Error("Custom components are not supported in this JSX runtime.")
  }
  return new XmlElement(name, props, childList(children))
}

export { jsx as jsxs }
