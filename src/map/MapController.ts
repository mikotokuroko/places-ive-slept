import type { Place, Point } from '../domain/atlas.ts'
import { arrangeLabels, cameraFor, interpolate } from './framing.ts'
import type { Frame, Label, Size, Rect } from './framing.ts'
import { drawCompass } from './MapPainter.ts'
import { hanFace } from './scale.ts'
import type { MapPainter } from './MapPainter.ts'

export interface Scene {
  area: Place
  selected?: string
  hover?: string
}

export interface Placement {
  labels: Label[]
  scale: number
}

/** Retains one canvas through drill-in, interruptions, resize and reverse navigation. */
export class MapController {
  private canvas: HTMLCanvasElement
  private ctx: CanvasRenderingContext2D
  private painter: MapPainter
  private placeLabels: (placement: Placement) => void
  private observer: ResizeObserver
  private motion = window.matchMedia('(prefers-reduced-motion: reduce)')
  private viewport: Size = { width: 0, height: 0 }
  private fullViewport: Size = { width: 0, height: 0 }
  private frame?: Frame
  private scene?: Scene
  private raf = 0
  private destroyed = false

  constructor(canvas: HTMLCanvasElement, painter: MapPainter, onLabels: (placement: Placement) => void) {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })!
    this.painter = painter
    this.placeLabels = onLabels
    this.observer = new ResizeObserver(this.resize)
    this.observer.observe(canvas)
    this.motion.addEventListener('change',this.resize)
    this.resize()
    painter.ready.then(this.refresh)
    // The first canvas draw can precede a WOFF2 load, especially after a locale change.
    document.fonts.load('500 16px "'+hanFace(painter.words.language)+'"',painter.words.name(painter.atlas.root))
      .then(()=>document.fonts.ready).then(this.refresh).catch(this.refresh)
  }

  private resize = () => {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight
    if (!width || !height || this.destroyed) return
    const ratio = Math.min(2,window.devicePixelRatio || 1)
    const bottom = parseFloat(getComputedStyle(this.canvas).getPropertyValue('--foot-room')) || 0
    this.fullViewport = { width, height }
    this.viewport = { width, height:height-bottom }
    this.canvas.width = Math.round(width * ratio)
    this.canvas.height = Math.round(height * ratio)
    this.ctx.setTransform(ratio,0,0,ratio,0,0)
    this.finish()
  }

  private refresh = () => {
    if (!this.destroyed && this.raf === 0) this.finish()
  }

  private framing(area: Place): Frame {
    const {width,height} = this.viewport
    if (!area.parentId) return cameraFor(this.painter.atlas,area,this.viewport)
    const map = this.canvas.parentElement?.parentElement
    const foot = map?.querySelector<HTMLElement>('.map-foot')
    const roomBelow = foot ? Math.max(0,height-foot.offsetTop+10) : 0
    const bottom = Math.max(0,roomBelow - Math.min(width,height)*0.06)
    const frame = cameraFor(this.painter.atlas,area,{width,height:height-bottom})
    if (width<480 && height>260) frame.y += 7
    return frame
  }

  private reservations(area: Place): Rect[] {
    const { width, height } = this.viewport
    const small = width < 570 || height < 390
    const exclusions: Rect[] = []
    if (!small) exclusions.push({x:width-98,y:0,width:98,height:110})
    const back = this.canvas.parentElement?.querySelector<HTMLElement>('.back')
    if (area.parentId && back) exclusions.push({
      x:0, y:0, width:back.offsetLeft+back.offsetWidth+7, height:back.offsetTop+back.offsetHeight+7,
    })
    return exclusions
  }

  private draw(frame: Frame, area: Place, opacity: number, selected?: string) {
    this.frame = frame
    this.painter.background(this.ctx,area,frame,this.fullViewport,this.raf ? undefined : this.scene?.hover,selected)
    const labels = arrangeLabels(this.painter.atlas,this.painter.store,area,frame,this.viewport,
      selected,this.reservations(area),this.painter.words.name)
    this.painter.labels(this.ctx,labels,this.viewport,opacity)
    if (this.viewport.width >= 570 && this.viewport.height >= 390) {
      drawCompass(this.ctx,this.viewport.width - 54,65,0.93,this.painter.theme)
    }
    return labels
  }

  private finish() {
    cancelAnimationFrame(this.raf)
    this.raf = 0
    if (!this.scene || this.destroyed || !this.viewport.width) return
    const { area, selected } = this.scene
    const frame = this.framing(area)
    const labels = this.draw(frame,area,1,selected)
    this.canvas.dataset.moving = 'false'
    this.placeLabels({ labels, scale: frame.k })
  }

  update(scene: Scene) {
    const old = this.scene
    this.scene = scene
    if (this.raf && scene.area === old?.area) return
    if (!old || !this.frame || old.area === scene.area || this.motion.matches) {
      this.finish()
      return
    }
    cancelAnimationFrame(this.raf)
    const from = this.frame
    const target = this.framing(scene.area)
    const start = performance.now()
    const duration = target.k > from.k ? 550 : 455
    this.canvas.dataset.moving = 'true'
    this.placeLabels({labels:[],scale:target.k})
    const animate = (now: number) => {
      const t = Math.min(1, Math.max(0,(now-start) / duration))
      if (t >= 1 || this.motion.matches) return this.finish()
      // A continuous, zero-overshoot curve makes both endpoints stationary.
      const eased = t*t*(3-2*t)
      const frame = interpolate(from,target,eased)
      const incoming = t > 0.32
      const area = incoming ? scene.area : old.area
      const opacity = incoming ? Math.max(0,(t-0.58)/0.42) : Math.max(0,1-t/0.22)
      this.draw(frame,area,opacity,incoming ? this.scene?.selected : old.selected)
      this.raf = requestAnimationFrame(animate)
    }
    this.raf = requestAnimationFrame(animate)
  }

  hit(point: Point) {
    if (this.raf || !this.scene || !this.frame) return undefined
    return this.painter.at(this.ctx,this.scene.area,this.frame,point)
  }

  destroy() {
    this.destroyed = true
    this.motion.removeEventListener('change',this.resize)
    this.observer.disconnect()
    cancelAnimationFrame(this.raf)
  }
}
