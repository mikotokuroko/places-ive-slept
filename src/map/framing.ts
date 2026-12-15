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
  external: boolean
  visible: boolean
  count: number
  selected: boolean
}

export function screen(frame: Frame, point: Point): Point {
  return [point[0] * frame.k + frame.x, point[1] * frame.k + frame.y]
}

export function cameraFor(atlas: Atlas, area: Place, viewport: Size): Frame {
  const { width, height } = viewport
  const [l,t,r,b] = area.bounds ?? atlas.root.bounds!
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
  viewport: Size, selectedId: string | undefined, reserved: Rect[], name: (place:Place)=>string): Label[] {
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
    const text = name(place)
    const font = Math.round(Math.max(minFont, Math.min(maxFont, 10 + radius * 0.27)))
    const width = Math.ceil(text.length*font) + 3
    const height = font + 5
    const label: Label = {
      place, anchor, count, selected, x:anchor[0]-width/2, y:anchor[1]-height/2,
      width, height, text, font,
      dot:false, external:false, visible:false,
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

/** Overview callouts preserve exact anchors for small offshore and coastal regions. */
export function arrangeLabels(atlas: Atlas, store: StayStore, area: Place, frame: Frame,
  viewport: Size, selectedId?: string, reserved: Rect[] = [], name: (place:Place)=>string = p=>p.name,
  printCounts = false): Label[] {
  if (atlas.children(area.id).every(p=>p.geometry && p.labelPoint)) {
    return interiorLabels(atlas,store,area,frame,viewport,selectedId,reserved,name)
  }
  const { width, height } = viewport
  const compact = width < 570 || height < 390
  const font = compact ? 13 : width > 1000 ? 16 : 14
  const { offsets,compactOffsets,compactMarkedOffsets } = atlas.definition.labelPolicy
  const items = atlas.children(area.id).map(place => ({
    place,
    count: store.totalsFor(place.id).stays,
    dot: !place.geometry,
    anchor: screen(frame,place.point),
    selected: selectedId === place.id,
  }))
  const busy: Rect[] = [...reserved]
  const leaders: Leader[] = []
  const dots = items.filter(item => item.dot || item.count)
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
    const withCount = printCounts && count>0
    const text = name(place)+(withCount ? ' ×'+count : '')
    const w = Math.ceil(name(place).length*size+(withCount ? (String(count).length*0.64+1.05)*size : 0))+(dot ? 12 : 4)
    const h = size+(dot ? 10 : 5)
    const preset = compact ? (count && compactMarkedOffsets?.[place.id] || compactOffsets?.[place.id]) : undefined
    const hint = preset ?? offsets?.[place.id]
    const important = selected || count>0
    const margin = dot && !count && (place.priority ?? 99)<2 ? Math.round(size*0.85) : 0
    const factor = preset ? Math.max(.8,Math.min(1.25,width/390,height/328)) : compact ? 0.87 : 1.1
    const tries = candidates(place,dot,count>0,hint,w+2*margin,h,factor)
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
      if (busy.some(ex=>overlap(padded,ex,compact ? 2.5 : 3))) continue
      const external = Math.hypot(dx,dy)>(count ? h/2+6 : h/2)
      const candidate = { ...item,...rect,text,font:size,external,visible:true }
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
      if (label.external) leaders.push(leaderTo(item.anchor,label))
      busy.push({...label,x:label.x-margin,width:label.width+2*margin})
      shown++
    }
    // An unlabeled marker is still reachable by keyboard, pointer and the list.
    labels.set(place.id, label ?? { ...item,x:x-6,y:y-6,width:12,height:12,
      text,font:size,external:false,visible:false })
  }
  return items.map(item=>labels.get(item.place.id)!)
}
