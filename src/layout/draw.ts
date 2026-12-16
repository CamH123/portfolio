import { cssFont } from "./fonts"
import type { LayoutBox } from "./yoga"
import type { Node } from "./nodes"

type Media = HTMLImageElement | HTMLVideoElement

export type DrawEnv = {
  scale: number
  image(url: string): Media | null
  video(src: string): Media | null
}

export type LinkRegion = { x: number; y: number; width: number; height: number; href: string }

const UNDERLINE_OFFSET = 0.1 // of font size, below the baseline
const UNDERLINE_THICKNESS = 0.06 // of font size

function sourceSize(source: Media): { width: number; height: number } {
  if (source instanceof HTMLVideoElement) return { width: source.videoWidth, height: source.videoHeight }
  return { width: source.naturalWidth, height: source.naturalHeight }
}

function drawMedia(ctx: CanvasRenderingContext2D, source: Media, fit: "cover" | "contain", box: LayoutBox): void {
  const { width: sw, height: sh } = sourceSize(source)
  if (!sw || !sh) return
  const pick = fit === "cover" ? Math.max : Math.min
  const ratio = pick(box.width / sw, box.height / sh)
  const dw = sw * ratio
  const dh = sh * ratio
  const dx = box.x + (box.width - dw) / 2
  const dy = box.y + (box.height - dh) / 2
  ctx.save()
  ctx.beginPath()
  ctx.rect(box.x, box.y, box.width, box.height)
  ctx.clip()
  ctx.drawImage(source, dx, dy, dw, dh)
  ctx.restore()
}

function drawBorders(ctx: CanvasRenderingContext2D, box: LayoutBox, color: string): void {
  const { x, y, width, height, border } = box
  ctx.fillStyle = color
  ctx.fillRect(x, y, width, border.top)
  ctx.fillRect(x, y + height - border.bottom, width, border.bottom)
  ctx.fillRect(x, y, border.left, height)
  ctx.fillRect(x + width - border.right, y, border.right, height)
}

function drawText(ctx: CanvasRenderingContext2D, box: LayoutBox, scale: number): void {
  const node = box.node
  if (node.kind !== "text" || !box.text) return
  const { fontSize, italic = false, shadow } = node.textStyle
  const left = box.x + box.border.left + box.padding.left
  const top = box.y + box.border.top + box.padding.top

  if (shadow) {
    ctx.shadowColor = shadow.color
    ctx.shadowBlur = shadow.blur * scale
    ctx.shadowOffsetY = shadow.offsetY * scale
  }
  ctx.textBaseline = "alphabetic"
  ctx.textRendering = "geometricPrecision"
  box.text.lines.forEach((line, i) => {
    const lineTop = top + i * box.text!.lineHeight
    for (const run of line.runs) {
      ctx.font = cssFont(run.font, fontSize, italic)
      const metrics = ctx.measureText("Hg")
      const ascent = metrics.fontBoundingBoxAscent
      const descent = metrics.fontBoundingBoxDescent
      const baseline = lineTop + (box.text!.lineHeight - (ascent + descent)) / 2 + ascent
      ctx.fillStyle = run.color
      if (!run.isSpace) ctx.fillText(run.text, left + run.x, baseline)
      if (run.underline) {
        ctx.fillRect(left + run.x, baseline + fontSize * UNDERLINE_OFFSET, run.width, fontSize * UNDERLINE_THICKNESS)
      }
    }
  })
}

function drawBox(ctx: CanvasRenderingContext2D, box: LayoutBox, env: DrawEnv): void {
  const node: Node = box.node
  const style = node.style
  ctx.save()
  ctx.globalAlpha *= style.opacity ?? 1

  if (style.backgroundColor) {
    ctx.fillStyle = style.backgroundColor
    ctx.fillRect(box.x, box.y, box.width, box.height)
  }
  if (style.borderColor) drawBorders(ctx, box, style.borderColor)
  if (style.overflow === "hidden") {
    ctx.beginPath()
    ctx.rect(box.x, box.y, box.width, box.height)
    ctx.clip()
  }

  if (node.kind === "image" || node.kind === "video") {
    const source = node.kind === "image" ? env.image(node.src) : env.video(node.src)
    if (source) drawMedia(ctx, source, node.fit, box)
  } else if (node.kind === "text") {
    drawText(ctx, box, env.scale)
  }
  for (const child of box.children) drawBox(ctx, child, env)
  ctx.restore()
}

export function drawPage(ctx: CanvasRenderingContext2D, root: LayoutBox, env: DrawEnv): void {
  ctx.setTransform(env.scale, 0, 0, env.scale, 0, 0)
  ctx.clearRect(0, 0, root.width, root.height)
  drawBox(ctx, root, env)
}

export function collectLinks(box: LayoutBox, regions: LinkRegion[] = []): LinkRegion[] {
  const { node } = box
  if (node.style.href) regions.push({ x: box.x, y: box.y, width: box.width, height: box.height, href: node.style.href })
  if (node.kind === "text" && box.text) {
    const left = box.x + box.border.left + box.padding.left
    const top = box.y + box.border.top + box.padding.top
    box.text.lines.forEach((line, i) => {
      for (const run of line.runs) {
        if (run.href) regions.push({ x: left + run.x, y: top + i * box.text!.lineHeight, width: run.width, height: box.text!.lineHeight, href: run.href })
      }
    })
  }
  box.children.forEach((child) => collectLinks(child, regions))
  return regions
}
