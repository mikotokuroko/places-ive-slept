import type { Connection, LineColor, LineStyle } from '../domain/journal.ts'
import type { Bounds } from '../domain/atlas.ts'
import { screen } from './framing.ts'
import type { Frame } from './framing.ts'

export const routeColors: Record<LineColor,[string,string]> = {
  raspberry:['#a42057','#ff94b5'],
  plum:['#541538','#e4bbff'],
  coral:['#b94429','#ffc09b'],
}
const dashes:Record<LineStyle,number[]>={solid:[],dashed:[6,4],dotted:[.3,3.5]}

/** Coordinates come from the same projected country anchors as the labels.
 * Draw in CSS pixels so strokes stay thin as the camera or export resolution changes. */
export function drawConnections(ctx:CanvasRenderingContext2D,lines:Connection[],frame:Frame,bounds:Bounds,night:boolean) {
  if (!lines.length) return
  const top=frame.y+bounds[1]*frame.k, bottom=frame.y+bounds[3]*frame.k
  const left=frame.x+bounds[0]*frame.k, right=frame.x+bounds[2]*frame.k
  ctx.save()
  ctx.beginPath()
  ctx.rect(left,top,right-left,bottom-top)
  ctx.clip()
  ctx.lineCap='round'
  ctx.lineJoin='round'
  for (const line of lines) {
    const [x,y]=screen(frame,line.from.labelPoint ?? line.from.point)
    const [u,v]=screen(frame,line.to.labelPoint ?? line.to.point)
    const dx=u-x,dy=v-y
    const curve=Math.min(Math.hypot(dx,dy)*.32,200*frame.k**.25)
    const sideways=Math.abs(dx)<Math.abs(dy) ? curve*.65 : 0
    const cx=Math.max(left+3,Math.min(right-3,(u+x)/2+sideways))
    const cy=Math.min(bottom-3,Math.max(top+3,(v+y)/2-curve))
    const color=routeColors[line.color][Number(night)]
    ctx.beginPath()
    ctx.moveTo(x,y)
    ctx.quadraticCurveTo(cx,cy,u,v)
    ctx.setLineDash(dashes[line.style])
    ctx.strokeStyle=night ? '#351125b0' : '#fff9f4b0'
    ctx.lineWidth=2.7
    ctx.stroke()
    ctx.strokeStyle=color
    ctx.lineWidth=1.35
    ctx.stroke()
    ctx.setLineDash([])
    for(const [px,py] of [[x,y],[u,v]]) {
      ctx.beginPath()
      ctx.arc(px,py,2.65,0,2*Math.PI)
      ctx.fillStyle=color
      ctx.fill()
      ctx.strokeStyle=night?'#301021':'#fff8f3'
      ctx.lineWidth=1
      ctx.stroke()
    }
  }
  ctx.restore()
}
