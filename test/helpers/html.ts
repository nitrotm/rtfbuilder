import { DOMParser as XmldomParser } from "@xmldom/xmldom"
import { Window } from "happy-dom"

/** A DOM implementation the HTML converter can be fed with */
export type HtmlDom = {
  name: string
  /** Parse a full HTML document */
  parse(html: string): Document
}

/** @xmldom/xmldom, as used by demo/html.ts (lowercase node names, no implied html/body) */
export const XMLDOM: HtmlDom = {
  name: "xmldom",
  parse: (html) => new XmldomParser().parseFromString(html, "text/html") as unknown as Document,
}

/** happy-dom, a browser-like DOM (uppercase node names for HTML elements, like real browsers) */
export const HAPPY_DOM: HtmlDom = {
  name: "happy-dom",
  parse: (html) => {
    const window = new Window()

    return new window.DOMParser().parseFromString(html, "text/html") as unknown as Document
  },
}

export const DOMS: HtmlDom[] = [XMLDOM, HAPPY_DOM]

/** Wrap a body fragment into a full document (xmldom does not imply <html>/<body>) */
export function page(body: string): string {
  return `<html><head><title>test</title></head><body>${body}</body></html>`
}
