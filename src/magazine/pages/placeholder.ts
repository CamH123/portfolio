import { box, text } from "../../layout/nodes"
import type { Node } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"

const LABEL_SIZE = 8

export function placeholder(def: PageDef): Node {
  const label = "pageNumber" in def ? `${def.type} ${def.pageNumber}` : def.type
  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, alignItems: "center", justifyContent: "center" },
    text(label, { fontSize: LABEL_SIZE, color: colors.black, textAlign: "center" }),
  )
}
