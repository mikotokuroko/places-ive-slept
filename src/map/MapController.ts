import type { Place, Point } from '../domain/atlas.ts'
import { arrangeLabels, cameraFor, displayBounds, interpolate, screen } from './framing.ts'
import type { Frame, Label, Size, Rect } from './framing.ts'
import { MapZoom } from './MapZoom.ts'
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
  zoom?: number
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
  private dotTargets = new Set<string>()
  private cameras: Map<string,MapZoom>
  private scene?: Scene
  private raf = 0
  private destroyed = false

  constructor(canvas: HTMLCanvasElement, painter: MapPainter, onLabels: (placement: Placement) => void,
    cameras = new Map<string,MapZoom>()) {
    this.cameras = cameras
    this.canvas = canvas
    this.ctx = canvas.getContext('2d', { alpha: false })!
    this.painter = painter
    this.placeLabels = onLabels
    this.observer = new ResizeObserver(this.syncSize)
    this.observer.observe(canvas)
    this.motion.addEventListener('change',this.resize)
    this.resize()
    painter.ready.then(this.refresh)
    // The first canvas draw can precede a WOFF2 load, especially after a locale change.
    document.fonts.load('500 16px "'+hanFace(painter.words.language)+'"',painter.words.name(painter.atlas.root))
      .then(()=>document.fonts.ready).then(this.refresh).catch(this.refresh)
  }

  syncSize = () => {
    if (this.canvas.clientWidth!==this.fullViewport.width || this.canvas.clientHeight!==this.fullViewport.height) {
      this.resize()
    }
  }

  private resize = () => {
    const width = this.canvas.clientWidth, height = this.canvas.clientHeight
    if (!width || !height || this.destroyed) return
    const ratio = Math.min(2,window.devicePixelRatio || 1)
    const bottom = parseFloat(getComputedStyle(this.canvas).getPropertyValue('--foot-room')) || 0
    this.fullViewport = { width, height }
    // During a pull, only the backing canvas extends below the sheet.
    const visible=Math.min(height,this.canvas.parentElement?.clientHeight || height)
    this.viewport = { width, height:visible-bottom }
    this.canvas.width = Math.round(width * ratio)
    this.canvas.height = Math.round(height * ratio)
    this.ctx.setTransform(ratio,0,0,ratio,0,0)
    this.finish()
  }

  private refresh = () => {
    if (!this.destroyed && this.raf === 0) this.finish()
  }

  private framing(area: Place) {
    const frame = this.fit(area)
    const initial = this.painter.atlas.definition.openingBounds
    if (!area.parentId && this.painter.journal?.connections().length && !this.cameras.has(area.id)) {
      this.fitOnNextDraw(area.id)
    }
    if (!area.parentId && initial && !this.cameras.has(area.id)) {
      const [l,t,r,b] = initial
      const {width,height} = this.viewport
      const factor = Math.max(width/(r-l),height/(b-t))/frame.k
      const camera = new MapZoom(96)
      const dx = width/2 - (frame.x+(l+r)/2*frame.k)
      const dy = height/2 - (frame.y+(t+b)/2*frame.k)
      camera.adjust(this.viewport,factor,undefined,[dx*factor,dy*factor])
      this.cameras.set(area.id,camera)
    }
    const camera = this.cameras.get(area.id)
    if (!camera) return frame
    if (!area.parentId && area.viewBounds) {
      const bounds = displayBounds(this.painter.atlas,area,this.painter.store)
      const visible = this.canvas.parentElement?.clientHeight || this.fullViewport.height
      return camera.within(frame,this.viewport,bounds,{width:this.fullViewport.width,height:visible})
    }
    return camera.apply(frame,this.viewport)
  }

  private fit(area: Place): Frame {
    const {width,height} = this.viewport
    if (!area.parentId) {
      const {atlas,store} = this.painter
      const fit = cameraFor(atlas,area,this.viewport,store)
      const tools = this.canvas.parentElement?.querySelector<HTMLElement>('.map-zoom')
      if (!tools?.offsetWidth || width >= 570 || this.canvas.parentElement?.querySelector<HTMLElement>('.zoom-toggle')?.offsetWidth) return fit
      // Keep the full projection clear of the floating toolbar at Fit. A short
      // screen may only need a small translation, with no change to scale.
      const [left,,right,bottom] = displayBounds(atlas,area,store)
      const limit = tools.offsetLeft - 6
      const shift = Math.max(0,fit.x + right*fit.k - limit)
      if (!shift || fit.y + bottom*fit.k < tools.offsetTop - 4) return fit
      if (fit.x + left*fit.k - shift > 8) return {...fit,x:fit.x-shift}
      return cameraFor(atlas,area,{width:limit + 8,height},store)
    }
    const map = this.canvas.parentElement?.parentElement
    const foot = map?.querySelector<HTMLElement>('.map-foot')
    const roomBelow = foot ? Math.max(0,height-foot.offsetTop+10) : 0
    const bottom = Math.max(0,roomBelow - Math.min(width,height)*0.06)
    const frame = cameraFor(this.painter.atlas,area,{width,height:height-bottom})
    if (width<480 && height>260) frame.y += 7
    if (area.composite) {
      const panel = this.canvas.parentElement
      const tools = panel?.querySelector<HTMLElement>('.map-zoom')
      const back = panel?.querySelector<HTMLElement>('.back')
      const right = panel?.querySelector<HTMLElement>('.zoom-toggle')?.offsetWidth ? 0 : (tools?.offsetWidth ?? 0) + 3
      const top = (back?.offsetHeight ?? 0) + 5
      const inset = cameraFor(this.painter.atlas,area,{width:width-right,height:height-bottom-top})
      inset.y += top
      return inset
    }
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
    for (const tools of this.canvas.parentElement?.querySelectorAll<HTMLElement>('.map-zoom,.zoom-toggle') ?? []) {
      if (tools.offsetWidth) exclusions.push({
        x:tools.offsetLeft-3, y:tools.offsetTop-3, width:tools.offsetWidth+6, height:tools.offsetHeight+6,
      })
    }
    const foot = this.canvas.parentElement?.parentElement?.querySelector<HTMLElement>('.map-foot')
    if (foot && this.painter.atlas.definition.layout === 'global') {
      for (const item of foot.querySelectorAll<HTMLElement>('.legend,.map-info')) {
        if (!item.offsetWidth) continue
        exclusions.push({x:foot.offsetLeft+item.offsetLeft-4,y:foot.offsetTop+item.offsetTop-4,
          width:item.offsetWidth+8,height:item.offsetHeight+8})
      }
    }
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
    this.dotTargets = new Set(labels.filter(l=>l.dot).map(l=>l.place.id))
    this.canvas.dataset.moving = 'false'
    this.placeLabels({ labels, scale: frame.k, zoom:this.cameras.get(area.id)?.factor ?? 1 })
  }

  update(scene: Scene) {
    const old = this.scene
    this.scene = scene
    if (this.raf && scene.area === old?.area) return
    if (scene.selected && old?.selected!==scene.selected && old?.area===scene.area && this.frame) {
      const picked = this.painter.atlas.get(scene.selected)
      this.reveal(screen(this.frame,picked.labelPoint ?? picked.point))
    }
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

  adjustZoom(by: number, anchor?: Point, pan?: Point) {
    if (!this.scene || this.raf || !this.viewport.width) return
    const { area } = this.scene
    const camera = this.cameras.get(area.id) ?? new MapZoom(area.parentId ? 16 : 96)
    camera.adjust(this.viewport,by,anchor,pan)
    this.cameras.set(area.id,camera)
    this.finish()
  }

  reveal(point: Point) {
    const {width,height} = this.viewport
    if (point[0] < 8 || point[1] < 8 || point[0] > width-8 || point[1] > height-8) {
      this.adjustZoom(1,undefined,[width/2-point[0],height/2-point[1]])
    }
  }

  fitOnNextDraw(id:string) {
    this.cameras.set(id,new MapZoom(id===this.painter.atlas.root.id?96:16))
  }

  resetZoom() {
    if (!this.scene || this.raf) return
    this.cameras.set(this.scene.area.id,new MapZoom(this.scene.area.parentId ? 16 : 96))
    this.finish()
  }

  /** On point maps, bare land between city names is still inside that country. */
  inDestinationArea(point: Point) {
    if (!this.frame || !this.scene) return false
    const { area } = this.scene
    return this.painter.atlas.children(area.id).every(p=>!p.geometry) &&
      this.painter.contains(this.ctx,area,this.frame,point)
  }

  hit(point: Point) {
    if (this.raf || !this.scene || !this.frame) return undefined
    return this.painter.at(this.ctx,this.scene.area,this.frame,point,this.dotTargets)
  }

  destroy() {
    this.destroyed = true
    this.motion.removeEventListener('change',this.resize)
    this.observer.disconnect()
    cancelAnimationFrame(this.raf)
  }
}
