import type { Atlas, Bounds, Place, Point } from '../domain/atlas.ts'
import type { StayStore } from '../domain/stays.ts'

export interface Frame { x: number; y: number; k: number }
export interface Size { width: number; height: number }
export interface Rect extends Size { x: number; y: number }
export interface Label extends Rect {
  place: Place
  anchor: Point
  text: string
  font: number
  dot: boolean
  printed?: boolean
  direct?: 'country' | 'destination'
  external: boolean
  visible: boolean
  count: number
  selected: boolean
}

/** The footer and all printed map layers use one compact repeat convention. */
export function printName(name:string, count:number) {
  return count>1 ? name+' ×'+count : name
}

export function screen(frame: Frame, point: Point): Point {
  return [point[0] * frame.k + frame.x, point[1] * frame.k + frame.y]
}

/** A conventional world crop can omit remote areas. Include a saved one on
 * the overview and print sheet without changing its geographical coordinates. */
export function displayBounds(atlas: Atlas, area: Place, store?: StayStore): Bounds {
  const full = area.bounds ?? atlas.root.bounds!
  if (!area.viewBounds) return full
  if (area === atlas.root && store) {
    const [l,t,r,b] = area.viewBounds
    for (const child of atlas.children(area.id)) {
      if (!child.bounds) continue
      const [left,top,right,bottom] = child.bounds
      if ((left>r || top>b || right<l || bottom<t) && store.totalsFor(child.id).stays) return full
    }
  }
  return area.viewBounds
}

export function cameraFor(atlas: Atlas, area: Place, viewport: Size, store?: StayStore): Frame {
  const { width, height } = viewport
  const [l,t,r,b] = displayBounds(atlas,area,store)
  const minimum = atlas.definition.labelPolicy.minimumFrame ?? 0.001
  const overview = area === atlas.root
  const margin = Math.min(width, height) * (overview ? 0.045 : 0.065)
  const k = Math.min((width - margin * 2) / Math.max(minimum, r-l),
    (height - margin * 2) / Math.max(minimum, b-t))
  return { k, x: width/2 - (l+r)/2*k, y: height/2 - (t+b)/2*k }
}

/** Scaling about the same geographic point keeps close zooms anchored to their source. */
export function interpolate(start: Frame, end: Frame, t: number): Frame {
  const k = start.k * Math.pow(end.k / start.k, t)
  const ratio = Math.abs(end.k - start.k) < 1e-6 ? t : (k-start.k)/(end.k-start.k)
  return { k, x: start.x + (end.x-start.x)*ratio, y: start.y + (end.y-start.y)*ratio }
}

export function visibleBounds(bounds: Bounds, frame: Frame, { width, height }: Size) {
  return frame.x + bounds[0]*frame.k < width && frame.x + bounds[2]*frame.k > 0 &&
    frame.y + bounds[1]*frame.k < height && frame.y + bounds[3]*frame.k > 0
}

function overlap(a: Rect, b: Rect, gap: number) {
  return a.x < b.x+b.width+gap && a.x+a.width+gap > b.x &&
    a.y < b.y+b.height+gap && a.y+a.height+gap > b.y
}

function candidates(place: Place, dot: boolean, marked: boolean, hint: Point | undefined,
  w: number, h: number, factor: number): Point[] {
  const results: Point[] = []
  const push = (dx: number, dy: number) => results.push([dx,dy])
  if (hint) push(hint[0]*factor,hint[1]*factor)
  if (!dot) push(0, marked ? h/2+5 : 0)
  if (dot && !hint) push(0,-h/2-9)
  const dx = w/2 + 9
  const dy = h/2 + 10
  for (const step of [1, 1.75, 2.6, 3.4]) {
    if (!dot && !hint && step > 1 && !marked && (place.priority ?? 0) > 5) break
    push(0,-dy*step)
    push(dx*step,0)
    push(-dx*step,0)
    push(0,dy*step)
    for (const side of [-1,1]) {
      push(side*dx*step*0.89,-dy*step*0.9)
      push(side*dx*step*0.89,dy*step*0.9)
    }
  }
  return results
}

interface Leader { a:Point; b:Point }

