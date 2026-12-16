export type Length = number | `${number}%` | "auto"

export type Style = {
  flexDirection?: "row" | "column"; flexWrap?: "wrap" | "nowrap"
  justifyContent?: "flex-start" | "center" | "flex-end" | "space-between" | "space-around" | "space-evenly"
  alignItems?: "flex-start" | "center" | "flex-end" | "stretch" | "baseline"; alignSelf?: Style["alignItems"]
  flexGrow?: number; flexShrink?: number; flexBasis?: Length
  width?: Length; height?: Length; minWidth?: Length; minHeight?: Length; maxWidth?: Length; maxHeight?: Length; aspectRatio?: number
  padding?: Length; paddingX?: Length; paddingY?: Length; paddingTop?: Length; paddingRight?: Length; paddingBottom?: Length; paddingLeft?: Length
  margin?: Length; marginX?: Length; marginY?: Length; marginTop?: Length; marginRight?: Length; marginBottom?: Length; marginLeft?: Length
  gap?: number; rowGap?: number; columnGap?: number
  position?: "relative" | "absolute"; top?: Length; right?: Length; bottom?: Length; left?: Length
  backgroundColor?: string; opacity?: number
  borderColor?: string; borderTop?: number; borderRight?: number; borderBottom?: number; borderLeft?: number
  overflow?: "visible" | "hidden"
  href?: string
}

export type TextStyle = {
  fontSize: number; font?: "serif" | "serifBold" | "note"; color?: string
  lineHeight?: number
  textAlign?: "left" | "center" | "right" | "justify"; italic?: boolean
  shadow?: { color: string; blur: number; offsetY: number }
}

export type Span = { text: string; color?: string; font?: TextStyle["font"]; underline?: boolean; href?: string }

export type Node =
  | { kind: "box"; style: Style; children: Node[] }
  | { kind: "text"; spans: Span[]; textStyle: TextStyle; style: Style }
  | { kind: "image"; src: string; fit: "cover" | "contain"; style: Style }
  | { kind: "video"; src: string; fit: "cover" | "contain"; style: Style }

export function box(style: Style, ...children: Node[]): Node {
  return { kind: "box", style, children }
}

export function text(content: string | Span[], textStyle: TextStyle, style: Style = {}): Node {
  const spans = typeof content === "string" ? [{ text: content }] : content
  return { kind: "text", spans, textStyle, style }
}

export function image(src: string, fit: "cover" | "contain", style: Style = {}): Node {
  return { kind: "image", src, fit, style }
}

export function video(src: string, fit: "cover" | "contain", style: Style = {}): Node {
  return { kind: "video", src, fit, style }
}

export function withAlpha(hex: string, alpha: number): string {
  const value = parseInt(hex.slice(1), 16)
  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

export const posterOf = (src: string): string => src.replace(/\.mp4$/, ".poster.jpg")
