import { box, image, text, video, withAlpha } from "../layout/nodes"
import type { Node, Span, TextStyle } from "../layout/nodes"
import { colors } from "../theme"

export const CARD_WIDTH = 100
export const CARD_HEIGHT = (CARD_WIDTH * 9) / 16

const PAPER_URL = "/desk/paper(2).jpg"
const DIVIDER = withAlpha(colors.black, 0.7)
const DIVIDER_WIDTH = 0.1 // 1px at the opened card's size
const BODY: TextStyle = { fontSize: 1.35, lineHeight: 1.15, color: colors.black }
const HEADING: TextStyle = { fontSize: 1.65, lineHeight: 1, font: "serifBold", color: colors.black }
const ITEM_TITLE: TextStyle = { fontSize: 1.45, lineHeight: 1, font: "serifBold", color: colors.black }

export type ContactLink = { label: string; href: string }

export const CONTACT_LINKS: ContactLink[] = [
  { label: "Cameron.h.1732@gmail.com", href: "mailto:Cameron.h.1732@gmail.com" },
  { label: "github.com/CamH123", href: "https://github.com/CamH123" },
  { label: "linkedin.com/in/cameronh123", href: "https://linkedin.com/in/cameronh123" },
  { label: "resume.pdf", href: "/pages/contact/cameron_huang_resume.pdf" },
]

export const NAME = "Cameron Huang"
export const SUBTITLE = "Rice University · B.S. Computer Science and Minor in Data Science"

export type Experience = { title: string; date: string; description: string }

export const EXPERIENCE: Experience[] = [
  {
    title: "AT&T · Software Developer Intern",
    date: "Summer 2026",
    description:
      "Worked on modernizing the software behind AT&T’s cell-tower logistics systems. I focused on making a large legacy codebase faster, more reliable, and easier for engineers to build on.",
  },
  {
    title: "AbbVie · Software Developer Intern",
    date: "Summer 2025",
    description:
      "Built an AI-powered workflow to help medical affairs teams review content for regulatory compliance. I worked closely with the people using it to turn a manual review process into a faster, more intelligent one.",
  },
  {
    title: "AbbVie · Data Science Intern",
    date: "Summer 2024",
    description:
      "Analyzed infusion-pump data to understand how real devices behaved over time. I uncovered a dosing issue in an existing calculation and developed a fix that improved the pump’s delivery accuracy.",
  },
]

export type Project = { title: string; description: string; video?: string; image?: string }

export const PROJECTS: Project[] = [
  {
    title: "Pressurized Rover Intelligence Platform",
    description:
      "Developed an autonomous navigation and mission-planning system for a lunar rover. I led the navigation team, bringing together computer vision, path planning, and real-time rover data.",
    video: "/pages/projects/suits2026/auto_nav_demo.loop.mp4",
  },
  {
    title: "AR Spacesuit Interface",
    description:
      "Led a team building an augmented-reality interface for astronauts during lunar EVAs. We explored how navigation, telemetry, and mission information could be surfaced without distracting astronauts from the task in front of them.",
    video: "/pages/projects/suits2025/suits_2025_geo.mp4",
  },
  {
    title: "RL Pong Agent",
    description:
      "Trained an AI agent to learn Pong from experience, then dug into how it learned to play. I compared the model’s visual attention with human players to see whether they focused on the same parts of the game.",
    image: "/pages/projects/pong/saliency_grid.png",
  },
]

const header = (): Node =>
  box(
    {},
    box(
      { flexDirection: "column" },
      text(NAME, { fontSize: 2.7, lineHeight: 1, font: "serifBold", color: colors.black }),
      text(SUBTITLE, { fontSize: 1.4, lineHeight: 1.25, color: colors.black }, { marginTop: 0.5 }),
    ),
  )

const article = ({ title, date, description }: Experience): Node =>
  box(
    { flexDirection: "column" },
    box(
      { flexDirection: "row", alignItems: "center", justifyContent: "space-between", columnGap: 1 },
      text(title, ITEM_TITLE),
      text(date, { ...BODY, color: withAlpha(colors.black, 0.7) }, { flexShrink: 0 }),
    ),
    text(description, BODY, { marginTop: 0.45 }),
  )

// column widths come from flex-grow alone (like grid fr), so padding and border live on an inner box
const column = (grow: number, ...children: Node[]): Node =>
  box({ flexGrow: grow, flexBasis: 0, minWidth: 0, flexDirection: "row" }, box({ flexGrow: 1, flexDirection: "column" }, ...children))

const experience = (): Node =>
  box(
    { flexGrow: 1, flexBasis: 0, minWidth: 0, flexDirection: "row" },
    box(
      { flexGrow: 1, flexDirection: "column", paddingRight: 2.8, borderRight: DIVIDER_WIDTH, borderColor: DIVIDER },
      text("Experience", HEADING),
      box({ flexDirection: "column", marginTop: 1.8, rowGap: 1.6 }, ...EXPERIENCE.map(article)),
    ),
  )

const preview = ({ title, description, video: videoSrc, image: imageSrc }: Project, isLast: boolean): Node =>
  box(
    {
      flexDirection: "row",
      alignItems: "center",
      columnGap: 1.2,
      ...(isLast ? {} : { paddingBottom: 1, borderBottom: DIVIDER_WIDTH, borderColor: DIVIDER }),
    },
    box(
      { flexGrow: 1, flexBasis: 0, minWidth: 0, flexDirection: "column" },
      text(title, { fontSize: 1.4, lineHeight: 1.25, font: "serifBold", color: colors.black }),
      text(description, BODY, { marginTop: 0.45 }),
    ),
    box(
      { width: "25%", aspectRatio: 16 / 9, flexShrink: 0, overflow: "hidden", backgroundColor: colors.black },
      imageSrc
        ? image(imageSrc, "cover", { width: "100%", height: "100%" })
        : video(videoSrc!, "cover", { width: "100%", height: "100%" }),
    ),
  )

const projects = (): Node =>
  column(
    1.08,
    text("Projects", HEADING),
    box({ flexDirection: "column", marginTop: 1.8, rowGap: 1.2 }, ...PROJECTS.map((p, i) => preview(p, i === PROJECTS.length - 1))),
  )

const footer = (): Node => {
  const links = CONTACT_LINKS.flatMap<Node>(({ label, href }, i) => {
    const link = text([{ text: label, href } as Span], BODY_SNUG)
    return i === 0 ? [link] : [text("|", BODY_SNUG), link]
  })
  return box(
    { flexDirection: "column" },
    text("Contact", { fontSize: 1.5, lineHeight: 1, font: "serifBold", color: colors.black }),
    box({ flexDirection: "row", flexWrap: "wrap", alignItems: "flex-start", columnGap: 0.8, rowGap: 0.15, marginTop: 0.5 }, ...links),
  )
}

const BODY_SNUG: TextStyle = { fontSize: 1.35, lineHeight: 1.375, color: colors.black }

export function buildBusinessCard(): Node {
  return box(
    { width: "100%", height: "100%", overflow: "hidden" },
    image(PAPER_URL, "cover", { position: "absolute", top: 0, left: 0, width: "100%", height: "100%" }),
    box(
      { width: "100%", height: "100%", flexDirection: "column", justifyContent: "space-between", padding: 3 },
      header(),
      box({ flexDirection: "row", columnGap: 2.8 }, experience(), projects()),
      footer(),
    ),
  )
}
