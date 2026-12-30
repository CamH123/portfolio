import * as THREE from "three"
import { collectLinks, drawPage, type DrawEnv } from "../layout/draw"
import { releaseImage, retainImage, type SharedImage } from "../layout/images"
import type { Node } from "../layout/nodes"
import { PAGE_HEIGHT, PAGE_WIDTH, computeLayout, type LayoutBox } from "../layout/yoga"
import { buildPage } from "./pages"
import type { PageDef } from "./types"

export type Page = {
  texture: THREE.CanvasTexture
  hitTest(u: number, v: number): string | null
  setActive(active: boolean): void
  update(): void
  dispose(): void
}

let anisotropy = 1
export function setPageAnisotropy(value: number): void {
  anisotropy = value
}

let requestFrame = () => {}
export function setFrameRequester(request: () => void): void {
  requestFrame = request
}

function collectImages(box: LayoutBox, sources = new Set<string>()): Set<string> {
  if (box.node.kind === "image") sources.add(box.node.src)
  box.children.forEach((child) => collectImages(child, sources))
  return sources
}

export function createPage(def: PageDef, pixelHeight: number): Page {
  return createSurface(buildPage(def), PAGE_HEIGHT, pixelHeight, false)
}

// any node tree drawn to a texture; width is always PAGE_WIDTH units (1 unit = 1cqw), height is in the same units
// `announce` asks for a frame on the first draw too; late image arrivals always do
export function createSurface(root: Node, height: number, pixelHeight: number, announce = true): Page {
  const layout = computeLayout(root, PAGE_WIDTH, height)
  const links = collectLinks(layout)

  const canvas = document.createElement("canvas")
  canvas.height = Math.round(pixelHeight)
  canvas.width = Math.round((pixelHeight * PAGE_WIDTH) / height)
  const ctx = canvas.getContext("2d")!

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy

  const images = new Map<string, SharedImage>()
  collectImages(layout).forEach((url) => images.set(url, retainImage(url)))
  let disposed = false

  const env: DrawEnv = { scale: canvas.height / height, image: (url) => images.get(url)?.bitmap ?? null }
  const draw = () => {
    drawPage(ctx, layout, env)
    texture.needsUpdate = true
  }
  draw()
  if (announce) requestFrame()

  // one redraw once everything has arrived, however many images there are
  const pending = [...images.values()].filter((image) => !image.bitmap)
  if (pending.length) {
    Promise.all(pending.map((image) => image.ready)).then(() => {
      if (disposed) return
      draw()
      requestFrame()
    })
  }

  return {
    texture,
    hitTest(u, v) {
      const x = u * PAGE_WIDTH
      const y = (1 - v) * height
      const hit = links.filter((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height).pop()
      return hit?.href ?? null
    },
    // pages are static; kept for callers of the Page type
    setActive() {},
    update() {},
    dispose() {
      disposed = true
      images.forEach((_, url) => releaseImage(url))
      texture.dispose()
    },
  }
}
