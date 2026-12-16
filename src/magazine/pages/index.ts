import type { Node } from "../../layout/nodes"
import type { PageDef } from "../types"
import { cover } from "./Cover"
import { backCover } from "./BackCover"
import { about } from "./About"
import { aboutCollage } from "./AboutCollage"
import { chapterIndex } from "./ChapterIndex"
import { narrative } from "./Narrative"
import { media } from "./Media"
import { skills } from "./Skills"
import { contact } from "./Contact"

type Builders = { [K in PageDef["type"]]: (def: Extract<PageDef, { type: K }>) => Node }

const builders: Builders = {
  cover,
  backCover,
  about,
  aboutCollage,
  chapterIndex,
  narrative,
  media,
  skills,
  contact,
}

export function buildPage(def: PageDef): Node {
  return (builders[def.type] as (def: PageDef) => Node)(def)
}
