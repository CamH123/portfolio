import { box, image, text } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { ProjectItemData } from "../types"

const ink = (fontSize: number, extra: Partial<TextStyle> = {}): TextStyle => ({ fontSize, lineHeight: 1, color: colors.black, ...extra })
const FILL = { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 } as const

export function chapterIndexItem(item: ProjectItemData): Node {
  const fit = item.image.endsWith(".still.jpg") ? "contain" : "cover"

  return box(
    { width: "100%", flexDirection: "row" },
    box({ width: "15%", paddingTop: 1 }, text(item.pageRange, ink(2.6, { textAlign: "center" }))),
    box(
      { flexGrow: 1, flexDirection: "column", alignItems: "center" },
      box({ width: "50%", aspectRatio: 1.5 }, image(item.image, fit, FILL)),
      text(item.title, ink(3.2), { marginTop: 1.5 }),
      text(item.subtitle, ink(2.3, { italic: true }), { marginTop: 0.5 }),
    ),
  )
}
