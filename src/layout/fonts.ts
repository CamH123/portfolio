import { FONTS } from "../core/assets"
import type { TextStyle } from "./nodes"

type FontKey = NonNullable<TextStyle["font"]>

const FAMILIES: Record<FontKey, string> = { serif: "MagSerif", serifBold: "MagSerifBold", note: "MagNote" }

let loading: Promise<void> | null = null

export function loadFonts(): Promise<void> {
  loading ??= Promise.all(
    (Object.keys(FAMILIES) as FontKey[]).map(async (key) => {
      const face = new FontFace(FAMILIES[key], `url(${FONTS[key]})`)
      document.fonts.add(await face.load())
    }),
  ).then(() => document.fonts.ready).then(() => undefined)
  return loading
}

export function cssFont(font: FontKey, sizePx: number, italic: boolean): string {
  return `${italic ? "italic " : ""}${sizePx}px "${FAMILIES[font]}", serif`
}
