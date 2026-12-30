import * as THREE from "three"
import type { Stage } from "../core/Stage"
import type { CameraRig } from "../scene/CameraRig"
import { loadFonts } from "../layout/fonts"
import { magazine } from "../state/magazine"
import type { Book } from "./Book"
import { pages } from "./content"
import { createPage, setFrameRequester, setPageAnisotropy, type Page } from "./PageRenderer"

const WINDOW_SPREADS = 2
const MAX_TEXTURE_HEIGHT = 2048
const RESOLUTION_TOLERANCE = 0.25 // re-render when the wanted height drifts this far from the rendered one
const IDLE_TIMEOUT_MS = 500

type Entry = { page: Page; pixelHeight: number }

const spreadOf = (page: number) => Math.ceil(page / 2)
const pagesOfSpread = (spread: number) => [2 * spread - 1, 2 * spread].filter((index) => index >= 0 && index < pages.length)

const scheduleIdle: (task: () => void) => number = window.requestIdleCallback
  ? (task) => window.requestIdleCallback(task, { timeout: IDLE_TIMEOUT_MS })
  : (task) => window.setTimeout(task)
const cancelIdle: (handle: number) => void = window.cancelIdleCallback
  ? (handle) => window.cancelIdleCallback(handle)
  : (handle) => window.clearTimeout(handle)

export class PageManager {
  private entries = new Map<number, Entry>()
  private pixelHeight = 0
  private ready = false
  private idle: number | null = null
  private disposers: (() => void)[] = []
  private point = new THREE.Vector3()

  constructor(private stage: Stage, private book: Book, private rig: CameraRig) {
    setPageAnisotropy(stage.renderer.capabilities.getMaxAnisotropy())
    setFrameRequester(() => stage.invalidate())
    book.setLinkResolver((page, uv) => this.entries.get(page)?.page.hitTest(uv.x, uv.y) ?? null)
    // every flip except a drag passes through here, so its destination is drawn before the animation starts
    const step = () => (magazine.state.isSinglePage ? 1 : 2)
    magazine.setDriver({
      flip: (page) => { this.prepare(page); book.flip(page) },
      flipNext: () => { this.prepare(magazine.state.currentPage + step()); book.flipNext() },
      flipPrev: () => { this.prepare(magazine.state.currentPage - step()); book.flipPrev() },
    })
    this.disposers.push(
      rig.onLayout(() => this.sync()),
      magazine.subscribe(() => this.sync()),
    )
    loadFonts().then(() => {
      this.ready = true
      this.sync()
    })
  }

  dispose(): void {
    this.disposers.forEach((dispose) => dispose())
    if (this.idle !== null) cancelIdle(this.idle)
    this.entries.forEach((_, index) => this.drop(index))
  }

  // on-screen height of a page in device pixels, from projecting its depth span on the desk
  private measurePixelHeight(): number {
    const { height } = this.book.pageSize
    if (!height) return 0
    const { camera, renderer } = this.stage
    const { center } = this.rig.layout.book
    camera.updateMatrixWorld()
    const project = (z: number) => this.point.set(center.x, 0, z).project(camera).y
    const ndcSpan = Math.abs(project(center.z + height / 2) - project(center.z - height / 2))
    const cssPixels = (ndcSpan / 2) * renderer.domElement.clientHeight
    return Math.min(cssPixels * renderer.getPixelRatio(), MAX_TEXTURE_HEIGHT)
  }

  private sync(): void {
    if (!this.ready) return
    this.pixelHeight = this.measurePixelHeight()
    if (!this.pixelHeight || magazine.state.isFlipping) return
    this.prepare(magazine.state.currentPage)
    this.schedule()
  }

  // builds whatever is missing of a spread right away
  private prepare(page: number): void {
    if (!this.ready || !this.pixelHeight || magazine.state.isFlipping) return
    pagesOfSpread(spreadOf(page)).forEach((index) => !this.entries.has(index) && this.build(index))
  }

  // the spreads around the current one, nearest first, then the nav destinations so jumps land on finished pages
  private wanted(): number[] {
    const { currentPage } = magazine.state
    const center = spreadOf(currentPage)
    const nearby = pages
      .map((_, index) => index)
      .filter((index) => Math.abs(spreadOf(index) - center) <= WINDOW_SPREADS)
      .sort((a, b) => Math.abs(a - currentPage) - Math.abs(b - currentPage))
    const destinations = Object.values(magazine.sections).flatMap(({ start }) => pagesOfSpread(spreadOf(start)))
    return [...new Set([...nearby, ...destinations])]
  }

  private schedule(): void {
    this.idle ??= scheduleIdle(this.buildNext)
  }

  // one page per idle slice, never while a page is in the air
  private buildNext = (): void => {
    this.idle = null
    if (magazine.state.isFlipping) return
    const wanted = this.wanted()
    this.entries.forEach((_, index) => !wanted.includes(index) && this.drop(index))
    const next = wanted.find((index) => this.isStale(index))
    if (next === undefined) return
    this.build(next)
    this.schedule()
  }

  private isStale(index: number): boolean {
    const entry = this.entries.get(index)
    return !entry || Math.abs(this.pixelHeight / entry.pixelHeight - 1) > RESOLUTION_TOLERANCE
  }

  private build(index: number): void {
    const existing = this.entries.get(index)
    const page = createPage(pages[index], this.pixelHeight)
    this.stage.renderer.initTexture(page.texture) // upload now rather than on the first frame of a flip
    this.book.setPageTexture(index, page.texture)
    existing?.page.dispose()
    this.entries.set(index, { page, pixelHeight: this.pixelHeight })
    if (spreadOf(index) === spreadOf(magazine.state.currentPage)) this.stage.invalidate()
  }

  private drop(index: number): void {
    this.book.setPageTexture(index, null)
    this.entries.get(index)?.page.dispose()
    this.entries.delete(index)
  }
}
