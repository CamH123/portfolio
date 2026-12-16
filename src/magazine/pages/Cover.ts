import { box, image, text, withAlpha } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"

const light = (fontSize: number, extra: Partial<TextStyle> = {}): TextStyle => ({
  fontSize, lineHeight: 1, color: colors.white, shadow: { color: "rgba(0, 0, 0, 0.6)", blur: 0.2, offsetY: 0.2 }, ...extra,
})
const NAME = light(10)
const SECTION = light(2.6)
const SECTIONS = ["About", "Experience", "Projects", "Skills", "Contact"]

export function cover(): Node {
  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    image("/pages/cover/suits1.jpg", "cover", { position: "absolute", top: 0, right: 0, bottom: 0, left: 0 }),
    box({ position: "absolute", top: 0, right: 0, bottom: 0, left: 0, backgroundColor: withAlpha("#000000", 0.1) }),
    box({ position: "absolute", left: 3.25, top: "2.5%", height: "95%", width: 0.385, borderLeft: 0.3, borderColor: "#4E4E4E" }),
    box(
      { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, marginLeft: 2, padding: 3.85 },
      box(
        { width: "100%", height: "100%", justifyContent: "space-between" },
        box(
          { alignSelf: "flex-start" },
          text("Cameron", NAME),
          text("Huang", NAME, { marginLeft: 0.7 }),
        ),
        box(
          { flexDirection: "row", width: "100%", alignItems: "flex-end", justifyContent: "space-between" },
          box(
            {},
            ...SECTIONS.map((name, i) => text(`0${i + 1}    ${name}`, SECTION)),
          ),
          text("THE DEVELOPER ISSUE", light(3.4, { textAlign: "right" })),
        ),
      ),
    ),
  )
}
