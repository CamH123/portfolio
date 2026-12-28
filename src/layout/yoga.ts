import Yoga, { Align, Edge, FlexDirection, Gutter, Justify, MeasureMode, PositionType, Wrap } from "yoga-layout"
import type { Node as YogaNode } from "yoga-layout"
import { alignText, layoutText, type TextLayout } from "./text"
import type { Length, Node, Style } from "./nodes"

export const PAGE_WIDTH = 100
export const PAGE_HEIGHT = 125

export type Insets = { top: number; right: number; bottom: number; left: number }
export type LayoutBox = {
  node: Node
  x: number; y: number; width: number; height: number
  padding: Insets; border: Insets
  text?: TextLayout
  children: LayoutBox[]
}

const config = Yoga.Config.create()
config.setPointScaleFactor(0)

const JUSTIFY = {
  "flex-start": Justify.FlexStart, center: Justify.Center, "flex-end": Justify.FlexEnd,
  "space-between": Justify.SpaceBetween, "space-around": Justify.SpaceAround, "space-evenly": Justify.SpaceEvenly,
}
const ALIGN = {
  "flex-start": Align.FlexStart, center: Align.Center, "flex-end": Align.FlexEnd,
  stretch: Align.Stretch, baseline: Align.Baseline,
}

type Value = number | `${number}%`
const definite = (length: Length): Value => length as Value

function setEdges(
  set: (edge: Edge, value: Length) => void,
  all: Length | undefined, x: Length | undefined, y: Length | undefined,
  top: Length | undefined, right: Length | undefined, bottom: Length | undefined, left: Length | undefined,
): void {
  const apply = (edge: Edge, value: Length | undefined) => value !== undefined && set(edge, value)
  apply(Edge.All, all)
  apply(Edge.Horizontal, x)
  apply(Edge.Vertical, y)
  apply(Edge.Top, top)
  apply(Edge.Right, right)
  apply(Edge.Bottom, bottom)
  apply(Edge.Left, left)
}

function applyStyle(yoga: YogaNode, s: Style): void {
  if (s.flexDirection) yoga.setFlexDirection(s.flexDirection === "row" ? FlexDirection.Row : FlexDirection.Column)
  if (s.flexWrap) yoga.setFlexWrap(s.flexWrap === "wrap" ? Wrap.Wrap : Wrap.NoWrap)
  if (s.justifyContent) yoga.setJustifyContent(JUSTIFY[s.justifyContent])
  if (s.alignItems) yoga.setAlignItems(ALIGN[s.alignItems])
  if (s.alignSelf) yoga.setAlignSelf(ALIGN[s.alignSelf])
  yoga.setFlexGrow(s.flexGrow ?? 0)
  yoga.setFlexShrink(s.flexShrink ?? 1)
  if (s.flexBasis !== undefined) yoga.setFlexBasis(s.flexBasis)

  if (s.width !== undefined) yoga.setWidth(s.width)
  if (s.height !== undefined) yoga.setHeight(s.height)
  if (s.minWidth !== undefined) yoga.setMinWidth(definite(s.minWidth))
  if (s.minHeight !== undefined) yoga.setMinHeight(definite(s.minHeight))
  if (s.maxWidth !== undefined) yoga.setMaxWidth(definite(s.maxWidth))
  if (s.maxHeight !== undefined) yoga.setMaxHeight(definite(s.maxHeight))
  if (s.aspectRatio !== undefined) yoga.setAspectRatio(s.aspectRatio)

  setEdges((e, v) => yoga.setPadding(e, definite(v)), s.padding, s.paddingX, s.paddingY, s.paddingTop, s.paddingRight, s.paddingBottom, s.paddingLeft)
  setEdges((e, v) => yoga.setMargin(e, v), s.margin, s.marginX, s.marginY, s.marginTop, s.marginRight, s.marginBottom, s.marginLeft)

  if (s.gap !== undefined) yoga.setGap(Gutter.All, s.gap)
  if (s.rowGap !== undefined) yoga.setGap(Gutter.Row, s.rowGap)
  if (s.columnGap !== undefined) yoga.setGap(Gutter.Column, s.columnGap)

  if (s.position) yoga.setPositionType(s.position === "absolute" ? PositionType.Absolute : PositionType.Relative)
  if (s.top !== undefined) yoga.setPosition(Edge.Top, definite(s.top))
  if (s.right !== undefined) yoga.setPosition(Edge.Right, definite(s.right))
  if (s.bottom !== undefined) yoga.setPosition(Edge.Bottom, definite(s.bottom))
  if (s.left !== undefined) yoga.setPosition(Edge.Left, definite(s.left))

  if (s.borderTop !== undefined) yoga.setBorder(Edge.Top, s.borderTop)
  if (s.borderRight !== undefined) yoga.setBorder(Edge.Right, s.borderRight)
  if (s.borderBottom !== undefined) yoga.setBorder(Edge.Bottom, s.borderBottom)
  if (s.borderLeft !== undefined) yoga.setBorder(Edge.Left, s.borderLeft)
}

function build(node: Node): YogaNode {
  const yoga = Yoga.Node.create(config)
  applyStyle(yoga, node.style)
  if (node.kind === "box") {
    node.children.forEach((child, i) => yoga.insertChild(build(child), i))
  } else if (node.kind === "text") {
    yoga.setMeasureFunc((width, widthMode) => {
      const maxWidth = widthMode === MeasureMode.Undefined ? Infinity : width
      const { width: w, height } = layoutText(node.spans, node.textStyle, maxWidth)
      return { width: w, height }
    })
  }
  return yoga
}

const insets = (get: (edge: Edge) => number): Insets => ({
  top: get(Edge.Top), right: get(Edge.Right), bottom: get(Edge.Bottom), left: get(Edge.Left),
})

function extract(node: Node, yoga: YogaNode, originX: number, originY: number): LayoutBox {
  const x = originX + yoga.getComputedLeft()
  const y = originY + yoga.getComputedTop()
  const width = yoga.getComputedWidth()
  const height = yoga.getComputedHeight()
  const padding = insets((e) => yoga.getComputedPadding(e))
  const border = insets((e) => yoga.getComputedBorder(e))
  const result: LayoutBox = { node, x, y, width, height, padding, border, children: [] }

  if (node.kind === "box") {
    result.children = node.children.map((child, i) => extract(child, yoga.getChild(i), x, y))
  } else if (node.kind === "text") {
    const contentWidth = width - padding.left - padding.right - border.left - border.right
    result.text = layoutText(node.spans, node.textStyle, contentWidth)
    alignText(result.text, contentWidth, node.textStyle.textAlign)
  }
  return result
}

export function computeLayout(root: Node, width = PAGE_WIDTH, height = PAGE_HEIGHT): LayoutBox {
  const yoga = build(root)
  yoga.setWidth(width)
  yoga.setHeight(height)
  yoga.calculateLayout(width, height)
  const result = extract(root, yoga, 0, 0)
  yoga.freeRecursive()
  return result
}
