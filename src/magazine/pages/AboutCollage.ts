import { box, image } from "../../layout/nodes"
import type { Node } from "../../layout/nodes"
import { colors } from "../../theme"
import type { PageDef } from "../types"
import { aboutPageNumber } from "./AboutPageNumber"

const photo = (file: string, width: number, height: number): Node =>
  image(`/pages/about/${file}`, "cover", { width: "100%", aspectRatio: width / height })

const columns: { grow: number; photos: Node[] }[] = [
  {
    grow: 145,
    photos: [
      photo("1_1.web.jpg", 1536, 2048),
      photo("1_2.web.jpg", 2048, 1536),
      photo("1_3.jpg", 1332, 996),
      photo("1_4.web.jpg", 4284, 5712),
    ],
  },
  {
    grow: 225,
    photos: [
      photo("2_1.web.jpg", 2048, 1536),
      photo("2_2.web.jpg", 1536, 2048),
      photo("2_3.web.jpg", 4032, 3024),
    ],
  },
  {
    grow: 169,
    photos: [
      photo("3_1.web.jpg", 4032, 3024),
      photo("3_2.web.jpg", 2048, 1536),
      photo("3_3.web.jpg", 3024, 4032),
      photo("3_4.web.jpg", 4032, 3024),
    ],
  },
]

export function aboutCollage(def: Extract<PageDef, { type: "aboutCollage" }>): Node {
  return box(
    { width: "100%", height: "100%", backgroundColor: colors.white, overflow: "hidden" },
    box(
      { width: "100%", height: "100%", alignItems: "center", justifyContent: "center", padding: 5.38 },
      box(
        { width: "100%", height: "93%", flexDirection: "row", columnGap: 2 },
        ...columns.map(({ grow, photos }) =>
          box(
            { flexGrow: grow, flexBasis: 0, flexDirection: "column", justifyContent: "space-between" },
            ...photos,
          ),
        ),
      ),
    ),
    aboutPageNumber(def.pageNumber),
  )
}
