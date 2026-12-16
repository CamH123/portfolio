import { box, text } from "../../layout/nodes"
import type { Node } from "../../layout/nodes"
import { colors } from "../../theme"

export function aboutPageNumber(pageNumber: number): Node {
  const isLeftPage = pageNumber % 2 === 1
  return box(
    { position: "absolute", bottom: 3, ...(isLeftPage ? { left: 3 } : { right: 3 }) },
    text(String(pageNumber), { fontSize: 2.5, lineHeight: 1, color: colors.black }),
  )
}
