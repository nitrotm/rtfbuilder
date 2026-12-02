import { RichTextDocumentBuilder, inch, pt, RTFPictureData, readBase64 } from "../../lib"

const builder = new RichTextDocumentBuilder()

// Add some colors
builder.withColor("blue", { red: 0, green: 0, blue: 255 })
builder.withColor("darkgray", { red: 128, green: 128, blue: 128 })

// Sample png
const pictureData: RTFPictureData = {
  format: "png",
  data: readBase64(
    "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAIAAAACUFjqAAAAY0lEQVQY032PMRKEMAwDV5CWgrs/8P/30SxFcsRHgceFJVkaO/JWDYjIcy3E72cBxJCnhqxr63hsRAAzwva9FYuY3zA5UCDhlu3ythW3M5xuP8/hTk28T0uWCUrNX6x9HP4zF5CFNasivtrxAAAAAElFTkSuQmCC"
  ),
  width: 10,
  height: 10,
}

// Sample svg, with the png as the fallback of readers without svg (and of rtf, which has no svg pictures)
const svgData: RTFPictureData = {
  format: "svg",
  data: new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><circle cx="5" cy="5" r="4" fill="royalblue"/></svg>'),
  width: 10,
  height: 10,
  fallback: pictureData,
}

// Create a new section
builder.withSection((section) => {
  section.body.withTitle("RTF Picture Demo")
  section.body.withText("This document demonstrates embedding pictures in RTF format.").closeParagraph()

  // Inline picture example
  section.body.withHeading("Inline Picture", 1)
  section.body
    .withText("Here is a small image embedded inline: ")
    .withPicture(pictureData, {
      displayWidth: pt(20),
      displayHeight: pt(20),
    })
    .withText(" within the text.")
    .closeParagraph()

  // Standalone picture with different sizes
  section.body.withHeading("Picture Sizing", 1)

  section.body
    .withText("Original size (10x10 pixels): ")
    .withPicture(pictureData, {
      displayWidth: pt(10),
      displayHeight: pt(10),
    })
    .closeParagraph()

  section.body
    .withText("Scaled to 1 inch: ")
    .withPicture(pictureData, {
      displayWidth: inch(1),
      displayHeight: inch(1),
      altText: "A small sample picture scaled to one inch",
      title: "Sample picture",
    })
    .closeParagraph()
  section.body.withCaption("Figure", "The sample picture with an alternative text and a numbered caption")

  section.body
    .withText("Scaled to 2 inches wide, 1 inch tall: ")
    .withPicture(pictureData, {
      displayWidth: inch(2),
      displayHeight: inch(1),
    })
    .closeParagraph()

  // Cropped pictures (crop values are in picture pixels)
  section.body.withHeading("Picture Cropping", 1)

  section.body
    .withText("Left half cropped, 1 inch tall: ")
    .withPicture(pictureData, {
      displayHeight: inch(1),
      cropLeft: 5,
    })
    .closeParagraph()

  section.body
    .withText("Two pixels cropped on each side, natural size: ")
    .withPicture(pictureData, {
      cropTop: 2,
      cropRight: 2,
      cropBottom: 2,
      cropLeft: 2,
    })
    .closeParagraph()

  // Multiple pictures in a row
  section.body.withHeading("Multiple Pictures", 1)
  section.body.withText("Three images in a row: ")
  for (let i = 0; i < 3; i++) {
    if (i > 0) section.body.withText(" ")
    section.body.withPicture(pictureData, {
      displayWidth: pt(30),
      displayHeight: pt(30),
    })
  }
  section.body.closeParagraph()

  // Pictures in a table
  section.body.withHeading("Pictures in Tables", 1)
  section.body.withTable((t) => {
    t.column(0, inch(2))
    t.column(1, inch(2))
    t.column(2, inch(2))

    t.withHeaderRow((r) => {
      r.newCell().withText({ bold: true }, "Description")
      r.newCell().newParagraph().center().withText({ bold: true }, "Image")
      r.newCell().withText({ bold: true }, "Size")
    })

    t.withRow((r) => {
      r.newCell().withText("Small")
      r.newCell()
        .middle()
        .newParagraph()
        .center()
        .withPicture(pictureData, {
          displayWidth: pt(20),
          displayHeight: pt(20),
        })
      r.newCell().withText("20pt x 20pt")
    })

    t.withRow((r) => {
      r.newCell().withText("Medium")
      r.newCell()
        .middle()
        .newParagraph()
        .center()
        .withPicture(pictureData, {
          displayWidth: pt(40),
          displayHeight: pt(40),
        })
      r.newCell().withText("40pt x 40pt")
    })

    t.withRow((r) => {
      r.newCell().withText("Large")
      r.newCell()
        .middle()
        .newParagraph()
        .center()
        .withPicture(pictureData, {
          displayWidth: pt(60),
          displayHeight: pt(60),
        })
      r.newCell().withText("60pt x 60pt")
    })
  })

  // Centered picture
  section.body.withHeading("Centered Picture", 1)
  section.body
    .newParagraph()
    .center()
    .withPicture(pictureData, {
      displayWidth: inch(1.5),
      displayHeight: inch(1.5),
    })

  // Floating picture
  section.body.withHeading("Floating Picture", 1)
  section.body.withParagraph((p) => {
    p.withPicture(pictureData, { displayWidth: inch(1), altText: "Sample picture", float: { align: "right", wrap: "square", distance: pt(6) } })
    p.withText(
      "This picture floats at the right of the column, and the text of the paragraph wraps around it. ",
      "Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. ",
      "Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat."
    )
  })

  // Vector picture
  section.body.withHeading("Vector Picture", 1)
  section.body
    .withText("An svg picture (a blue circle), shown as its png fallback by readers without svg: ")
    .withPicture(svgData, { displayWidth: inch(1), altText: "A blue circle" })
    .closeParagraph()
})

export default builder
