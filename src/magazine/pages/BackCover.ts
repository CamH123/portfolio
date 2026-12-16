import { box, text, withAlpha } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"

const TEXT: TextStyle = { fontSize: 3, lineHeight: 1, color: colors.white }

export function backCover(_def: Extract<PageDef, { type: "backCover" }>): Node {
  return box(
    { width: "100%", height: "100%", backgroundColor: colors.black, overflow: "hidden" },
    text("The End", { ...TEXT, fontSize: 10 }, { position: "absolute", top: "25%", left: "15%" }),
    text("Thanks for visiting!", TEXT, { position: "absolute", top: "60%", left: "60%" }),
    text(
      "UI inspired by Kinfolk Magazine - Designed in Figma - Coded with Claude's help",
      { ...TEXT, fontSize: 2.3, color: withAlpha(colors.white, 0.7) },
      { position: "absolute", top: "95%", left: "5%" },
    ),
  )
}
