import { box, text, withAlpha } from "../../layout/nodes"
import type { Node, Span, Style, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"

const PAGE_PADDING = 5.38
const LABEL: TextStyle = { fontSize: 2.3, lineHeight: 1, color: withAlpha(colors.black, 0.6) }
const VALUE: TextStyle = { fontSize: 3.1, lineHeight: 1, color: colors.black }
const CENTRAL_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Chicago",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
})

const formatCentralTime = (date: Date) => CENTRAL_TIME.format(date).toLowerCase().replace(" ", "")

const link = (label: string, href: string, style: Style = {}, textStyle: TextStyle = VALUE): Node =>
  text([{ text: label, href }], { ...textStyle, textAlign: "right" }, style)

const value = (label: string, style: Style = {}): Node =>
  text(label, { ...VALUE, textAlign: "right" }, style)

const label = (name: string): Node => text(name, { ...LABEL, textAlign: "right" })

export function contact(def: Extract<PageDef, { type: "contact" }>): Node {
  const onLeft = def.pageNumber % 2 === 1

  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", flexDirection: "column", padding: PAGE_PADDING },
      text("contact  05", { fontSize: 10, lineHeight: 1, color: colors.black, textAlign: "right" }),
      box(
        { marginTop: 6, flexDirection: "column", alignItems: "flex-end", gap: 4 },
        box(
          { alignItems: "flex-end" },
          label("EMAIL"),
          link("Cameron.h.1732@gmail.com", "mailto:Cameron.h.1732@gmail.com", { marginTop: 1 }),
        ),
        box(
          { alignItems: "flex-end" },
          label("ELSEWHERE"),
          link("linkedin.com/in/cameronh123", "https://linkedin.com/in/cameronh123", { marginTop: 1 }, { ...VALUE, lineHeight: 1 }),
          link("github.com/CamH123", "https://github.com/CamH123", { marginTop: 0.6 }, { ...VALUE, lineHeight: 1 }),
          link("resume.pdf", "/pages/contact/cameron_huang_resume.pdf", { marginTop: 0.6 }, { ...VALUE, lineHeight: 1 }),
        ),
        box(
          { alignItems: "flex-end" },
          label("BASED IN"),
          value("Chicago, IL & Houston, TX", { marginTop: 1 }),
          value(`my time: ${formatCentralTime(new Date())} (CT)`, { marginTop: 0.6 }),
        ),
      ),
      text("feel free to reach out!", { ...VALUE, textAlign: "right" }, { marginTop: "auto", marginBottom: 3 }),
    ),
    text(String(def.pageNumber), { fontSize: 2.5, lineHeight: 1, color: colors.black }, {
      position: "absolute",
      bottom: 3,
      ...(onLeft ? { left: 3 } : { right: 3 }),
    }),
  )
}