function along(line: Leader, point: Point) {
  const [x,y]=line.a
  const dx=line.b[0]-x, dy=line.b[1]-y
  const t=Math.max(0,Math.min(1,((point[0]-x)*dx+(point[1]-y)*dy)/(dx*dx+dy*dy || 1)))
  return Math.hypot(x+dx*t-point[0],y+dy*t-point[1])
}

function intersects(line: Leader, rect: Rect) {
  // Clip a leader to the rectangle parametrically in both axes.
  let from=0, to=1
  for (const i of [0,1]) {
    const a=line.a[i], delta=line.b[i]-a
    const start=i===0 ? rect.x : rect.y
    const end=start+(i===0 ? rect.width : rect.height)
    if (delta===0) {
      if (a<start || a>end) return false
      continue
    }
    const p=(start-a)/delta, q=(end-a)/delta
    from=Math.max(from,Math.min(p,q))
    to=Math.min(to,Math.max(p,q))
  }
  return from<=to
}

function cross(a:Point,b:Point,c:Point) {
  return (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
}

function crosses(a:Leader,b:Leader) {
  return cross(a.a,a.b,b.a)*cross(a.a,a.b,b.b)<0 && cross(b.a,b.b,a.a)*cross(b.a,b.b,a.b)<0
}

export function leaderTo(a: Point, rect: Rect): Leader {
  return { a,b:[Math.max(rect.x,Math.min(rect.x+rect.width,a[0])),
    Math.max(rect.y,Math.min(rect.y+rect.height,a[1]))] }
}

/**
 * Areas with a measured point of maximum clearance take a direct label.
 * Fit to that area's interior. Never move a name across a city boundary to fit
 * more text. Every outline remains interactive even if its name won't fit.
 */
function interiorLabels(atlas: Atlas, store: StayStore, area: Place, frame: Frame,
  viewport: Size, selectedId: string | undefined, reserved: Rect[], name: (place:Place)=>string, printCounts: boolean): Label[] {
  const compact = viewport.width < 570 || viewport.height < 390
  const maxFont = compact ? 13 : viewport.width < 900 ? 15 : 17
  const minFont = compact ? 11 : 12
  const occupied = [...reserved]
  const children = atlas.children(area.id)
  const records = children.map(place => {
    const anchor = screen(frame,place.labelPoint ?? place.point)
    const count = store.totalsFor(place.id).stays
    const selected = place.id === selectedId
    const radius = (place.radius ?? 100) * frame.k
    const text = printCounts ? printName(name(place),count) : name(place)
    const font = Math.round(Math.max(minFont, Math.min(maxFont, 10 + radius * 0.27)))
    const width = nameWidth(text,font) + 4
    const height = font + 5
    const label: Label = {
      place, anchor, count, selected, x:anchor[0]-width/2, y:anchor[1]-height/2,
      width, height, text, font,
      dot:false, external:false, visible:false, printed:printCounts,
    }
    return { label, radius }
  })
  const ordered = [...records].sort((a,b) =>
    Number(b.label.selected)-Number(a.label.selected) ||
    Number(b.label.count>0)-Number(a.label.count>0) ||
    (a.label.place.priority ?? 100)-(b.label.place.priority ?? 100) || b.radius-a.radius)
  for (const {label,radius} of ordered) {
    const {x,y,width,height,selected,count,place} = label
    if (x<3 || x+width>viewport.width-3 || y<3 || y+height>viewport.height-3) continue
    const primary = selected || count || (place.priority ?? Infinity)<2
    if (!primary && radius < (compact ? 6.4 : 7.5)) continue
    if (occupied.some(other=>overlap(label,other,compact ? 2.5 : 4))) continue
    label.visible = true
    occupied.push(label)
  }
  return records.map(item => item.label)
}

let meter: CanvasRenderingContext2D | null
function nameWidth(text: string, font: number, weight=550) {
  if (typeof document === 'undefined') return text.length * font
  meter ??= document.createElement('canvas').getContext('2d')
  if (!meter) return text.length * font
  meter.font = weight+' ' + font + 'px "Atlas Sans", "Atlas Han", sans-serif'
  return Math.ceil(meter.measureText(text).width)
}

/** Country names fit their interior. Local destinations use direct, tap-sized
 * text at a sourced coordinate with small offsets only to resolve conflicts. */
function directLabels(atlas: Atlas, store: StayStore, area: Place, frame: Frame,
  viewport: Size, selectedId: string | undefined, reserved: Rect[], name: (place:Place)=>string, printCounts: boolean,
  promote = false, destinations?: readonly Place[]): Label[] {
  const compact = viewport.width < 570 || viewport.height < 390
  const overview = area === atlas.root || !!area.singlePlace
  const occupied = [...reserved]
  const children = destinations ?? (area.singlePlace ? [area] : atlas.children(area.id))
  const crop = area === atlas.root && area.viewBounds && displayBounds(atlas,area,store)
  const labels = children.filter(place=>{
    if (!crop) return true
    const [x,y] = place.labelPoint ?? place.point
    return x>=crop[0] && x<=crop[2] && y>=crop[1] && y<=crop[3]
  }).map(place=>{
    const anchor = screen(frame,place.labelPoint ?? place.point)
    const count = store.totalsFor(place.id).stays
    const selected = selectedId === place.id
    const radius = (place.radius ?? 0) * frame.k
    const title = name(place)
    const caption = overview ? (atlas.definition.labelPolicy.abbreviations?.[title] ?? title) : title
    const text = printCounts ? printName(caption,count) : caption
    let font = overview ? Math.round(Math.max(compact?10:11, Math.min(compact?13:16, 10+radius*.14))) : compact?13:16
    const available = Math.max(0, Math.min(viewport.width - 18, Math.max(68,viewport.width*.68)))
    while (font > 11 && nameWidth(text,font)+14 > available) font--
    const width = nameWidth(text,font,overview ? 550 : 700) + (overview ? 4 : 9)
    const height = font + (overview ? 4 : compact ? 11 : 13)
    const label: Label = { place,anchor,count,selected,text,font,width,height,
      x:anchor[0]-width/2,y:anchor[1]-height/2,
      dot:!overview && !printCounts,external:false,visible:false,printed:printCounts,direct:overview?'country':'destination' }
    return { label,radius }
  })
  // Suppress only crowded secondary dots at low zoom. Zoom, a saved stay
  // or choosing a destination from the list always makes it available again.
  if (!overview && !printCounts) {
    const active: Point[] = []
    for (const {label} of labels) {
      const [x,y] = label.anchor
      const priority = label.place.priority ?? 0
      if (priority >= 4 && !label.count && !label.selected &&
        active.some(([ax,ay])=>Math.hypot(ax-x,ay-y)<(compact?23:18))) {
        label.dot=false
      } else active.push(label.anchor)
    }
  }
  const points = labels.filter(({label})=>label.dot).map(({label})=>({
    x:label.anchor[0]-7,y:label.anchor[1]-7,width:14,height:14,
  }))
  const preferred = overview || promote || printCounts
  const order = [...labels].sort((a,b)=>
    (preferred && Number(b.label.selected)-Number(a.label.selected)) ||
    (preferred && Number(b.label.count>0)-Number(a.label.count>0)) ||
    (a.label.place.priority ?? 99)-(b.label.place.priority ?? 99) ||
    b.radius-a.radius)
  for (const {label,radius} of order) {
    const {width,height,anchor:[ax,ay]}=label
    if (!overview && !printCounts && !label.dot) continue
    if (ax < 0 || ay < 0 || ax > viewport.width || ay > viewport.height) continue
    const priorityLimit = frame.k > .036 ? 32 : compact ? 12 : 24
    const prominent = label.place.priority !== undefined && label.place.priority < priorityLimit
    if (overview && !area.singlePlace && !label.count && !prominent &&
      (radius < (compact?3.6:5) || width > radius*3.2+10)) continue
    const gap = overview ? compact ? 2 : 5 : 1.5
    const dx=Math.min(width*.38,compact?22:34), dy=height*.64
    const side = width/2+8, above=height/2+8
    const tries = overview ? [[0,0]] : label.dot ?
      [[side,0],[-side,0],[0,-above],[0,above],[side,-dy],[-side,-dy],[side,dy],[-side,dy],
        [dx,-above],[-dx,-above],[dx,above],[-dx,above]] :
      [[0,0],[0,-dy],[0,dy],[dx,0],[-dx,0],[dx,-dy],[-dx,-dy],[dx,dy],[-dx,dy],
        [dx*1.65,-dy],[-dx*1.65,-dy],[dx*1.65,dy],[-dx*1.65,dy]]
    if (!overview && !label.dot) {
      // Tuck a nearby name against an occupied row before moving it farther.
      const nudges = occupied.flatMap(other => {
        if (!overlap(label,other,gap)) return []
        return [other.y-height/2-gap-ay, other.y+other.height+height/2+gap-ay]
      }).filter(y=>Math.abs(y)<=dy).sort((a,b)=>Math.abs(a)-Math.abs(b))
      tries.splice(1,0,...nudges.map(y=>[0,y]))
    }
    // A back button or compass must never hide the selected destination.
    if (!overview) for (const box of reserved) {
      if (!overlap(label,box,2)) continue
      const below = box.y + box.height + height / 2 + 3 - ay
      const side = box.x < ax ? box.x + box.width + width / 2 + 3 - ax : box.x - width / 2 - 3 - ax
      tries.push(...[[0,below],[side,0]].sort(([x,y],[u,v])=>Math.hypot(x,y)-Math.hypot(u,v)))
    }
    for (const [x,y] of tries) {
      let left=ax+x-width/2, top=ay+y-height/2
      if (!overview) {
        left=Math.max(4,Math.min(viewport.width-width-4,left))
        top=Math.max(4,Math.min(viewport.height-height-4,top))
      }
      const rect={x:left,y:top,width,height}
      if (left<3 || left+width>viewport.width-3 || top<3 || top+height>viewport.height-3) continue
      if (occupied.some(other=>overlap(rect,other,gap))) continue
      if (label.dot && points.some(other=>overlap(rect,other,.6))) continue
      label.x=left
      label.y=top
      label.visible=true
      occupied.push(label)
      break
    }
  }
  // Keep visible city targets stable through a tap. Change priority only
  // for a destination that couldn't be shown in its ordinary position.
  if (!preferred && labels.some(({label})=>(label.count || label.selected) && !label.visible)) {
    return directLabels(atlas,store,area,frame,viewport,selectedId,reserved,name,printCounts,true,destinations)
  }
  return labels.map(item=>item.label)
}

/** Overview callouts preserve exact anchors for small offshore and coastal regions. */
export function arrangeLabels(atlas: Atlas, store: StayStore, area: Place, frame: Frame,
  viewport: Size, selectedId?: string, reserved: Rect[] = [], name: (place:Place)=>string = p=>p.name,
  printCounts = false): Label[] {
  if (area.composite) {
    const zoom = frame.k / cameraFor(atlas,area,viewport).k
    // At the default scale a city caption could cover several states and
    // steal the next tap. Keep them in the list until there is room to zoom.
    const cities = printCounts || zoom < (viewport.width<570 ? 1.9 : 1.35) ? [] :
      atlas.children(area.id).flatMap(region=>atlas.children(region.id))
    const points = directLabels(atlas,store,area,frame,viewport,selectedId,reserved,name,false,false,cities)
    const busy = [...reserved,...points.filter(label=>label.visible), ...points.filter(l=>l.dot).map(l=>({
      x:l.anchor[0]-6,y:l.anchor[1]-6,width:12,height:12,
    }))]
    const caption = (place: Place) => {
      const ideal = name(place)
      const available = (place.radius ?? 0) * frame.k * 2.7
      return zoom >= 1.35 && nameWidth(ideal,16)<available ? ideal : place.shortName ?? ideal
    }
    const regions = interiorLabels(atlas,store,area,frame,viewport,selectedId,busy,caption,printCounts)
    return [...regions,...points]
  }
  if (atlas.definition.layout === 'global' && (area === atlas.root || atlas.children(area.id).every(p=>!p.geometry))) {
    return directLabels(atlas,store,area,frame,viewport,selectedId,reserved,name,printCounts)
  }
  if (atlas.children(area.id).every(p=>p.geometry && p.labelPoint)) {
    return interiorLabels(atlas,store,area,frame,viewport,selectedId,reserved,name,printCounts)
  }
  const { width, height } = viewport
  const compact = width < 570 || height < 390
  const font = compact ? 13 : width > 1000 ? 16 : 14
  const { offsets,compactOffsets,compactMarkedOffsets } = atlas.definition.labelPolicy
  const items = atlas.children(area.id).map(place => ({
    place,
    count: store.totalsFor(place.id).stays,
    dot: !printCounts && !place.geometry,
    printed:printCounts,
    anchor: screen(frame,place.point),
    selected: selectedId === place.id,
  }))
  const busy: Rect[] = [...reserved]
  const leaders: Leader[] = []
  const dots = printCounts ? [] : items.filter(item => item.dot || item.count)
  const points = dots.map(({dot,anchor:[x,y]}) => ({
    x:x-4, y:y-(dot?4:16), width:8, height:dot?8:18,
  }))
  const order = [...items].sort((a,b) =>
    Number(b.selected)-Number(a.selected) || Number(b.count>0)-Number(a.count>0) ||
    (a.place.priority ?? 100)-(b.place.priority ?? 100))
  const labels = new Map<string,Label>()
  let shown=0
  for (const item of order) {
    const { place, count, dot, anchor:[x,y], selected } = item
    const size = dot ? Math.min(font,15) : font
    const text = printCounts ? printName(name(place),count) : name(place)
    const withCount = text!==name(place)
    const w = Math.ceil(name(place).length*size+(withCount ? (String(count).length*0.64+1.05)*size : 0))+(dot ? 12 : 4)
    const h = size+(dot ? 10 : 5)
    const preset = compact ? (count && compactMarkedOffsets?.[place.id] || compactOffsets?.[place.id]) : undefined
    const hint = preset ?? offsets?.[place.id]
    const important = selected || count>0
    const margin = dot && !count && (place.priority ?? 99)<2 ? Math.round(size*0.85) : 0
    const factor = preset ? Math.max(.8,Math.min(1.25,width/390,height/328)) : compact ? 0.87 : 1.1
    const tries = candidates(place,dot,!printCounts && count>0,hint,w+2*margin,h,factor)
    const limit = Math.max(9,Math.round(width*height/(dot?9000:5100)))
    const crowded = compact && shown>=limit && !important && (dot || !preset)
    let label: Label | undefined
    let fallback: Label | undefined
    for (const [dx,dy] of tries) {
      if (crowded) break
      // Never drag a caption across unrelated regions to squeeze it on a phone.
      if (compact && !dot && Math.hypot(dx,dy)>(important ? 68 : preset ? 64 : 44)) continue
      if (compact && !dot && !hint && !important && (dx || dy)) break
      const rect = { x:x+dx-w/2, y:y+dy-h/2, width:w, height:h }
      const padded = { ...rect,x:rect.x-margin,width:w+margin*2 }
      if (rect.x<4 || rect.y<4 || rect.x+w>width-4 || rect.y+h>height-4) continue
      if (points.some(ex=>overlap(padded,ex,1.5))) continue
      // A small region can lose its own label in a tight frame. Do not let
      // another caption swallow its geographic center as a hit target.
      if (compact && !printCounts && !dot && Math.hypot(dx,dy)<=h/2 &&
        items.some(other=>other!==item && other.anchor[0]>=rect.x && other.anchor[0]<=rect.x+w &&
          other.anchor[1]>=rect.y && other.anchor[1]<=rect.y+h)) continue
      if (busy.some(ex=>overlap(padded,ex,compact ? 2.5 : 3))) continue
      const external = Math.hypot(dx,dy)>(!printCounts && count ? h/2+6 : h/2)
      const candidate = { ...item,...rect,text,font:size,external,visible:true }
      if (printCounts) { label = candidate; break }
      const leader = leaderTo(item.anchor,rect)
      if (important && !fallback) fallback=candidate
      if (leaders.some(other=>intersects(other,padded))) continue
      if (external && (dots.some(d=>d!==item && along(leader,d.anchor)<4) ||
        busy.some(ex=>intersects(leader,ex)) || leaders.some(other=>crosses(leader,other)))) continue
      label = candidate
      break
    }
    label ??= fallback
    if (label) {
      if (!printCounts && label.external) leaders.push(leaderTo(item.anchor,label))
      busy.push({...label,x:label.x-margin,width:label.width+2*margin})
      shown++
    }
    // An unlabeled marker is still reachable by keyboard, pointer and the list.
    labels.set(place.id, label ?? { ...item,x:x-6,y:y-6,width:12,height:12,
      text,font:size,external:false,visible:false })
  }
  return items.map(item=>labels.get(item.place.id)!)
}
