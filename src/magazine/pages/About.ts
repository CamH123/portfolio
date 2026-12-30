import { box, image, text } from "../../layout/nodes"
import type { Node, TextStyle } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"
import { aboutPageNumber } from "./AboutPageNumber"

const BIO = `Hello! My name is Cameron, and I'm a student at Rice University studying computer science with a minor in data science. Over the past few years, I’ve found myself drawn to building scalable systems that use AI and real-world data to solve meaningful problems. That interest has taken me across a pretty wide range of work, from large-scale logistics platforms at AT&T to AI automation tools and database systems for medical devices at AbbVie. What I enjoy the most about software development is the process behind it: talking to people, understanding their pain points, and learning whatever new technologies I need to turn those problems into something useful. It works out well since I'm always looking for an excuse to learn something new, whether that's a new coding framework or how to cook a beef wellington without setting off the smoke alarm (sorry Gordon Ramsay). Outside of coding, I'm usually making matcha, hunting for a new coffee shop, or planning a camping trip with friends.`

const BODY: TextStyle = { fontSize: 2.6, lineHeight: 1.375, color: colors.black }
const GROUP_PHOTO = { src: "/pages/about/group.web.jpg", aspectRatio: 4032 / 3024 }

export function about(def: Extract<PageDef, { type: "about" }>): Node {
  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", flexDirection: "column", padding: 5.38 },
      box({}, text("01  about", { fontSize: 10, lineHeight: 1, color: colors.black })),
      box(
        { marginTop: 8, flexGrow: 1, flexDirection: "column", justifyContent: "flex-end" },
        box(
          { flexDirection: "row", justifyContent: "flex-end", paddingRight: 3 },
          box(
            { width: "70%" },
            image(GROUP_PHOTO.src, "cover", { width: "100%", aspectRatio: GROUP_PHOTO.aspectRatio }),
          ),
        ),
        box(
          { marginTop: 4, marginBottom: 9 },
          text(BIO, BODY),
        ),
      ),
    ),
    aboutPageNumber(def.pageNumber),
  )
}
