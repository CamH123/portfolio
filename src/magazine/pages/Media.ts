import { box, image, text, video } from "../../layout/nodes"
import type { Node, Span, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { MediaItem, PageDef } from "../types"

const PAGE_PADDING = 5.4
const ROW_COUNT = 3
const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"]

const ink = (fontSize: number, extra: Partial<TextStyle> = {}): TextStyle => ({
  fontSize, lineHeight: 1, color: colors.black, ...extra,
})
const ITEM_CAPTION = ink(2.6, { textAlign: "center" })
const LINKS = ink(2.2, { textAlign: "center" })
const PAGE_NUMBER = ink(2.5)

function thumbnail(src: string): Node {
  const style = { width: "50%", aspectRatio: 1.5 } as const
  const isVideo = VIDEO_EXTENSIONS.some((ext) => src.toLowerCase().endsWith(ext))
  return isVideo ? video(src, "contain", style) : image(src, "contain", style)
}

function row(item: MediaItem | undefined, mirrored: boolean): Node {
  const rowStyle = { flexGrow: 1, flexBasis: 0, flexDirection: "row", alignItems: "center", columnGap: 4 } as const
  if (!item) return box(rowStyle)
  const caption = text(item.caption, ITEM_CAPTION, { width: "40%" })
  const thumb = thumbnail(item.image)
  return box(rowStyle, ...(mirrored ? [caption, thumb] : [thumb, caption]))
}

function linkSpans(links: NonNullable<Extract<PageDef, { type: "media" }>["links"]>): Span[] {
  return [
    { text: "Links:", underline: true },
    { text: " " },
    ...links.flatMap((link, i) => [
      { text: link.label, href: link.href },
      ...(i < links.length - 1 ? [{ text: " | " }] : []),
    ]),
  ]
}

export function media(def: Extract<PageDef, { type: "media" }>): Node {
  const { items, links } = def
  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", padding: PAGE_PADDING },
      box(
        { flexGrow: 1, flexBasis: 0 },
        ...Array.from({ length: Math.max(ROW_COUNT, items.length) }, (_, i) => row(items[i], i === 1)),
      ),
      ...(links && links.length > 0 ? [text(linkSpans(links), LINKS, { marginTop: 3 })] : []),
    ),
    box(
      { position: "absolute", bottom: 3, ...(def.pageNumber % 2 === 1 ? { left: 3 } : { right: 3 }) },
      text(String(def.pageNumber), PAGE_NUMBER),
    ),
  )
}
