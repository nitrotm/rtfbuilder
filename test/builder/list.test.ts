import { describe, expect, it } from "vitest"

import { mm } from "../../lib"
import { ListBuilder } from "../../lib/builder/list"
import { RTFContainerElement, RTFElement } from "../../lib/types"
import { section } from "../helpers/fixtures"
import { asParagraph, buildModel, paragraphText } from "./model"

/** Build a single list configured by `f`, returning the list container and its registry entry */
function list(f: (l: ListBuilder) => void) {
  let alias = ""
  const model = buildModel(
    section((s) =>
      s.body.withList((l) => {
        alias = l.listAlias
        f(l)
      })
    )
  )
  const container = model.sections[0].content[0] as RTFContainerElement

  return { alias, container, definition: model.listRegistry.get(alias).item }
}

function asContainer(element: RTFElement | undefined): RTFContainerElement {
  if (element?.type !== "container") {
    throw new Error(`Expected a container, got ${element?.type}`)
  }
  return element
}

describe("ListBuilder", () => {
  describe("definition", () => {
    it("registers a list with 9 bullet levels by default", () => {
      const { alias, definition } = list(() => {})

      expect(alias).toBe("li1")
      expect(definition.levels).toEqual(Array(9).fill({ format: "bullet" }))
    })

    it("builds simple lists with a given format and depth", () => {
      expect(list((l) => l.simple("decimal", 3)).definition.levels).toEqual([{ format: "decimal" }, { format: "decimal" }, { format: "decimal" }])
    })

    it("builds custom lists with one format per level", () => {
      expect(list((l) => l.custom("decimal", "bullet", "none")).definition.levels).toEqual([{ format: "decimal" }, { format: "bullet" }, { format: "none" }])
    })

    it("replaces all levels with levels()", () => {
      const level = { format: "decimal", startAt: 3, leftIndent: mm(10) } as const

      expect(list((l) => l.levels(level)).definition.levels).toEqual([level])
    })

    it("replaces one level with level()", () => {
      const levels = list((l) => l.simple("bullet", 2).level(1, { format: "decimal", startAt: 5 })).definition.levels

      expect(levels).toEqual([{ format: "bullet" }, { format: "decimal", startAt: 5 }])
    })

    it("restarts each section and merges options with with()", () => {
      expect(list((l) => l.restartEachSection()).definition.restartEachSection).toBe(true)
      expect(list((l) => l.with({ restartEachSection: false })).definition.restartEachSection).toBe(false)
    })

    it("allocates one list per builder", () => {
      const model = buildModel(
        section((s) => {
          s.body.withList((l) => l.withItem((i) => i.withText("a")))
          s.body.withList((l) => l.withItem((i) => i.withText("b")))
        })
      )

      expect(model.listRegistry.has("li1")).toBe(true)
      expect(model.listRegistry.has("li2")).toBe(true)
    })
  })

  describe("items", () => {
    it("marks the first paragraph of each item as the list item", () => {
      const { alias, container } = list((l) => {
        l.withItem((i) => i.withText("one"))
        l.withItem((i) => i.withText("two"))
      })

      expect(container.content.map((e) => asParagraph(e).formatting)).toEqual([
        { listAlias: alias, listLevel: 0, listItem: true },
        { listAlias: alias, listLevel: 0, listItem: true },
      ])
      expect(container.content.map((e) => paragraphText(asParagraph(e)))).toEqual(["one", "two"])
    })

    it("adds continuation paragraphs that are not list items", () => {
      const { container } = list((l) => l.withItem((i) => i.withText("first").closeParagraph().withText("second")))

      expect(container.content.map((e) => asParagraph(e).formatting.listItem)).toEqual([true, false])
    })

    it("nests items one level deeper", () => {
      const { alias, container } = list((l) => l.withItem((i) => i.withText("parent").withItem((child) => child.withText("child"))))
      const nested = asContainer(container.content[1])

      expect(paragraphText(asParagraph(container.content[0]))).toBe("parent")
      expect(asParagraph(nested.content[0]).formatting).toEqual({ listAlias: alias, listLevel: 1, listItem: true })
      expect(paragraphText(asParagraph(nested.content[0]))).toBe("child")
    })

    it("puts the item paragraph first even when it is created after a nested item", () => {
      const { container } = list((l) =>
        l.withItem((i) => {
          i.withItem((child) => child.withText("child"))
          i.withText("parent")
        })
      )

      expect(container.content.map((e) => e.type)).toEqual(["paragraph", "container"])
      expect(paragraphText(asParagraph(container.content[0]))).toBe("parent")
    })

    it("turns text added after a nested item into a continuation paragraph", () => {
      const { container } = list((l) =>
        l.withItem((i) => {
          i.withText("before")
          i.withItem((child) => child.withText("child"))
          i.withText("after")
        })
      )

      expect(container.content.map((e) => (e.type === "paragraph" ? [paragraphText(e), e.formatting.listItem] : e.type))).toEqual([
        ["before", true],
        "container",
        ["after", false],
      ])
    })

    it("supports explicit paragraphs, links and pictures in items", () => {
      const { container } = list((l) =>
        l.withItem((i) =>
          i
            .withParagraph((p) => p.withText("para"))
            .withExternalLink("https://example.com", "link")
            .withBookmarkLink("b", "bm")
        )
      )

      expect(container.content.map((e) => paragraphText(asParagraph(e)))).toEqual(["para", "linkbm"])
    })

    it("exposes children and emptiness", () => {
      list((l) => {
        expect(l.empty).toBe(true)

        const item = l.newItem()

        expect(item.empty).toBe(true)
        item.withText("x")
        expect(l.empty).toBe(false)
        expect(l.children).toEqual([item])
        expect(item.list).toBe(l)
        expect(item.level).toBe(0)
      })
    })
  })
})
