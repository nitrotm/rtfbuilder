import { RichTextDocumentBuilder, pt } from "../../lib"

const builder = new RichTextDocumentBuilder()

// Default languages: French text, with Japanese as the East Asian language and Arabic as the complex script language
builder.language("fr-FR", { eastAsia: "ja-JP", complex: "ar-SA" })

builder.withFont("arabic", { name: "Arial", family: "swiss" })
builder.withFont("japanese", { name: "MS Mincho", family: "roman" })

builder.withSection((section) => {
  section.body.withTitle("Langues et écritures")

  section.body.withHeading("Français", 1)
  section.body.withText("Ce paragraphe est en français, la langue par défaut du document : le correcteur et la coupure des mots l'utilisent.").closeParagraph()
  section.body.withText("Une citation en allemand : ", { language: "de-DE", italic: true }, "Der Mensch ist, was er isst.", {}, " (Feuerbach)").closeParagraph()

  section.body.withHeading("العربية", 1, undefined, (p) => p.rtl())
  section.body.withParagraph((p) =>
    p.rtl().withText({ rtl: true, complexFontAlias: "arabic", fontSize: pt(14) }, "هذه الفقرة مكتوبة من اليمين إلى اليسار، بخط عربي.")
  )
  section.body.withParagraph((p) =>
    p.rtl().right().withText({ rtl: true, complexFontAlias: "arabic", complexLanguage: "ar-EG", bold: true }, "فقرة محاذاة إلى نهاية السطر.")
  )

  section.body.withHeading("日本語", 1)
  section.body.withText({ eastAsianFontAlias: "japanese", eastAsianLanguage: "ja-JP" }, "この段落は日本語で書かれています。").closeParagraph()
})

export default builder
