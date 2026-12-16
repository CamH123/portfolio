import { box, text } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"
import { chapterIndexItem } from "./ChapterIndexItem"

const SPACING_UNIT = 4 / 5.2
const ink = (fontSize: number, extra: Partial<TextStyle> = {}): TextStyle => ({ fontSize, lineHeight: 1, color: colors.black, ...extra })

export function chapterIndex(def: Extract<PageDef, { type: "chapterIndex" }>): Node {
  const left = def.pageNumber % 2 === 1

  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", flexDirection: "column", padding: 7 * SPACING_UNIT },
      ...(def.showTitle ? [text(`${def.chapterNumber}  ${def.chapterName}`, ink(10), { marginBottom: 8 })] : []),
      box(
        { flexGrow: 1, flexDirection: "column", justifyContent: "space-around" },
        ...def.items.map(chapterIndexItem),
      ),
    ),
    box(
      { position: "absolute", bottom: 3, ...(left ? { left: 3 } : { right: 3 }) },
      text(String(def.pageNumber), ink(2.5)),
    ),
  )
}
