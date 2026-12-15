import type { Point } from '../domain/atlas.ts'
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

  apply(frame: Frame, size: Size): Frame {
    return {
      x:frame.x*this.factor + size.width*((1-this.factor)/2 + this.x),
      y:frame.y*this.factor + size.height*((1-this.factor)/2 + this.y),
      k:frame.k*this.factor,
    }
  }
}
