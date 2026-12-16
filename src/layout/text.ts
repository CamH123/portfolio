import { colors } from "../theme"
import { cssFont } from "./fonts"
import type { Span, TextStyle } from "./nodes"

const MEASURE_SCALE = 16 // measure large so glyph advances are not hinted at tiny sizes
const WRAP_EPSILON = 1e-3
const DEFAULT_LINE_HEIGHT = 1.2

export type Run = {
  text: string; x: number; width: number; font: NonNullable<TextStyle["font"]>
  color: string; underline: boolean; href?: string; isSpace: boolean
}
export type Line = { runs: Run[]; width: number; endsParagraph: boolean }
export type TextLayout = { lines: Line[]; width: number; height: number; lineHeight: number }

const measureContext = document.createElement("canvas").getContext("2d")!

function measure(text: string, font: Run["font"], style: TextStyle): number {
  measureContext.font = cssFont(font, style.fontSize * MEASURE_SCALE, style.italic ?? false)
  return measureContext.measureText(text).width / MEASURE_SCALE
}

type Piece = { text: string; span: Span }
type Token = { kind: "word"; pieces: Piece[] } | { kind: "space"; piece: Piece } | { kind: "break" }

function tokenize(spans: Span[]): Token[] {
  const tokens: Token[] = []
  for (const span of spans) {
    for (const part of span.text.split(/( +|\n)/)) {
      if (!part) continue
      if (part === "\n") tokens.push({ kind: "break" })
      else if (part.startsWith(" ")) tokens.push({ kind: "space", piece: { text: part, span } })
      else {
        const last = tokens[tokens.length - 1]
        const piece = { text: part, span }
        if (last?.kind === "word") last.pieces.push(piece)
        else tokens.push({ kind: "word", pieces: [piece] })
      }
    }
  }
  return tokens
}

// Used by both measuring and drawing so they always wrap identically.
export function layoutText(spans: Span[], style: TextStyle, maxWidth: number): TextLayout {
  const lineHeight = style.fontSize * (style.lineHeight ?? DEFAULT_LINE_HEIGHT)
  const lines: Line[] = []
  let runs: Run[] = []
  let x = 0
  let space: Run | null = null

  const toRun = ({ text, span }: Piece, at: number): Run => {
    const font = span.font ?? style.font ?? "serif"
    return {
      text, x: at, width: measure(text, font, style), font,
      color: span.color ?? style.color ?? colors.black, underline: span.underline ?? false,
      href: span.href, isSpace: text.startsWith(" "),
    }
  }
  const push = (run: Run) => { runs.push(run); x += run.width }
  const endLine = (endsParagraph: boolean) => {
    lines.push({ runs, width: x, endsParagraph })
    runs = []
    x = 0
    space = null
  }

  for (const token of tokenize(spans)) {
    if (token.kind === "break") endLine(true)
    else if (token.kind === "space") space = runs.length ? toRun(token.piece, x) : null
    else {
      const wordRuns = token.pieces.map((piece) => toRun(piece, 0))
      const wordWidth = wordRuns.reduce((sum, run) => sum + run.width, 0)
      if (runs.length && x + (space?.width ?? 0) + wordWidth > maxWidth + WRAP_EPSILON) endLine(false)
      if (space && runs.length) push(space)
      space = null
      for (const run of wordRuns) { run.x = x; push(run) }
    }
  }
  if (runs.length || !lines.length) endLine(true)

  return {
    lines, lineHeight,
    width: Math.max(...lines.map((line) => line.width)),
    height: lines.length * lineHeight,
  }
}

export function alignText(layout: TextLayout, width: number, align: TextStyle["textAlign"] = "left"): void {
  for (const line of layout.lines) {
    const extra = width - line.width
    if (align === "justify" && !line.endsParagraph) {
      const gaps = line.runs.filter((run) => run.isSpace)
      let shift = 0
      for (const run of line.runs) {
        run.x += shift
        if (run.isSpace) { run.width += extra / gaps.length; shift += extra / gaps.length }
      }
      line.width = width
    } else {
      const shift = align === "center" ? extra / 2 : align === "right" ? extra : 0
      for (const run of line.runs) run.x += shift
    }
  }
}
