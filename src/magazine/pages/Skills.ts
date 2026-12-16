import { box, text, withAlpha } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"

const SPACING_UNIT = 4 / 5.2
const ink = (fontSize: number, extra: Partial<TextStyle> = {}): TextStyle => ({ fontSize, lineHeight: 1, color: colors.black, ...extra })

const SKILL_CATEGORIES = [
  { label: "Languages", items: ["Python", "Java", "TypeScript", "JavaScript", "Go", "C", "Haskell", "HTML/CSS", "SQL"] },
  { label: "Web Technologies", items: ["React", "Node", "Express", "Next", "FastAPI", "Springboot", "Tailwind CSS", "PostgreSQL", "SQL Server", "MongoDB"] },
  { label: "AI Systems", items: ["PyTorch", "TensorFlow", "Scikit-Learn", "OpenCV", "YOLO", "LangGraph", "Ollama", "Hugging Face"] },
  { label: "Tools & Cloud", items: ["Linux", "Git", "GitHub", "AWS", "Docker", "Postman", "Jira", "Figma", "Claude Code"] },
  { label: "Beyond Code", items: ["Making Balloon Animals", "LinkedIn Games", "Taking Long Walks", "Drinking Coffee"] },
]

export function skills(def: Extract<PageDef, { type: "skills" }>): Node {
  const left = def.pageNumber % 2 === 1

  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", flexDirection: "column", padding: 7 * SPACING_UNIT },
      text("04  skills", ink(10)),
      box(
        { marginTop: 8, flexDirection: "column", gap: 4 },
        ...SKILL_CATEGORIES.map(({ label, items }) =>
          box(
            {},
            text(label.toUpperCase(), ink(2.3, { color: withAlpha(colors.black, 0.6) })),
            text(items.join(", "), ink(3.1, { lineHeight: 1.375 }), { marginTop: 1 }),
          ),
        ),
      ),
    ),
    box(
      { position: "absolute", bottom: 3, ...(left ? { left: 3 } : { right: 3 }) },
      text(String(def.pageNumber), ink(2.5)),
    ),
  )
}
