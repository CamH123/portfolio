import * as THREE from "three"
import { collectLinks, drawPage, type DrawEnv } from "../layout/draw"
import { getImage } from "../layout/images"
import { posterOf, type Node } from "../layout/nodes"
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

function collectVideos(box: LayoutBox, sources = new Set<string>()): Set<string> {
  if (box.node.kind === "video") sources.add(box.node.src)
  box.children.forEach((child) => collectVideos(child, sources))
  return sources
}

export function createPage(def: PageDef, pixelHeight: number): Page {
  return createSurface(buildPage(def), PAGE_HEIGHT, pixelHeight)
}

// any node tree drawn to a texture; width is always PAGE_WIDTH units (1 unit = 1cqw), height is in the same units
export function createSurface(root: Node, height: number, pixelHeight: number): Page {
  const layout = computeLayout(root, PAGE_WIDTH, height)
  const links = collectLinks(layout)

  const canvas = document.createElement("canvas")
  canvas.height = Math.round(pixelHeight)
  canvas.width = Math.round((pixelHeight * PAGE_WIDTH) / height)
  const ctx = canvas.getContext("2d")!
  const scale = canvas.height / height

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.anisotropy = anisotropy

  const videos = new Map<string, HTMLVideoElement>()
  collectVideos(layout).forEach((src) => {
    const element = document.createElement("video")
    element.src = src
    element.muted = true
    element.loop = true
    element.playsInline = true
    element.crossOrigin = "anonymous"
    element.preload = "metadata"
    videos.set(src, element)
  })

  let active = false
  let disposed = false
  let lastFrameTime = -1

  const redraw = () => {
    if (disposed) return
    drawPage(ctx, layout, env)
    texture.needsUpdate = true
  }
  const env: DrawEnv = {
    scale,
    image: (url) => getImage(url, redraw),
    video: (src) => {
      const element = videos.get(src)
      if (active && element && element.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) return element
      return getImage(posterOf(src), redraw)
    },
  }
  redraw()

  return {
    texture,
    hitTest(u, v) {
      const x = u * PAGE_WIDTH
      const y = (1 - v) * height
      const hit = links.filter((r) => x >= r.x && x <= r.x + r.width && y >= r.y && y <= r.y + r.height).pop()
      return hit?.href ?? null
    },
    setActive(next) {
      if (next === active) return
      active = next
      videos.forEach((element) => (active ? element.play().catch(() => {}) : element.pause()))
      lastFrameTime = -1
      redraw()
    },
    update() {
      if (!active || !videos.size) return
      const time = [...videos.values()].reduce((sum, element) => sum + element.currentTime, 0)
      if (time === lastFrameTime) return
      lastFrameTime = time
      redraw()
    },
    dispose() {
      disposed = true
      videos.forEach((element) => {
        element.pause()
        element.removeAttribute("src")
        element.load()
      })
      texture.dispose()
    },
  }
}
