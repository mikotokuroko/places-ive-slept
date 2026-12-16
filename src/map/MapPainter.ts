import type { Atlas, Place, Point } from '../domain/atlas.ts'
import type { StayStore } from '../domain/stays.ts'
import type { Frame, Label, Size } from './framing.ts'
import { displayBounds, leaderTo, screen, visibleBounds } from './framing.ts'
import { bodyFont, hanFace, palettes, stayStyle } from './scale.ts'
import type { MapTheme as Theme } from './scale.ts'
import { isNight } from './scale.ts'
import type { Journal } from '../domain/journal.ts'
import { drawConnections } from './connections.ts'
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

/** A tick carries the saved state without a box around the city name. */
function cityDot(ctx: Context, x: number, y: number, count: number, selected: boolean, theme: Theme) {
  const colors = palettes[theme]
  if (!count) {
    if (selected) dot(ctx,x,y,4.8,colors.paper,colors.pine,2.2)
    else dot(ctx,x,y,3.65,colors.ink,colors.paper,1.6)
    return
  }
  const style = stayStyle(count,theme)
  const rim = !isNight(theme) && count < 4 ? colors.pine : colors.paper
  dot(ctx,x,y,selected ? 7 : 6.3,style.fill,rim,1.25)
  ctx.save()
  ctx.lineWidth = 1.65
  ctx.lineCap = 'round'
  ctx.strokeStyle = style.ink
  ctx.beginPath()
  ctx.moveTo(x-3.2,y)
  ctx.lineTo(x-1,y+2.2)
  ctx.lineTo(x+3.3,y-2.4)
  ctx.stroke()
  ctx.restore()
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
  readonly journal?: Journal
  private paths = new Map<string,Path2D>()
  private land?: Path2D
  private grid?: Path2D
  private rivers?: Path2D
  private outline?: Path2D
  private relief?: HTMLImageElement
  readonly ready: Promise<void>

  constructor(atlas: Atlas, store: StayStore, words = new Labels(), theme: Theme = 'light', journal?:Journal) {
    this.journal=journal
    this.atlas = atlas
    this.store = store
    this.words = words
    this.theme = theme
    const layers = atlas.definition.layers
    if (layers.land) this.land = new Path2D(layers.land)
    if (layers.grid) this.grid = new Path2D(layers.grid)
    if (layers.rivers) this.rivers = new Path2D(layers.rivers)
    if (layers.outline) this.outline = new Path2D(layers.outline)
    this.ready = this.loadRelief(layers.reliefUrl)
  }

  private path(place: Place) {
    if (!place.geometry) return
    if (!this.paths.has(place.id)) this.paths.set(place.id,new Path2D(place.geometry))
    return this.paths.get(place.id)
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
    const global = this.atlas.definition.layout === 'global'
    ctx.save()
    ctx.fillStyle = colors.sea
    ctx.fillRect(0,0,width,height)
    ctx.translate(frame.x,frame.y)
    ctx.scale(frame.k,frame.k)
    ctx.lineJoin = 'round'
    ctx.lineCap = 'round'
    if (overview && area.viewBounds) {
      const [l,t,r,b] = displayBounds(this.atlas,area,this.store)
      ctx.beginPath()
      ctx.rect(l,t,r-l,b-t)
      ctx.clip()
    }
    if (area.composite) {
      ctx.lineWidth = unit * 0.85
      ctx.strokeStyle = colors.frame
      for (const [l,t,r,b] of area.composite.insets) {
        ctx.beginPath()
        ctx.roundRect(l,t,r-l,b-t,9*unit)
        ctx.stroke()
      }
    }
    if (this.land && !area.composite) {
      ctx.fillStyle = colors.land
      ctx.fill(this.land,'evenodd')
      ctx.strokeStyle = colors.coast
      ctx.lineWidth = unit * 0.75
      ctx.stroke(this.land)
    }
    if (!global) this.terrain(ctx,frame,overview ? 0.26 : 0.09)
    if (this.grid && !area.composite) {
      ctx.strokeStyle = colors.grid
      ctx.lineWidth = unit * 0.8
      ctx.stroke(this.grid)
    }
    const chain = area.composite ? [area] : [...this.atlas.ancestors(area.id).reverse(),area]
    const covered = new Set(chain.filter(scope => this.atlas.children(scope.id).some(child=>child.geometry)))
    const visible = chain.flatMap(scope => this.atlas.children(scope.id))
      .filter(p => !covered.has(p) || !this.atlas.definition.layout)
      .filter(p => p.geometry && (!p.bounds || visibleBounds(p.bounds,frame,view)))
    const subdivided = this.atlas.children(area.id).some(p=>p.geometry)
    const active = (place: Place) => place.parentId === area.id || (!subdivided && place === area)
    for (const place of visible) {
      const path = this.path(place)!
      const total = this.store.totalsFor(place.id).stays
      const contextual = place === area && !subdivided && this.atlas.children(area.id).length > 0
      ctx.fillStyle = active(place) ? stayStyle(contextual ? (this.store.direct(place.id)+this.store.linked(place.id)) : total,this.theme).fill : colors.inactive
      ctx.fill(path,'evenodd')
    }
    if (this.outline || (global && !area.composite)) {
      ctx.save()
      if (this.outline) ctx.clip(this.outline,'evenodd')
      if (global) this.terrain(ctx,frame,overview ? .23 : .15)
      else if (overview) this.terrain(ctx,frame,0.13)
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
        const context = place === area && !subdivided && this.atlas.children(area.id).length
        if (context && !(this.store.direct(place.id)+this.store.linked(place.id))) continue
        ctx.fillStyle = stayStyle(context ? (this.store.direct(place.id)+this.store.linked(place.id)) : count,this.theme).fill
        ctx.fill(this.path(place)!,'evenodd')
      }
    }
    for (const place of visible) {
      const outlineWeight = global && overview ? Math.min(.82, .32 + frame.k * 10) : .83
      ctx.lineWidth = unit * (active(place) ? outlineWeight : .6)
      ctx.strokeStyle = active(place) ? colors.boundary : colors.line
      ctx.stroke(this.path(place)!)
    }
    // A light rim keeps the deepest clay distinct from the dark neutral at night.
    if (isNight(this.theme)) {
      for (const place of visible) {
        if (!active(place) || this.store.totalsFor(place.id).stays<4) continue
        ctx.strokeStyle = this.journal ? '#ed95b4' : '#e5bd84'
        ctx.lineWidth = unit * 1.45
        ctx.stroke(this.path(place)!)
      }
    }
    if (overview && this.outline) {
      ctx.strokeStyle = colors.outer
      ctx.lineWidth = unit * 1.25
      ctx.stroke(this.outline)
    }
    for (const id of new Set([!overview && area.id,selected,focus])) {
      if (!id) continue
      const place = this.atlas.index.get(id)
      if (!place) continue
      const path = this.path(place)
      if (!path || (this.atlas.definition.layout === 'global' && covered.has(place))) continue
      const compact = view.width < 570 || view.height < 390
      const emphasis = id === selected || id === focus
      if (emphasis) {
        ctx.strokeStyle = !isNight(this.theme) ? '#ffffffda' : colors.paper
        ctx.lineWidth = unit * (compact ? 2.5 : 3.4)
        ctx.stroke(path)
      }
      ctx.strokeStyle = emphasis ? colors.focus : colors.outer
      ctx.lineWidth = unit * (emphasis ? (compact ? 1.36 : 1.85) : (compact ? 1.05 : 1.35))
      ctx.stroke(path)
    }
    ctx.restore()
    if (overview && this.journal) {
      drawConnections(ctx,this.journal.connections(),frame,displayBounds(this.atlas,area,this.store),isNight(this.theme))
    }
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
      if (label.printed || !label.visible || !label.external) continue
      const [ax,ay] = label.anchor
      const line = leaderTo(label.anchor,label)
      ctx.beginPath()
      ctx.moveTo(ax,ay)
      ctx.lineTo(...line.b)
      ctx.strokeStyle = guide
      ctx.lineWidth = 1
      ctx.stroke()
    }
    for (const {place,visible,dot:isDot,count,external,selected,anchor:[x,y],direct,printed} of labels) {
      if (printed) continue
      if (direct) {
        if (isDot) cityDot(ctx,x,y,count,selected,this.theme)
        if (direct === 'country' && count && !visible && x>3 && x<view.width-3 && y>15 && y<view.height-2) {
          pin(ctx,x,y,compact ? .58 : .72)
        }
        continue
      }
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
      if (label.direct) {
        const local = label.direct === 'destination'
        const cx=x+width/2, cy=y+height/2
        const emphasis = local && (count || selected)
        const weight = emphasis ? 700 : 550
        // The name sits on the parent area's fill, independent of its own dot.
        const parent = local ? this.atlas.get(label.place.parentId!) : undefined
        const onLand = !parent ? count : parent.inline
          ? this.store.totalsFor(parent.id).stays : this.store.direct(parent.id)+this.store.linked(parent.id)
        const ground = stayStyle(onLand,this.theme)
        ctx.font=weight+' '+font+'px "Atlas Sans", "'+hanFace(this.words.language)+'", sans-serif'
        ctx.textAlign='center'
        ctx.textBaseline='alphabetic'
        const baseline=inkBaseline(ctx,label.text,cy)
        ctx.lineWidth=local ? 3.8 : 2.7
        ctx.strokeStyle=ground.fill
        ctx.strokeText(label.text,cx,baseline)
        ctx.fillStyle=emphasis && !onLand ? palettes[this.theme].focus : ground.ink
        ctx.fillText(label.text,cx,baseline)
        if (!local && count && !label.printed) ctx.fillRect(x+2,cy+font/2+1,width-4,1.2)
        continue
      }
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
          ctx.strokeStyle = selected ? '#ffffff' : count ? pine : '#bbb1a4'
          ctx.lineWidth = selected ? 1.4 : 0.8
          ctx.stroke()
        }
      }
      ctx.textAlign = 'center'
      ctx.textBaseline = 'alphabetic'
      const face = (inside || isDot ? cityFont : placeFont).replace('Atlas Han',hanFace(this.words.language))
      ctx.font = '500 ' + font+'px "Atlas Sans", ' + face
      const text = label.text
      const baseline = inkBaseline(ctx,text,centerY)
      if (!box) {
        ctx.lineWidth = inside ? 2.6 : 3.6
        ctx.strokeStyle = style.fill
        ctx.strokeText(text,centerX,baseline)
      }
      ctx.fillStyle = fg
      ctx.fillText(text,centerX,baseline)
      if (inside && count && !label.printed) {
        const underline = Math.min(width-4,ctx.measureText(text).width)
        ctx.fillRect(centerX-underline/2,centerY+font/2+1.8,underline,1.3)
      }
    }
    ctx.restore()
  }

  contains(ctx: Context, area: Place, frame: Frame, [px,py]: Point) {
    const path = this.path(area)
    if (!path) return false
    ctx.save()
    ctx.resetTransform()
    const hit = ctx.isPointInPath(path,(px-frame.x)/frame.k,(py-frame.y)/frame.k,'evenodd')
    ctx.restore()
    return hit
  }

  /** Hit testing uses original projected geometry, never the pixels' colors. */
  at(ctx: Context, area: Place, frame: Frame, [px,py]: Point, targets?: ReadonlySet<string>): Place | undefined {
    const items = area.singlePlace ? [area] : this.atlas.children(area.id)
    // Names and the corresponding geographic dot are both tap targets.
    const candidates = targets ? [...targets].map(id=>this.atlas.get(id)) : items
    const dots = candidates.filter(p => !p.geometry).map(place => {
      const [x,y] = screen(frame,place.labelPoint ?? place.point)
      return { place, d: Math.hypot(px-x,py-y) }
    }).sort((a,b) => a.d-b.d)
    if (dots[0]?.d <= 13) return dots[0].place
    const x=(px-frame.x)/frame.k, y=(py-frame.y)/frame.k
    const crop = area === this.atlas.root && area.viewBounds && displayBounds(this.atlas,area,this.store)
    if (crop && (x<crop[0] || x>crop[2] || y<crop[1] || y>crop[3])) return undefined
    ctx.save()
    ctx.resetTransform()
    const hit = items.find(p => {
      if (p.bounds && (x<p.bounds[0] || x>p.bounds[2] || y<p.bounds[1] || y>p.bounds[3])) return false
      const path = this.path(p)
      return path && ctx.isPointInPath(path,x,y,'evenodd')
    })
    ctx.restore()
    return hit
  }
}
