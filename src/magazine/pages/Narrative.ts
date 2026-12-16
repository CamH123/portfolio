import { box, image, text, video } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"

const PAGE_PADDING = 5.4
const VIDEO_EXTENSIONS = [".mp4", ".webm", ".mov"]
const CONTAIN_MEDIA = ["/pong_late.loop.mp4", "/ssp_vid.mp4"]

const ink = (fontSize: number, lineHeight: number, extra: Partial<TextStyle> = {}): TextStyle => ({
  fontSize, lineHeight, color: colors.black, ...extra,
})
const TITLE = ink(8, 1.25, { textAlign: "center" })
const TIME = ink(3, 1.25, { textAlign: "center" })
const CAPTION = ink(2.2, 1, { textAlign: "center" })
const DESCRIPTION = ink(2.4, 1.375)
const PAGE_NUMBER = ink(2.5, 1)

export function narrative(def: Extract<PageDef, { type: "narrative" }>): Node {
  const { title, time, image: src, caption, description } = def.data
  const isVideo = VIDEO_EXTENSIONS.some((ext) => src.toLowerCase().endsWith(ext))
  const fit = CONTAIN_MEDIA.some((name) => src.endsWith(name)) ? "contain" : "cover"
  const mediaStyle = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const

  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", padding: PAGE_PADDING },
      text(title, TITLE),
      ...(time ? [text(time, TIME)] : []),
      box(
        { marginTop: 6, width: "75%", aspectRatio: 1.5, alignSelf: "center" },
        isVideo ? video(src, fit, mediaStyle) : image(src, fit, mediaStyle),
      ),
      text(caption, CAPTION, { marginTop: 2 }),
      text(description, DESCRIPTION, { marginTop: 4 }),
    ),
    box(
      { position: "absolute", bottom: 3, ...(def.pageNumber % 2 === 1 ? { left: 3 } : { right: 3 }) },
      text(String(def.pageNumber), PAGE_NUMBER),
    ),
  )
}
