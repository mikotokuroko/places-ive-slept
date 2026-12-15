import type { Point } from '../domain/atlas.ts'
import type { MapController } from './MapController.ts'

/** Keep ordinary button taps native. Capture only after movement crosses
 * the drag threshold so releasing a pan never records or removes a stay. */
export function connectGestures(element: HTMLElement, map: MapController, clearHover: () => void) {
  const touches = new Map<number,Point>()
  let dragged = false
  let start: Point = [0,0]
  let last: Point = start
  let span = 0
  const valid = (e: Event) => e.target instanceof Element && !!e.target.closest('canvas,.map-target')
  function point(e: Pick<MouseEvent, 'clientX' | 'clientY'>): Point {
    const rect = element.getBoundingClientRect()
    return [e.clientX-rect.left,e.clientY-rect.top]
  }
  function positions() {
    const [a,b] = touches.values()
    const center: Point = b ? [(a[0]+b[0])/2,(a[1]+b[1])/2] : a
    return { center, distance:b ? Math.hypot(a[0]-b[0],a[1]-b[1]) : 0 }
  }
  function begin(e: PointerEvent) {
    if (!valid(e) || e.button !== 0 || touches.size>=2) return
    if (!touches.size) dragged = false
    touches.set(e.pointerId,point(e))
    const {center,distance} = positions()
    start = last = center
    span = distance
  }
  function move(e: PointerEvent) {
    if (!touches.has(e.pointerId)) return
    touches.set(e.pointerId,point(e))
    const {center,distance} = positions()
    if (!dragged) {
      if (touches.size === 1 && Math.hypot(center[0]-start[0],center[1]-start[1])<5) return
      dragged = true
      element.dataset.dragging='true'
      for (const id of touches.keys()) if (!element.hasPointerCapture(id)) element.setPointerCapture(id)
      clearHover()
    }
    map.adjustZoom(span && distance ? distance/span : 1,last,[center[0]-last[0],center[1]-last[1]])
    last = center
    span = distance
  }
  function end(e: PointerEvent) {
    if (!touches.delete(e.pointerId)) return
    if (touches.size) {
      last = positions().center
      span = 0
    } else delete element.dataset.dragging
  }
  function click(e: MouseEvent) {
    if (dragged && e.detail && !((e.target as Element).closest('.map-zoom,.back,.zoom-toggle'))) {
      e.preventDefault()
      e.stopPropagation()
      dragged = false
    }
  }
  // Safari on a Mac sends GestureEvents for a trackpad pinch. On iOS the
  // pair of direct touch pointers already handles that movement.
  let pinchScale = 0
  function pinch(e: Event) {
    const event = e as Event & {scale:number; clientX:number; clientY:number}
    if (event.type === 'gesturestart') {
      if (!valid(e) || touches.size || !(event.scale > 0)) return
      pinchScale = event.scale
      clearHover()
    }
    if (!pinchScale) return
    e.preventDefault()
    if (event.type === 'gestureend' || touches.size) {
      pinchScale = 0
    } else if (event.type === 'gesturechange' && Number.isFinite(event.scale) && event.scale > 0) {
      const anchor = Number.isFinite(event.clientX) && Number.isFinite(event.clientY) ? point(event) : undefined
      map.adjustZoom(event.scale / pinchScale,anchor)
      pinchScale = event.scale
    }
  }
  function wheel(e: WheelEvent) {
    if (!valid(e)) return
    e.preventDefault()
    if (pinchScale) return
    const delta = e.deltaY * (e.deltaMode===1 ? 15 : e.deltaMode===2 ? 160 : 1)
    const rate = e.ctrlKey ? .012 : .0024
    clearHover()
    map.adjustZoom(Math.exp(Math.max(-.8,Math.min(.8,-delta*rate))),point(e))
  }
  const abort = new AbortController()
  const options = {signal:abort.signal}
  element.addEventListener('pointerdown',begin,options)
  window.addEventListener('pointermove',move,options)
  window.addEventListener('pointerup',end,options)
  window.addEventListener('pointercancel',end,options)
  element.addEventListener('click',click,{...options,capture:true})
  element.addEventListener('wheel',wheel,{...options,passive:false})
  for (const type of ['gesturestart','gesturechange','gestureend']) {
    element.addEventListener(type,pinch,{...options,passive:false})
  }
  return () => abort.abort()
}
