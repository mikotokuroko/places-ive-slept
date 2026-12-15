import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AtlasNavigation } from './domain/atlas.ts'
import type { Atlas, Place } from './domain/atlas.ts'
import { StayStore } from './domain/stays.ts'
import { MapPainter } from './map/MapPainter.ts'
import { ExportCard } from './export/ExportCard.ts'
import { RegionExplorer } from './components/RegionExplorer.tsx'
import type { Filters } from './components/RegionExplorer.tsx'
import { MapPanel } from './components/MapPanel.tsx'
import { ExportDialog } from './components/ExportDialog.tsx'
import { InfoDialog } from './components/InfoDialog.tsx'
import { Icon } from './components/Icon.tsx'
import { DisplayControls, LanguageContext, usePreferences } from './components/Preferences.tsx'
import './styles.css'

type Origin = { kind:'map' | 'list'; id:string; filters:Filters; scroll:number }
const empty = { query:'', visited:false }

export function App({ atlas }: { atlas: Atlas }) {
  const prefs = usePreferences()
  const { words,theme } = prefs
  const { t,name } = words
  const nav = useMemo(()=>new AtlasNavigation(atlas),[atlas])
  const store = useMemo(()=>new StayStore(atlas),[atlas])
  const painter = useMemo(()=>new MapPainter(atlas,store,words,theme),[atlas,store,words,theme])
  const revision = useSyncExternalStore(store.subscribe,store.snapshot)
  const [view,setView] = useState<{area: Place; selected?: Place}>({area:atlas.root})
  const [modal,setModal] = useState<'export'|'info'|null>(null)
  const [filters,setFilters] = useState<Filters>(empty)
  const [announcement,setAnnouncement] = useState('')
  const [restore,setRestore] = useState<Origin>()
  const [removed,setRemoved] = useState<{ place: Place; count: number; revision: number }>()
  const history = useRef(new Map<string,Origin>())
  const focus = useRef<'back'|'counter'|'undo'|null>(null)
  const { area, selected } = view
  const [localCard,setLocalCard] = useState(false)
  const scope = localCard ? area : atlas.root
  const total = store.totalsFor(scope.id)
  // Generate a fresh export whenever another tab edits an open preview.
  const render = useCallback(()=>new ExportCard(painter,scope).render(),[painter,revision,scope])
  const restored = useCallback(()=>setRestore(undefined),[])

  useEffect(()=>{
    const receive = (event:StorageEvent) => store.receive(event)
    window.addEventListener('storage',receive)
    return ()=>window.removeEventListener('storage',receive)
  },[store])

  function open(place: Place, kind: Origin['kind']) {
    setRestore(undefined)
    setRemoved(undefined)
    if (kind === 'map' && place.parentId && atlas.isLeaf(place.id)) {
      const count = store.toggle(place.id)
      if (count) {
        nav.open(place.parentId)
        setView({area:nav.area})
        setRemoved({place,count,revision:store.snapshot()})
        setAnnouncement(t('removed',name(place),words.stay(count)))
        focus.current = 'undo'
        return
      }
    }
    const origin = { kind, id:place.id, filters, scroll:document.querySelector('.place-list')?.scrollTop || 0 }
    nav.open(place.id)
    if (area !== nav.area) {
      history.current.set(nav.area.id,origin)
      setFilters(empty)
      focus.current = 'back'
    }
    if (nav.selected || area === nav.area) focus.current = 'counter'
    setView({area:nav.area,selected:nav.selected})
    setAnnouncement(name(place)+' · '+words.stay(store.totalsFor(place.id).stays))
  }

  function undo() {
    if (removed && store.restoreRemoved(removed.place.id,removed.count,removed.revision)) {
      open(removed.place,'list')
    }
  }

  function back() {
    setRemoved(undefined)
    if (!area.parentId) return
    const target = history.current.get(area.id) ?? { kind:'map' as const, id:area.id, filters:empty, scroll:0 }
    nav.back()
    setView({area:nav.area})
    setFilters(target.filters)
    setRestore(target)
    setAnnouncement(name(nav.area))
  }

  useLayoutEffect(()=>{
    if (focus.current) {
      const ids = {counter:'add-stay', back:'return-to-parent', undo:'undo-stay'}
      document.getElementById(ids[focus.current])?.focus({preventScroll:true})
      focus.current = null
    }
    if (restore?.kind === 'list') {
      const list = document.querySelector('.place-list')
      if (list) list.scrollTop = restore.scroll
      const target = document.querySelector<HTMLElement>('[data-list-id="'+CSS.escape(restore.id)+'"]')
      const fallback = document.querySelector<HTMLElement>('.search input')
      ;(target ?? fallback)?.focus({preventScroll:true})
      target?.scrollIntoView({block:'nearest'})
      setRestore(undefined)
    }
  },[view,restore])

  function change(place: Place, step: 1|-1) {
    if (!store.change(place.id,step)) return
    setRemoved(undefined)
    setAnnouncement(name(place)+' · '+words.stay(store.direct(place.id))+'. '+t('total',store.totalsFor(atlas.root.id).stays))
  }

  return <LanguageContext.Provider value={words}><div className="app" onKeyDown={e=>{
    if (e.key==='Escape' && !modal && area.parentId) { e.preventDefault(); back() }
  }}>
    <header className="masthead">
      <h1 lang="en"><img src={import.meta.env.BASE_URL+'assets/mark.svg'} alt=""/>
        <span>Places I’ve <em>slept</em></span>
      </h1>
      <div className="header-actions">
        <button type="button" className="header-info" onClick={()=>setModal('info')} aria-label={t('help')}>
          <Icon name="info" size={18}/>{t('how')}
        </button>
        <DisplayControls {...prefs}/>
        <button type="button" className="export-button" aria-label={t('export')} onClick={()=>{setLocalCard(area!==atlas.root);setModal('export')}} aria-haspopup="dialog">
          <Icon name="image" size={18}/><span>{t('exportShort')}<span className="file-type"> PNG</span></span>
        </button>
      </div>
    </header>
    <main>
      <MapPanel painter={painter} area={area} selected={selected} revision={revision}
        focusMap={restore?.kind==='map'?restore.id:undefined} onRestored={restored}
        onOpen={place=>open(place,'map')} onBack={back} onInfo={()=>setModal('info')}/>
      <RegionExplorer area={area} selected={selected} store={store}
        filters={filters} setFilters={setFilters} onOpen={place=>open(place,'list')}
        removed={removed?.revision === revision ? removed.place : undefined} onUndo={undo}
        onChange={change} onInfo={()=>setModal('info')}/>
    </main>
    <span className="sr-only" role="status" aria-atomic="true">{announcement}</span>
    {modal==='export' && <ExportDialog render={render} onClose={()=>setModal(null)}
      choice={area===atlas.root?undefined:{root:name(atlas.root),area:name(area),local:localCard,select:setLocalCard}}
      fileName={atlas.definition.filename} description={[name(scope),...(scope===atlas.root?[total.children+' '+words.level(atlas.levelForChildren(scope.id),total.children===1)]:[]),
        total.cities+' '+words.level(atlas.definition.levels.at(-1)!,total.cities===1), words.stay(total.stays)].join(' · ')}/>}
    {modal==='info' && <InfoDialog atlas={atlas} onClose={()=>setModal(null)}/>}
  </div></LanguageContext.Provider>
}
