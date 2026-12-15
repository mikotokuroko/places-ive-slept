import { useLayoutEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import type { Place, Point } from '../domain/atlas.ts'
import { connectGestures } from '../map/gestures.ts'
import { MapController } from '../map/MapController.ts'
import type { MapZoom } from '../map/MapZoom.ts'
import type { Placement } from '../map/MapController.ts'
import type { MapPainter } from '../map/MapPainter.ts'
import { scaleFor } from '../map/scale.ts'
import { Icon } from './Icon.tsx'

interface Props {
  collapsed: boolean
  painter: MapPainter
  area: Place
  selected?: Place
  revision: number
  focusMap?: string
  onRestored: () => void
  onOpen: (place: Place) => void
  onAreaStay: () => void
  onBack: () => void
  onInfo: () => void
  fitRequest: number
}

function localPoint(e: MouseEvent<HTMLCanvasElement>): Point {
  const { left, top } = e.currentTarget.getBoundingClientRect()
  return [e.clientX-left,e.clientY-top]
}

function Legend({ painter }: { painter:MapPainter }) {
  const { t } = painter.words
  return <div className="legend" role="group" aria-label={t('legend')}>
    <span>{t('staysShort')}</span>
    {scaleFor(painter.theme).map(band => <span key={band.from}>
      <i style={{ backgroundColor:band.fill }}/>{band.label}
    </span>)}
  </div>
}

export function MapPanel({ collapsed, painter, area, selected, revision, focusMap, onRestored, onOpen, onAreaStay, onBack, onInfo, fitRequest }: Props) {
  const { atlas, words } = painter
  const { t,name } = words
  const locale = words.placeLocale(atlas)
  const canvas = useRef<HTMLCanvasElement>(null)
  const controller = useRef<MapController | undefined>(undefined)
  const cameras = useRef(new WeakMap<object,Map<string,MapZoom>>())
  const fit = useRef(fitRequest)
  const buttons = useRef(new Map<string,HTMLButtonElement>())
  const [placement,setPlacement] = useState<Placement>({labels:[],scale:0})
  const zoomButton=useRef<HTMLButtonElement>(null)
  const [tool,setTool]=useState<'zoom'|null>(null)
  const [hover,setHover] = useState<Place>()
  const [keyboardId,setKeyboardId] = useState<string>()
  const { labels,zoom=1 } = placement
  const pannable = atlas.definition.layout === 'global'
  const tabId = labels.find(l=>l.place.id===keyboardId && l.visible)?.place.id ??
    labels.find(l=>l.place===selected && l.visible)?.place.id ?? labels.find(l=>l.visible)?.place.id ?? labels[0]?.place.id
  const popup = labels.find(l => l.place.id === hover?.id)

  useLayoutEffect(() => {
    const saved=cameras.current.get(painter.store) ?? new Map<string,MapZoom>()
    cameras.current.set(painter.store,saved)
    const map = new MapController(canvas.current!,painter,setPlacement,saved)
    controller.current = map
    const detach = pannable ? connectGestures(canvas.current!.parentElement!,map,()=>setHover(undefined)) : undefined
    return () => { detach?.(); map.destroy() }
  },[painter])

  useLayoutEffect(() => {
    if (fitRequest!==fit.current) {
      fit.current=fitRequest
      controller.current?.fitOnNextDraw(area.id)
    }
    controller.current?.update({ area, selected: selected?.id, hover:hover?.id })
  },[area,selected,hover,revision,painter,fitRequest,tool])

  // Redraw in the same frame as the sheet change, before a browser can
  // stretch the previous canvas backing store to the new viewport.
  useLayoutEffect(()=>controller.current?.syncSize(),[collapsed])
  useLayoutEffect(()=>setTool(null),[area,painter.store])

  useLayoutEffect(() => {
    if (focusMap && labels.some(l => l.place.id === focusMap)) {
      const button = buttons.current.get(focusMap)
      button?.focus({preventScroll:true})
      if (button) onRestored()
    }
  },[focusMap,labels,onRestored])

  function closeZoom() {
    setTool(null)
    if (zoomButton.current?.offsetWidth) zoomButton.current.focus({preventScroll:true})
  }

  function enter(place?: Place) {
    if (!place) return
    setHover(undefined)
    onOpen(place)
  }

  function leaveArea() {
    setHover(undefined)
    onBack()
  }

  function activateCanvas(event: MouseEvent<HTMLCanvasElement>) {
    // While morphing, a temporary miss is not a request to leave the area.
    if (event.currentTarget.dataset.moving !== 'false' || !controller.current) return
    const place = controller.current.hit(localPoint(event))
    if (place) enter(place)
    else if (area.parentId) {
      if (controller.current.inDestinationArea(localPoint(event))) {
        setHover(undefined)
        onAreaStay()
      } else leaveArea()
    }
  }

  function scaleBy(factor: number, id?: string) {
    // Zoom around what the user can see. After a pan the selected place
    // may be far outside the viewport.
    const target = labels.find(label=>label.place.id === (id ?? selected?.id) && (id || label.visible)) ??
      labels.find(label=>label.place.id === selected?.parentId && label.visible) ??
      labels.find(label=>label.direct === 'destination' && label.visible && label.count)
    controller.current?.adjustZoom(factor,target?.anchor)
  }

  function move(e: KeyboardEvent<HTMLButtonElement>, id: string) {
    if (pannable && ['+','=','-','0'].includes(e.key)) {
      e.preventDefault()
      if (e.key === '0') controller.current?.resetZoom()
      else scaleBy(e.key === '-' ? 1/1.55 : 1.55,id)
      return
    }
    const directions: Record<string,Point> = { ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1] }
    const index = labels.findIndex(l => l.place.id===id)
    if (index === -1) return
    let next
    if (e.key === 'Home') next = labels[0]
    else if (e.key === 'End') next = labels.at(-1)
    else if (e.key in directions) {
      const [dx,dy] = directions[e.key]
      const [x,y] = labels[index].anchor
      next = labels.map(l => {
        const u=l.anchor[0]-x, v=l.anchor[1]-y
        const distance=u*dx+v*dy, side=Math.abs(u*dy-v*dx)
        return { item:l, score: distance>0 ? Math.hypot(distance,side)+side*1.6 : Infinity }
      }).filter(n => Number.isFinite(n.score)).sort((a,b) => a.score-b.score)[0]?.item
    } else return
    e.preventDefault()
    if (next) {
      if (pannable) controller.current?.reveal(next.anchor)
      buttons.current.get(next.place.id)?.focus({preventScroll:true})
    }
  }

  const parent = area.parentId ? atlas.get(area.parentId) : undefined
  return <section className="map-panel" aria-label={t('map')} data-tool={tool}
    onKeyDown={e=>{if(tool && e.key==='Escape'){e.stopPropagation();closeZoom()}}}
    onPointerDownCapture={e=>{
      if (tool && !(e.target as Element).closest('.map-zoom,.zoom-toggle,.legend')) setTool(null)
    }}>
    <div className="map-viewport" data-zoom={zoom.toFixed(3)} onMouseLeave={()=>setHover(undefined)}>
      <canvas ref={canvas} aria-hidden="true" className={hover ? 'is-hot' : parent ? 'can-return' : ''}
        onClick={activateCanvas}
        onMouseMove={e=>{if (!e.buttons) setHover(controller.current?.hit(localPoint(e)))}}
      />
      {pannable && <button type="button" ref={zoomButton} className="zoom-toggle" aria-label={t('mapZoom')}
        aria-expanded={tool==='zoom'} onClick={()=>setTool(tool==='zoom'?null:'zoom')}>
        <Icon name={tool==='zoom'?'close':'magnify'} size={20}/>
      </button>}
      {pannable && <div className="map-zoom" role="group" aria-label={t('mapZoom')}>
        <button type="button" aria-label={t('zoomIn')} title={t('zoomIn')} disabled={zoom>=(parent ? 16 : 96)}
          onClick={()=>scaleBy(1.55)}><Icon name="plus" size={20}/></button>
        <button type="button" aria-label={t('zoomOut')} title={t('zoomOut')} disabled={zoom<=1}
          onClick={()=>scaleBy(1/1.55)}><Icon name="minus" size={20}/></button>
        <button type="button" aria-label={t('fitMap')} title={t('fitMap')}
          onClick={()=>{controller.current?.resetZoom();closeZoom()}}><Icon name="fit" size={17}/></button>
      </div>}
      {parent && <button type="button" id="return-to-parent" className="back"
        title={t('back')+(words.language==='en'?' ':'')+name(parent)}
        onClick={leaveArea}>
        <Icon name="left" size={18}/>
        <span className="sr-only">{t('back')}{words.language === 'en' && ' '}<bdi lang={locale}>{name(parent)}</bdi></span>
      </button>}
      <div className="map-targets" role="group" aria-label={t('mapPlaces')} aria-describedby="map-keys">
        <span id="map-keys" className="sr-only">{t('mapKeys')}</span>
        {labels.map(l => <button key={l.place.id} type="button" data-map-id={l.place.id}
          tabIndex={l.place.id === tabId ? 0 : -1}
          aria-label={name(l.place)+', '+words.stay(l.count)}
          aria-pressed={atlas.isLeaf(l.place.id) || l.place.inline || (l.place === area && area.singlePlace) ? l.count > 0 : undefined}
          aria-current={selected===l.place?'true':undefined}
          className={'map-target'+(l.visible?'':' no-caption')}
          ref={b=>{if(b) buttons.current.set(l.place.id,b); else buttons.current.delete(l.place.id)}}
          style={{left:l.x, top:l.y, width:l.width, height:l.height}}
          onMouseEnter={()=>setHover(l.place)}
          onMouseLeave={()=>setHover(undefined)}
          onFocus={e=>{setKeyboardId(l.place.id); if (e.target.matches(':focus-visible')) setHover(l.place)}}
          onBlur={()=>setHover(undefined)}
          onKeyDown={e=>move(e,l.place.id)}
          onClick={()=>enter(l.place)}><span className="sr-only" lang={locale}>{l.text}</span></button>)}
      </div>
      {popup && (!popup.visible || document.activeElement===buttons.current.get(popup.place.id)) && <div aria-hidden="true" className="map-tip" style={{
        left:'clamp(86px, '+(popup.x+popup.width/2)+'px, calc(100% - 86px))',
        top:popup.y>61 ? popup.y-50 : popup.y+popup.height+8,
      }}><strong lang={locale}>{name(popup.place)}</strong></div>}
    </div>
    <div className="map-foot">
      <Legend painter={painter}/>
      <button type="button" className="map-info" title={t('mapInfo')} aria-label={t('sourcesPrivacy')} onClick={onInfo}>
        <Icon name="info" size={18}/>
      </button>
    </div>
  </section>
}
