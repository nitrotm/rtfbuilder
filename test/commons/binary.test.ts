import { afterEach, describe, expect, it, vi } from "vitest"

import { createPictureDataFromBinary, createPictureDataFromImage, readBase64, readBinary } from "../../lib/utils"
import { PNG_PICTURE } from "../helpers/fixtures"

function streamOf(...chunks: number[][]): ReadableStream<Uint8Array<ArrayBuffer>> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(new Uint8Array(chunk))
      }
      controller.close()
    },
  })
}

describe("readBase64", () => {
  it("decodes base64 into bytes", () => {
    expect(readBase64("AQID")).toEqual(new Uint8Array([1, 2, 3]))
    expect(readBase64("/w==")).toEqual(new Uint8Array([255]))
  })

  it("decodes an empty string into an empty array", () => {
    expect(readBase64("")).toEqual(new Uint8Array([]))
  })

  it("decodes the PNG fixture with its signature", () => {
    expect(Array.from(PNG_PICTURE.data.slice(0, 8))).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  })

  it("rejects invalid base64", () => {
    expect(() => readBase64("not base64!")).toThrow()
  })
})

describe("readBinary", () => {
  it("reads a Blob", async () => {
    expect(await readBinary(new Blob([new Uint8Array([1, 2, 3])]))).toEqual(new Uint8Array([1, 2, 3]))
  })

  it("reads a File", async () => {
    expect(await readBinary(new File([new Uint8Array([4, 5])], "x.bin"))).toEqual(new Uint8Array([4, 5]))
  })

  it("reads and concatenates a ReadableStream, then releases it", async () => {
    const stream = streamOf([1, 2], [], [3, 4, 5])

    expect(await readBinary(stream)).toEqual(new Uint8Array([1, 2, 3, 4, 5]))
    expect(stream.locked).toBe(false)
  })

  it("rejects unsupported sources", async () => {
    await expect(readBinary("data" as unknown as Blob)).rejects.toThrow("Unsupported binary source type.")
  })
})

describe("createPictureDataFromBinary", () => {
  it("wraps the bytes with the given format and size", async () => {
    expect(await createPictureDataFromBinary(new Blob([PNG_PICTURE.data as Uint8Array<ArrayBuffer>]), "png", 10, 10)).toEqual({
      format: "png",
      data: PNG_PICTURE.data,
      width: 10,
      height: 10,
    })
  })
})

