import type { Atlas, Place, Point } from '../domain/atlas.ts'
import type { StayStore } from '../domain/stays.ts'
import type { Frame, Label, Size } from './framing.ts'
import { leaderTo, screen, visibleBounds } from './framing.ts'
import { bodyFont, hanFace, palettes, stayStyle } from './scale.ts'
import type { Theme } from './scale.ts'
import { Labels } from '../language.ts'

type Context = CanvasRenderingContext2D
const TAU = Math.PI * 2

export function textAt(ctx: Context, text: string, x: number, y: number, font: string,
  color = palettes.light.ink, align: CanvasTextAlign = 'center') {
  ctx.font = font
  ctx.fillStyle = color
  ctx.textAlign = align
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(text, x, inkBaseline(ctx,text,y))
}

/** Canvas's "middle" aligns the font's em box. Center the painted glyphs instead. */
export function inkBaseline(ctx: Context, text: string, center: number) {
  const { actualBoundingBoxAscent, actualBoundingBoxDescent } = ctx.measureText(text)
  return center + (actualBoundingBoxAscent - actualBoundingBoxDescent) / 2
}

function dot(ctx: Context, x: number, y: number, r: number, fill: string, border: string, stroke: number) {
  ctx.beginPath()
  ctx.arc(x, y, r, 0, TAU)
  ctx.fillStyle = fill
  ctx.fill()
  ctx.lineWidth = stroke
  ctx.strokeStyle = border
  ctx.stroke()
}

function pin(ctx: Context, x: number, y: number, k: number) {
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(k,k)
  ctx.beginPath()
  ctx.moveTo(0,1)
  ctx.bezierCurveTo(-2,-2,-8,-7,-8,-11)
  ctx.arc(0,-11,8,Math.PI,TAU)
  ctx.bezierCurveTo(8,-7,2,-2,0,1)
  ctx.closePath()
  ctx.fillStyle = palettes.light.ink
  ctx.strokeStyle = '#ffffff'
  ctx.lineWidth = 1.6
  ctx.stroke()
  ctx.fill()
  dot(ctx,0,-11,3,'#ffffff','#ffffff',0.2)
  ctx.restore()
}

export function drawCompass(ctx: Context, x: number, y: number, scale: number, theme: Theme = 'light') {
  const {muted,paper:parchment,accent} = palettes[theme]
  ctx.save()
  ctx.translate(x,y)
  ctx.scale(scale,scale)
  ctx.strokeStyle = muted
  ctx.lineWidth = 0.8
  ctx.beginPath()
  ctx.arc(0,0,18,0,TAU)
  ctx.stroke()
  for (let i=0;i<24;i++) {
    ctx.rotate(TAU/24)
    ctx.beginPath()
    ctx.moveTo(0,18)
    ctx.lineTo(0,i%6 === 0 ? 24 : i%3===0 ? 15 : 16.8)
    ctx.stroke()
  }
  for (let i=0;i<4;i++) {
    const length = i%2 ? 21 : 26
    ctx.beginPath()
    ctx.moveTo(0,-length)
    ctx.lineTo(4,-4)
    ctx.lineTo(0,0)
    ctx.lineTo(-4,-4)
    ctx.closePath()
    ctx.fillStyle = parchment
    ctx.fill()
    ctx.stroke()
    ctx.beginPath()
    ctx.moveTo(0,-length)
    ctx.lineTo(4,-4)
    ctx.lineTo(0,0)
    ctx.fillStyle = i===0 ? accent : muted
    ctx.fill()
    ctx.rotate(Math.PI/2)
  }
  dot(ctx,0,0,1.7,muted,parchment,0.6)
  textAt(ctx,'N',0,-35,'600 13px ' + bodyFont,muted)
  ctx.restore()
}

/** One renderer draws the interactive map and the offscreen print composition. */
export class MapPainter {
  readonly atlas: Atlas
  readonly store: StayStore
  readonly words: Labels
  readonly theme: Theme
  private paths = new Map<string,Path2D>()
  private land?: Path2D
  private grid?: Path2D
  private rivers?: Path2D
  private outline?: Path2D
  private relief?: HTMLImageElement
  readonly ready: Promise<void>

  constructor(atlas: Atlas, store: StayStore, words = new Labels(), theme: Theme = 'light') {
    this.atlas = atlas
    this.store = store
    this.words = words
    this.theme = theme
    for (const place of atlas.index.values()) {
      if (place.geometry) this.paths.set(place.id,new Path2D(place.geometry))
    }
    const layers = atlas.definition.layers
    if (layers.land) this.land = new Path2D(layers.land)
    if (layers.grid) this.grid = new Path2D(layers.grid)
    if (layers.rivers) this.rivers = new Path2D(layers.rivers)
    if (layers.outline) this.outline = new Path2D(layers.outline)
    this.ready = this.loadRelief(layers.reliefUrl)
  }

