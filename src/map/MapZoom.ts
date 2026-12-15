import type { Bounds, Point } from '../domain/atlas.ts'
import type { Frame, Size } from './framing.ts'

/** Camera adjustments are transient. The exporter always uses the original
 * fitted frame, and zooming never writes to the stay store. */
export class MapZoom {
  private x = 0
  private y = 0
  factor = 1
  readonly limit: number

  constructor(limit=16) {
    this.limit = limit
  }

  adjust(view: Size, by: number, anchor: Point = [view.width/2,view.height/2], pan: Point = [0,0]) {
    const next = Math.max(1,Math.min(this.limit,this.factor*by))
    const ratio = next / this.factor
    const offset = (previous: number, focus: number, move: number, length: number) => {
      const delta = previous*ratio + ((1-ratio)*(focus-length/2)+move)/length
      const edge = (next-1)/2
      return Math.min(edge,Math.max(-edge,delta))
    }
    this.x = offset(this.x,anchor[0],pan[0],view.width)
    this.y = offset(this.y,anchor[1],pan[1],view.height)
    this.factor = next
  }

  /** Constrain the projected world itself, rather than the larger rectangle
   * containing the fit margins. Keep a smaller axis stationary until it fills
   * the canvas. Store the correction so a reversed drag responds immediately. */
  within(frame: Frame, view: Size, bounds: Bounds, canvas: Size): Frame {
    const current = this.apply(frame,view)
    if (this.factor === 1) return current
    const [l,t,r,b] = bounds
    const limit = (start: number,end: number,offset: number,base: number,length: number) => {
      const gap = length - (end-start)*current.k
      if (gap >= 0) {
        const free = length - (end-start)*frame.k
        return gap * Math.max(0,Math.min(1,(base + start*frame.k)/(free || 1))) - start*current.k
      }
      return Math.min(-start*current.k,Math.max(length-end*current.k,offset))
    }
    const x = limit(l,r,current.x,frame.x,canvas.width)
    const y = limit(t,b,current.y,frame.y,canvas.height)
    this.x += (x-current.x)/view.width
    this.y += (y-current.y)/view.height
    return {x,y,k:current.k}
  }

  apply(frame: Frame, size: Size): Frame {
    return {
      x:frame.x*this.factor + size.width*((1-this.factor)/2 + this.x),
      y:frame.y*this.factor + size.height*((1-this.factor)/2 + this.y),
      k:frame.k*this.factor,
    }
  }
}