describe("createPictureDataFromImage", () => {
  const BYTES = [9, 8, 7]

  class FakeOffscreenCanvas {
    width = 4
    height = 3
    convertToBlob = vi.fn(async (options: { type: string; quality: number }) => new Blob([new Uint8Array(BYTES)], { type: options.type }))
  }

  class FakeCanvas {
    width = 0
    height = 0
    context: { drawImage: ReturnType<typeof vi.fn> } | null = { drawImage: vi.fn() }
    blob: Blob | null = new Blob([new Uint8Array(BYTES)])
    getContext = vi.fn(() => this.context)
    toBlob = vi.fn((callback: (blob: Blob | null) => void, _type?: string, _quality?: number) => callback(this.blob))
  }

  class FakeImage {
    complete = true
    naturalWidth = 2
    naturalHeight = 1
    width = 2
    height = 1
    private listeners: Record<string, ((event: unknown) => void)[]> = {}

    addEventListener(type: string, listener: (event: unknown) => void) {
      ;(this.listeners[type] ||= []).push(listener)
    }

    fire(type: string, event: unknown = {}) {
      for (const listener of this.listeners[type] ?? []) {
        listener(event)
      }
    }
  }

  function stubBrowser(canvas = new FakeCanvas()) {
    vi.stubGlobal("OffscreenCanvas", FakeOffscreenCanvas)
    vi.stubGlobal("HTMLImageElement", FakeImage)
    vi.stubGlobal("document", { createElement: vi.fn(() => canvas) })
    return canvas
  }

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it("encodes an OffscreenCanvas with the requested type and quality", async () => {
    stubBrowser()

    const canvas = new FakeOffscreenCanvas()
    const picture = await createPictureDataFromImage(canvas as unknown as OffscreenCanvas, "png", 0.5)

    expect(canvas.convertToBlob).toHaveBeenCalledWith({ type: "image/png", quality: 0.5 })
    expect(picture).toEqual({ format: "png", data: new Uint8Array(BYTES), width: 4, height: 3 })
  })

  it("encodes a canvas element as JPEG with the default quality", async () => {
    stubBrowser()

    const canvas = new FakeCanvas()

    canvas.width = 6
    canvas.height = 5

    const picture = await createPictureDataFromImage(canvas as unknown as HTMLCanvasElement, "jpeg")

    expect(canvas.toBlob).toHaveBeenCalledWith(expect.any(Function), "image/jpeg", 0.9)
    expect(picture).toEqual({ format: "jpeg", data: new Uint8Array(BYTES), width: 6, height: 5 })
  })

  it("draws a loaded image on a canvas of its natural size", async () => {
    const canvas = stubBrowser()
    const image = new FakeImage()
    const picture = await createPictureDataFromImage(image as unknown as HTMLImageElement, "png")

    expect(canvas.width).toBe(2)
    expect(canvas.height).toBe(1)
    expect(canvas.getContext).toHaveBeenCalledWith("2d")
    expect(canvas.context!.drawImage).toHaveBeenCalledWith(image, 0, 0)
    expect(picture.data).toEqual(new Uint8Array(BYTES))
  })

  it("waits for an image that is still loading", async () => {
    stubBrowser()

    const image = new FakeImage()

    image.complete = false

    const promise = createPictureDataFromImage(image as unknown as HTMLImageElement, "png")

    image.complete = true
    image.fire("load")
    expect((await promise).data).toEqual(new Uint8Array(BYTES))
  })

  it("rejects an image without content", async () => {
    stubBrowser()

    const image = new FakeImage()

    image.naturalWidth = 0
    await expect(createPictureDataFromImage(image as unknown as HTMLImageElement, "png")).rejects.toThrow("Image element has no content.")
  })

  it("rejects when no 2D context is available", async () => {
    const canvas = new FakeCanvas()

    canvas.context = null
    stubBrowser(canvas)
    await expect(createPictureDataFromImage(new FakeImage() as unknown as HTMLImageElement, "png")).rejects.toThrow("Failed to create canvas context.")
  })

  it("rejects when the canvas cannot be encoded", async () => {
    stubBrowser()

    const canvas = new FakeCanvas()

    canvas.toBlob = vi.fn(() => {
      throw new Error("tainted canvas")
    })
    await expect(createPictureDataFromImage(canvas as unknown as HTMLCanvasElement, "png")).rejects.toThrow("tainted canvas")
  })

  it("rejects when the canvas yields no blob", async () => {
    stubBrowser()

    const canvas = new FakeCanvas()

    canvas.blob = null
    await expect(createPictureDataFromImage(canvas as unknown as HTMLCanvasElement, "png")).rejects.toBeTruthy()
  })

  describe("known bugs", () => {
    it.fails("bug: a canvas without blob rejects with a string instead of an Error", async () => {
      stubBrowser()

      const canvas = new FakeCanvas()

      canvas.blob = null

      const error = await createPictureDataFromImage(canvas as unknown as HTMLCanvasElement, "png").catch((e: unknown) => e)

      expect(error).toBeInstanceOf(Error)
    })

    it.fails("bug: an image load error rejects with undefined instead of an Error", async () => {
      stubBrowser()

      const image = new FakeImage()

      image.complete = false

      const promise = createPictureDataFromImage(image as unknown as HTMLImageElement, "png").catch((e: unknown) => e)

      // <img> fires a plain Event (no `error` property) when loading fails
      image.fire("error", { type: "error" })
      expect(await promise).toBeInstanceOf(Error)
    })

    it.fails("bug: picture size is the displayed size instead of the encoded (natural) size", async () => {
      stubBrowser()

      const image = new FakeImage()

      // <img width="20" height="10"> showing a 2x1 image: the encoded data is 2x1
      image.width = 20
      image.height = 10

      const picture = await createPictureDataFromImage(image as unknown as HTMLImageElement, "png")

      expect({ width: picture.width, height: picture.height }).toEqual({ width: 2, height: 1 })
    })
  })
})