  private async loadRelief(url?: string) {
    if (!url) return
    const img = new Image()
    img.src = url
    try {
      await img.decode()
      this.relief = img
    } catch {
      // Geometry, labels, counts and export remain usable without the relief texture.
    }
  }

  private terrain(ctx: Context, frame: Frame, opacity: number) {
    const bounds = this.atlas.definition.layers.reliefBounds
    if (!this.relief || !bounds || frame.k > 1.7) return
    ctx.save()
    ctx.globalCompositeOperation = 'multiply'
    ctx.globalAlpha = opacity * Math.min(1,(1.7-frame.k)*1.3)
    ctx.drawImage(this.relief,bounds[0],bounds[1],bounds[2]-bounds[0],bounds[3]-bounds[1])
    ctx.restore()
  }

  background(ctx: Context, area: Place, frame: Frame, view: Size, focus?: string, selected?: string) {
    const colors = palettes[this.theme]
    const { width, height } = view
    const unit = 1 / frame.k
    const overview = area.id === this.atlas.root.id
    ctx.save()
    ctx.fillStyle = colors.sea
    ctx.fillRect(0,0,width,height)
    ctx.translate(frame.x,frame.y)
    ctx.scale(frame.k,frame.k)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (this.land) {
      ctx.fillStyle = colors.land
      ctx.fill(this.land,'evenodd')
      ctx.strokeStyle = colors.coast
      ctx.lineWidth = unit * 0.75
      ctx.stroke(this.land)
    }
    this.terrain(ctx,frame,overview ? 0.26 : 0.09)
    if (this.grid) {
      ctx.strokeStyle = colors.grid
      ctx.lineWidth = unit * 0.8
      ctx.stroke(this.grid)
    }
    const chain = [...this.atlas.ancestors(area.id).reverse(),area]
    const visible = chain.flatMap(scope => this.atlas.children(scope.id))
      .filter(p => p.geometry && (!p.bounds || visibleBounds(p.bounds,frame,view)))
    const subdivided = this.atlas.children(area.id).some(p=>p.geometry)
    const active = (place: Place) => place.parentId === area.id || (!subdivided && place === area)
    for (const place of visible) {
      const path = this.paths.get(place.id)!
      const total = this.store.totalsFor(place.id).stays
      ctx.fillStyle = active(place) ? stayStyle(total,this.theme).fill : colors.inactive
      ctx.fill(path,'evenodd')
    }
    if (this.outline) {
      ctx.save()
      ctx.clip(this.outline,'evenodd')
      if (overview) this.terrain(ctx,frame,0.13)
      if (this.rivers) {
        ctx.strokeStyle = colors.river
        ctx.lineWidth = unit * (overview ? 0.85 : 0.8)
        ctx.stroke(this.rivers)
      }
      ctx.restore()
      // Opaque stay bins keep every sampled fill consistent with the legend.
      for (const place of visible) {
        const count = this.store.totalsFor(place.id).stays
        if (!count || !active(place)) continue
        ctx.fillStyle = stayStyle(count,this.theme).fill
        ctx.fill(this.paths.get(place.id)!,'evenodd')
      }
    }
    for (const place of visible) {
      ctx.lineWidth = unit * (active(place) ? 0.83 : 0.6)
      ctx.strokeStyle = active(place) ? colors.boundary : colors.line
      ctx.stroke(this.paths.get(place.id)!)
    }
    // A light rim keeps the deepest teal distinct from neutral slate at night.
    if (this.theme==='dark') {
      for (const place of visible) {
        if (!active(place) || this.store.totalsFor(place.id).stays<4) continue
        ctx.strokeStyle = '#9ee5d4'
        ctx.lineWidth = unit * 1.45
        ctx.stroke(this.paths.get(place.id)!)
      }
    }
    if (overview && this.outline) {
      ctx.strokeStyle = colors.outer
      ctx.lineWidth = unit * 1.25
      ctx.stroke(this.outline)
    }
    for (const id of new Set([!overview && area.id,selected,focus])) {
      if (!id || !this.paths.has(id)) continue
      const path = this.paths.get(id)!
      const compact = view.width < 570 || view.height < 390
      const emphasis = id === selected || id === focus
      if (emphasis) {
        ctx.strokeStyle = this.theme==='light' ? '#ffffffda' : '#11272c'
        ctx.lineWidth = unit * (compact ? 2.5 : 3.4)
        ctx.stroke(path)
      }
      ctx.strokeStyle = emphasis ? colors.focus : colors.outer
      ctx.lineWidth = unit * (emphasis ? (compact ? 1.36 : 1.85) : (compact ? 1.05 : 1.35))
      ctx.stroke(path)
    }
    ctx.restore()
  }

