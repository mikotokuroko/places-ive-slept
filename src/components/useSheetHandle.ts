import { useLayoutEffect, useRef } from 'react'

/** A non-modal inspector. The map remains interactive in both positions.
 * Only the grabber can start a pull, so vertical list scrolling is independent. */
export function useSheetHandle(collapsed:boolean, change:(next:boolean)=>void, areaId:string) {
  const handle=useRef<HTMLButtonElement>(null)
  // Pointer-up can settle synchronously in reduced motion. A browser click
  // still follows that same drag, even after the effect has reattached.
  const ignoreClick=useRef(false)

  useLayoutEffect(()=>{
    const button=handle.current!
    const sheet=button.closest<HTMLElement>('.explorer')!
    const main=sheet.parentElement!
    const map=main.querySelector<HTMLElement>('.map-panel')!
    const reduce=window.matchMedia('(prefers-reduced-motion: reduce)')
    let touch:{id:number;start:number;offset:number;last:number;time:number}|undefined
    let distance=0, y=0, velocity=0, frame=0
    let dragging=false

    const paint=(value:number)=>{
      y=value
      sheet.style.transform='translate3d(0,'+value+'px,0)'
    }
    function begin() {
      cancelAnimationFrame(frame)
      frame=0
      if (main.dataset.sliding) return
      // Measure only once. Keep the camera at its current size and draw
      // additional land beneath the sheet instead of resizing on each move.
      map.style.height=map.clientHeight+'px'
      main.dataset.sliding='true'
      distance=Math.max(0,sheet.offsetHeight-parseFloat(getComputedStyle(sheet).minHeight))
      paint(collapsed?distance:0)
    }
    function cleanup() {
      cancelAnimationFrame(frame)
      frame=0
      touch=undefined
      sheet.style.removeProperty('transform')
      map.style.removeProperty('height')
      delete main.dataset.sliding
    }
    function settle(closed:boolean, speed=0) {
      if (!main.dataset.sliding) begin()
      const target=closed?distance:0
      const delta=y-target
      const start=performance.now()
      const momentum=Math.max(-3,Math.min(3,speed))
      const animate=(time:number)=>{
        // Critically damped motion, seeded by release speed in px/ms.
        const dt=Math.max(0,time-start)
        const remaining=(delta+(momentum+.027*delta)*dt)*Math.exp(-.027*dt)
        if (reduce.matches || !distance || Math.abs(remaining)<.4 || dt>=360) {
          cleanup()
          if (closed!==collapsed) change(closed)
          return
        }
        paint(Math.max(0,Math.min(distance,target+remaining)))
        frame=requestAnimationFrame(animate)
      }
      animate(start)
    }
    function down(e:PointerEvent) {
      if (!e.isPrimary || e.button!==0) return
      ignoreClick.current=dragging=false
      velocity=0
      if (frame) begin()
      touch={id:e.pointerId,start:e.clientY,offset:main.dataset.sliding?y:0,last:e.clientY,time:e.timeStamp}
      button.setPointerCapture(e.pointerId)
    }
    function move(e:PointerEvent) {
      if (!touch || touch.id!==e.pointerId) return
      const dy=e.clientY-touch.start
      if (!dragging) {
        if (Math.abs(dy)<5) return
        begin()
        touch.offset=y
        dragging=ignoreClick.current=true
      }
      const elapsed=Math.max(1,e.timeStamp-touch.time)
      velocity=(e.clientY-touch.last)/elapsed
      touch.last=e.clientY
      touch.time=e.timeStamp
      const next=touch.offset+dy
      const bounded=Math.min(distance,Math.max(0,next))
      paint(bounded+Math.max(-10,Math.min(10,(next-bounded)*.13)))
    }
    function up(e:PointerEvent) {
      if (!touch || touch.id!==e.pointerId) return
      const speed=e.timeStamp-touch.time<85?velocity:0
      touch=undefined
      if (e.type!=='pointerup') {
        if (main.dataset.sliding) settle(collapsed)
      } else if (dragging) {
        const fling=!reduce.matches && Math.abs(speed)>.48
        settle(fling?speed>0:y>=distance*(collapsed ? .57 : .43),speed)
      }
    }
    function click(e:MouseEvent) {
      if (ignoreClick.current && e.detail) {ignoreClick.current=false;return}
      if (!button.offsetWidth) return
      cancelAnimationFrame(frame)
      settle(!collapsed)
    }

    const events={pointerdown:down,pointermove:move,pointerup:up,pointercancel:up,lostpointercapture:up,click}
    const abort=new AbortController()
    for(const [event,listener] of Object.entries(events)) {
      button.addEventListener(event,listener as EventListener,{signal:abort.signal})
    }
    window.addEventListener('resize',cleanup,{signal:abort.signal})
    return ()=>{abort.abort();cleanup()}
  },[collapsed,change,areaId])
  return handle
}
