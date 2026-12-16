import * as THREE from "three"
import type { Stage } from "../core/Stage"
import type { CameraRig } from "../scene/CameraRig"
import { loadFonts } from "../layout/fonts"
import { magazine } from "../state/magazine"
import type { Book } from "./Book"
import { pages } from "./content"
import { createPage, setPageAnisotropy, type Page } from "./PageRenderer"

const WINDOW_SPREADS = 2
const MAX_TEXTURE_HEIGHT = 2048
const RESOLUTION_TOLERANCE = 0.25 // re-render when the wanted height drifts this far from the rendered one
const ACTIVE_BEFORE = 1
const ACTIVE_AFTER = 2

type Entry = { page: Page; pixelHeight: number }

const spreadOf = (page: number) => Math.ceil(page / 2)

export class PageManager {
  private entries = new Map<number, Entry>()
  private pixelHeight = 0
  private ready = false
  private disposers: (() => void)[] = []
  private point = new THREE.Vector3()

  constructor(private stage: Stage, private book: Book, private rig: CameraRig) {
    setPageAnisotropy(stage.renderer.capabilities.getMaxAnisotropy())
    book.setLinkResolver((page, uv) => this.entries.get(page)?.page.hitTest(uv.x, uv.y) ?? null)
    this.disposers.push(
      rig.onLayout(() => this.sync()),
      magazine.subscribe(() => this.sync()),
      stage.onFrame(() => this.entries.forEach(({ page }) => page.update())),
    )
    loadFonts().then(() => {
      this.ready = true
      this.sync()
    })
  }

  dispose(): void {
    this.disposers.forEach((dispose) => dispose())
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
    if (!this.pixelHeight) return

    const { currentPage } = magazine.state
    const center = spreadOf(currentPage)
    const wanted = pages.map((_, index) => index).filter((index) => Math.abs(spreadOf(index) - center) <= WINDOW_SPREADS)
    const wantedSet = new Set(wanted)

    this.entries.forEach((_, index) => !wantedSet.has(index) && this.drop(index))
    wanted
      .sort((a, b) => Math.abs(a - currentPage) - Math.abs(b - currentPage))
      .forEach((index) => this.ensure(index))

    this.entries.forEach(({ page }, index) => page.setActive(index >= currentPage - ACTIVE_BEFORE && index <= currentPage + ACTIVE_AFTER))
  }

  private ensure(index: number): void {
    const existing = this.entries.get(index)
    const drift = existing ? Math.abs(this.pixelHeight / existing.pixelHeight - 1) : Infinity
    if (drift <= RESOLUTION_TOLERANCE) return
    const page = createPage(pages[index], this.pixelHeight)
    this.book.setPageTexture(index, page.texture)
    existing?.page.dispose()
    this.entries.set(index, { page, pixelHeight: this.pixelHeight })
  }

  private drop(index: number): void {
    this.book.setPageTexture(index, null)
    this.entries.get(index)?.page.dispose()
    this.entries.delete(index)
  }
}