  labels(ctx: Context, labels: Label[], view: Size, alpha=1) {
    if (alpha <= 0) return
    const {ink, muted, paper:parchment, pine, accent, guide} = palettes[this.theme]
    ctx.save()
    ctx.lineJoin = 'round'
    ctx.globalAlpha = alpha
    const compact = view.width < 570 || view.height < 390
    const { placeFont, cityFont } = this.atlas.definition.labelPolicy
    for (const label of labels) {
      if (!label.visible || !label.external) continue
      const [ax,ay] = label.anchor
      const line = leaderTo(label.anchor,label)
      ctx.beginPath()
      ctx.moveTo(ax,ay)
      ctx.lineTo(...line.b)
      ctx.strokeStyle = guide
      ctx.lineWidth = 1
      ctx.stroke()
    }
    for (const {place,visible,dot:isDot,count,external,selected,anchor:[x,y]} of labels) {
      if (place.labelPoint) continue
      if (isDot) {
        if (selected) dot(ctx,x,y,8.5,'#ffffff88',accent,2)
        dot(ctx,x,y,selected ? 4.8 : count ? 4.5 : 3.25,
          selected ? accent : count ? ink : '#ffffff', count ? '#ffffff' : pine,1.5)
      } else if (count) {
        const near = labels.some(other => other.place !== place && other.count &&
          Math.hypot(x-other.anchor[0],y-other.anchor[1]) < 18)
        pin(ctx,x,y,near ? (compact ? 0.4 : 0.62) : compact ? 0.77 : 1)
      } else if (visible && external) {
        dot(ctx,x,y,2.1,muted,parchment,0.8)
      }
    }
    for (const label of labels) {
      if (!label.visible) continue
      const { x, y, width, height, dot:isDot, selected, count, external, font } = label
      const style = stayStyle(count,this.theme)
      const inside = Boolean(label.place.labelPoint)
      const box = !inside && (isDot || external)
      const fg = box ? selected ? parchment : ink : style.ink
      const bg = selected ? ink : parchment
      const centerX = x+width/2
      const centerY = y+height/2
      if (box) {
        ctx.beginPath()
        ctx.roundRect(x,y,width,height,isDot ? 6 : 4)
        ctx.fillStyle = bg
        ctx.fill()
        if (isDot) {
          ctx.strokeStyle = selected ? '#ffffff' : count ? pine : '#a0b5b2'
          ctx.lineWidth = selected ? 1.4 : 0.8
          ctx.stroke()
        }
      }
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      const face = (inside || isDot ? cityFont : placeFont).replace('Atlas Han',hanFace(this.words.language))
      ctx.font = '500 ' + font+'px "Atlas Sans", ' + face
      const text = inside ? this.words.name(label.place) : label.text
      const baseline = inkBaseline(ctx,text,centerY)
      if (!box) {
        ctx.lineWidth = inside ? 2.6 : 3.6
        ctx.strokeStyle = style.fill
        ctx.strokeText(text,centerX,baseline)
      }
      ctx.fillStyle = fg
      ctx.fillText(text,centerX,baseline)
      if (inside && count) {
        const underline = Math.min(width-4,ctx.measureText(text).width)
        ctx.fillRect(centerX-underline/2,centerY+font/2+1.8,underline,1.3)
      }
    }
    ctx.restore()
  }

  /** Hit testing uses original projected geometry, never the pixels' colors. */
  at(ctx: Context, area: Place, frame: Frame, [px,py]: Point): Place | undefined {
    const items = this.atlas.children(area.id)
    const dots = items.filter(p => !p.geometry).map(place => {
      const [x,y] = screen(frame,place.point)
      return { place, d: Math.hypot(px-x,py-y) }
    }).sort((a,b) => a.d-b.d)
    if (dots[0]?.d <= 16) return dots[0].place
    ctx.save()
    ctx.resetTransform()
    const hit = items.find(p => {
      const path = this.paths.get(p.id)
      return path && ctx.isPointInPath(path,(px-frame.x)/frame.k,(py-frame.y)/frame.k,'evenodd')
    })
    ctx.restore()
    return hit
  }
}
