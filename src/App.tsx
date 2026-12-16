import { useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { AtlasNavigation, countryOf } from './domain/atlas.ts'
import type { Atlas, Place } from './domain/atlas.ts'
import { StayStore } from './domain/stays.ts'
import { MapPainter } from './map/MapPainter.ts'
import { mapTheme } from './map/scale.ts'
import { ConfirmDialog, LinkedCityDialog, JournalNotice, PinButton, UnlockDialog } from './components/MapDialogs.tsx'
import { EntryEditor } from './components/EntryEditor.tsx'
import type { Editing } from './components/EntryEditor.tsx'
import type { Journal, LinkedEntry } from './domain/journal.ts'
import { ExportCard, titleFor } from './export/ExportCard.ts'
import { RegionExplorer } from './components/RegionExplorer.tsx'
import type { Filters } from './components/RegionExplorer.tsx'
import { MapPanel } from './components/MapPanel.tsx'
import { ExportDialog } from './components/ExportDialog.tsx'
import { InfoDialog } from './components/InfoDialog.tsx'
import { StatisticsDialog } from './components/StatisticsDialog.tsx'
import { Icon } from './components/Icon.tsx'
import { DisplayControls, LanguageContext, usePreferences } from './components/Preferences.tsx'
import './styles.css'
import './rose.css'

type Origin = { kind:'map' | 'list'; id:string; filters:Filters; scroll:number }
const empty = { query:'', visited:false }

const idle=()=>0
const emptySubscription=()=>()=>{}
type Confirmation = {title:string;body:string;action:string;approve:()=>void}

export function App({ atlas: standard }: { atlas: Atlas }) {
  const [journal,setJournal]=useState<Journal>()
  const atlas=journal?.atlas ?? standard
  const prefs = usePreferences(!!journal)
  const { words,theme } = prefs
  const { t,name } = words
  const standardStore=useMemo(()=>new StayStore(standard),[standard])
  const standardNav=useMemo(()=>new AtlasNavigation(standard),[standard])
  const nav=useMemo(()=>journal ? new AtlasNavigation(atlas) : standardNav,[atlas,journal,standardNav])
  const store=journal?.stays ?? standardStore
  const painter = useMemo(()=>new MapPainter(atlas,store,words,mapTheme(theme,!!journal),journal),[atlas,store,words,theme,journal])
  const revision = useSyncExternalStore(store.subscribe,store.snapshot)
  const detailsRevision=useSyncExternalStore(journal?.subscribe ?? emptySubscription,journal?.snapshot ?? idle)
  const [editing,setEditing]=useState<Editing>()
  const [confirm,setConfirm]=useState<Confirmation>()
  const [cityChoice,setCityChoice]=useState<{city:Place;links:LinkedEntry[]}>()
  const [fitRequest,setFitRequest]=useState(0)
  const [collapsed,setCollapsed]=useState(false)
  const [view,setView] = useState<{area: Place; selected?: Place}>({area:atlas.root})
  const [modal,setModal] = useState<'export'|'info'|'stats'|'gate'|null>(null)
  const [filters,setFilters] = useState<Filters>(empty)
  const [detail,setDetail] = useState<{place:Place; kind:Origin['kind']; failed?:boolean}>()
  const [announcement,setAnnouncement] = useState('')
  const [restore,setRestore] = useState<Origin>()
  const [removed,setRemoved] = useState<{ place: Place; count: number; revision: number }>()
  const history = useRef(new Map<string,Origin>())
  const focus = useRef<'back'|'counter'|'undo'|null>(null)
  const saved=useRef<{view:typeof view;filters:Filters;history:Map<string,Origin>;scroll:number} | null>(null)
  const { area, selected } = view
  const [localCard,setLocalCard] = useState(false)
  const scope = localCard ? area : atlas.root
  const total = store.totalsFor(scope.id)
  // Generate a fresh export whenever another tab edits an open preview.
  const render = useCallback(()=>new ExportCard(painter,scope).render(),[painter,revision,detailsRevision,scope])
  const restored = useCallback(()=>setRestore(undefined),[])

  useEffect(()=>{
    const receive = (event:StorageEvent) => standardStore.receive(event)
    window.addEventListener('storage',receive)
    return ()=>window.removeEventListener('storage',receive)
  },[standardStore])

  useLayoutEffect(()=>{
    document.title=titleFor(!!journal)
  },[journal])

  useEffect(()=>{
    if (!journal) return
    const warn=(event:BeforeUnloadEvent)=>{
      if (journal.unsaved) {event.preventDefault();event.returnValue=true}
    }
    window.addEventListener('beforeunload',warn)
    return ()=>window.removeEventListener('beforeunload',warn)
  },[journal])

  // A late response can populate the atlas, but cannot override newer navigation.
  const enterDetail = useEffectEvent((place:Place, kind:Origin['kind'])=>open(place,kind))
  useLayoutEffect(()=>{
    if (!detail) return
    if (modal || confirm) return setDetail(undefined)
    if (detail.failed) return
    const {place,kind}=detail
    let cancelled=false
    const load=countryOf(atlas,place.id).loadDetail
    if (!load) return enterDetail(place,kind)
    load().then(()=>{
      if (!cancelled) enterDetail(place,kind)
    },()=>{
      if (!cancelled) setDetail({...detail,failed:true})
    })
    return ()=>{ cancelled=true }
  },[atlas,detail,modal,confirm])

  function setMode(next?:Journal) {
    setDetail(undefined)
    setModal(null)
    setEditing(undefined)
    setCityChoice(undefined)
    setConfirm(undefined)
    setRemoved(undefined)
    setRestore(undefined)
    setAnnouncement('')
    focus.current=null
    if (next) {
      saved.current={view,filters,history:history.current,scroll:document.querySelector('.place-list')?.scrollTop ?? 0}
      setView({area:next.atlas.root})
      setFilters(empty)
      history.current=new Map()
    } else {
      const previous=saved.current
      setView(previous?.view ?? {area:standard.root})
      setFilters(previous?.filters ?? empty)
      history.current=previous?.history ?? new Map()
      requestAnimationFrame(()=>{
        const list=document.querySelector('.place-list')
        if (list) list.scrollTop=previous?.scroll ?? 0
      })
      saved.current=null
      journal?.close()
    }
    setJournal(next)
    requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.brand-pin')?.focus({preventScroll:true}))
  }

  async function handlePin() {
    if (!journal) {setModal('gate');return}
    await journal.flush()
    if (!journal.unsaved) return setMode()
    setConfirm({title:t('leaveTitle'),body:t('changesLost'),action:t('discard'),approve:()=>setMode()})
  }

  function overview(fit=false) {
    setDetail(undefined)
    nav.open(atlas.root.id)
    setView({area:atlas.root})
    setFilters(empty)
    setRemoved(undefined)
    setRestore(undefined)
    history.current.clear()
    if (fit) setFitRequest(n=>n+1)
  }

  function requestReset() {
    const count=store.totalsFor(atlas.root.id).stays
    const checked=store.snapshot()
    setConfirm({
      title:t('resetTitle'),body:journal?t('resetEntries',count):t('resetRegular',words.stay(count)),
      action:t('clearAll'),approve:()=>{
        if (checked!==store.snapshot()) return requestReset()
        store.reset()
        overview()
        setAnnouncement(t('cleared'))
      },
    })
  }

  function requestRemoval(place:Place,count:number,approve:()=>void) {
    setConfirm({title:t('removeEntry'),body:t('removeWarning',t(count===1?'entryOne':'entryMany',count),name(place)),action:t('delete'),approve})
  }

  function assignCity(city:Place, link:LinkedEntry) {
    const remove=link.city===city
    journal?.toggleLinkedCity(link,city)
    setCityChoice(undefined)
    open(remove ? area : city,'list')
    setAnnouncement(t(remove?'clearedCity':'linkedCity',name(city),name(link.place)))
  }

  // A tap can refine a country-only link. Keep + available for a separate entry.
  function handleLinkedCity(city:Place) {
    if (!journal || store.direct(city.id) || !atlas.isLeaf(city.id)) return false
    const here=journal.linkedFrom(city.id)
    const links=here.length ? here : journal.linkedFrom(countryOf(atlas,city.id).id)
    if (!links.length) return false
    if (links.length===1 && (!links[0].city || links[0].city===city)) assignCity(city,links[0])
    else setCityChoice({city,links})
    return true
  }

  function open(place: Place, kind: Origin['kind'], approved=false) {
    if (place.parentId && countryOf(atlas,place.id).loadDetail) {
      setDetail({place,kind})
      return
    }
    setDetail(undefined)
    setRestore(undefined)
    setRemoved(undefined)
    if (kind === 'map' && place.parentId &&
      (atlas.isLeaf(place.id) || place.inline || (area === place && place.singlePlace))) {
      if (handleLinkedCity(place)) return
      if (!approved && journal?.hasDetails(place.id)) {
        return requestRemoval(place,store.direct(place.id),()=>open(place,kind,true))
      }
      const count = store.toggle(place.id)
      if (count) {
        nav.open(area.id)
        setView({area:nav.area})
        if (!approved) setRemoved({place,count,revision:store.snapshot()})
        setAnnouncement(t('removed',name(place),words.stay(count)))
        focus.current = approved ? 'counter' : 'undo'
        return
      }
    }
    const origin = { kind, id:place.id, filters, scroll:document.querySelector('.place-list')?.scrollTop || 0 }
    nav.open(place.id)
    if (area !== nav.area) {
      // A search can jump several levels at once. Restore the search at its
      // actual origin and focus the relevant child on intermediate steps.
      let step = nav.area
      while (step.parentId && step.parentId !== area.id) {
        history.current.set(step.id,{kind:'list',id:step.id,filters:empty,scroll:0})
        step = atlas.get(step.parentId)
      }
      history.current.set(step.id,origin)
      setFilters(empty)
      focus.current = 'back'
    }
    if (kind === 'map' && nav.selected) setFilters(empty)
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
    setDetail(undefined)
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
      if (selected) {
        const list = document.querySelector('.place-list')
        const row = list?.querySelector<HTMLElement>('[data-list-id="'+CSS.escape(selected.id)+'"]')
        if (row && list) {
          const frame = list.getBoundingClientRect()
          const box = row.getBoundingClientRect()
          if (box.top<frame.top || box.bottom>frame.bottom || selected.inline) {
            list.scrollTop += box.top-frame.top
          }
        }
      }
      const ids = {counter:'add-stay', back:'return-to-parent', undo:'undo-stay'}
      const target=document.getElementById(ids[focus.current])
      const backup=focus.current==='undo' ? '#compact-undo' : '.sheet-toggle'
      const visible=target?.offsetWidth ? target : document.querySelector<HTMLElement>(backup)
      visible?.focus({preventScroll:true})
      focus.current = null
    }
    if (restore?.kind === 'list') {
      const list = document.querySelector('.place-list')
      if (list) list.scrollTop = restore.scroll
      const target = document.querySelector<HTMLElement>('[data-list-id="'+CSS.escape(restore.id)+'"]')
      const row=target ?? document.querySelector<HTMLElement>('.search input')
      const visible=row?.offsetWidth ? row : document.querySelector<HTMLElement>('.sheet-toggle')
      visible?.focus({preventScroll:true})
      if (row?.offsetWidth) row.scrollIntoView({block:'nearest'})
      setRestore(undefined)
    }
  },[view,restore])

  function change(place: Place, step: 1|-1, approved=false) {
    if (step===-1 && store.linked(place.id) && handleLinkedCity(place)) return
    if (!approved && step===-1 && journal?.hasDetails(place.id,true)) {
      return requestRemoval(place,1,()=>change(place,step,true))
    }
    if (!store.change(place.id,step)) return
    setRemoved(undefined)
    setAnnouncement(name(place)+' · '+words.stay(store.direct(place.id))+'. '+t('total',store.totalsFor(atlas.root.id).stays))
  }

  return <LanguageContext.Provider value={words}><div className="app" data-layout={atlas.definition.layout} data-collapsed={collapsed}
    data-view={area.singlePlace ? 'single' : !area.parentId ? 'root' : 'detail'} onKeyDown={e=>{
    if (e.key==='Escape' && !modal && !confirm && !editing && !cityChoice && (detail || area.parentId)) {
      e.preventDefault()
      if (detail) setDetail(undefined)
      else back()
    }
  }}>
    <header className="masthead">
      <h1 lang="en"><PinButton onPress={handlePin}/>
        <button type="button" className="brand-title" onClick={()=>setModal('stats')}
          title={t('statistics')} aria-label={titleFor(!!journal)+' · '+t('statistics')} aria-haspopup="dialog">
          {journal?'Affairs':'Places'} I’ve <em>slept</em>
        </button>
      </h1>
      <div className="header-actions">
        <button type="button" className="header-info" onClick={()=>setModal('info')} title={t('help')}>
          <Icon name="info" size={18}/>{t('how')}
        </button>
        <DisplayControls {...prefs} onReset={store.totalsFor(atlas.root.id).stays ? requestReset : undefined}/>
        <button type="button" className="export-button" aria-label={t('export')} onClick={()=>{setLocalCard(area!==atlas.root);setModal('export')}} aria-haspopup="dialog">
          <Icon name="image" size={18}/><span>{t('exportShort')}<span className="file-type"> PNG</span></span>
        </button>
      </div>
    </header>
    {journal && <JournalNotice journal={journal}/>}
    {detail && <div className="detail-notice">
      <span role={detail.failed?'alert':'status'}>{name(detail.place)} · {t(detail.failed?'startupFailed':'loadingMap')}</span>
      {detail.failed && <button type="button" onClick={()=>open(detail.place,detail.kind)}>{t('retry')}</button>}
      <button type="button" onClick={()=>setDetail(undefined)}>{t('cancel')}</button>
    </div>}
    <main>
      <MapPanel collapsed={collapsed} painter={painter} area={area} selected={selected} revision={revision+detailsRevision} fitRequest={fitRequest}
        focusMap={restore?.kind==='map'?restore.id:undefined} onRestored={restored}
        onOpen={place=>open(place,'map')} onAreaStay={()=>{
          if (!area.parentId) return
          open(area,'list')
          change(area,1)
        }} onBack={back} onInfo={()=>setModal('info')}/>
      <RegionExplorer area={area} selected={selected} store={store} journal={journal}
        collapsed={collapsed} onCollapse={setCollapsed}
        onEdit={(place,index)=>setEditing({place,index})} onShowLinks={()=>overview(true)}
        filters={filters} setFilters={setFilters} onOpen={place=>open(place,'list')}
        removed={removed?.revision === revision ? removed.place : undefined} onUndo={undo}
        onChange={change} onInfo={()=>setModal('info')}/>
    </main>
    <span className="sr-only" role="status" aria-atomic="true">{announcement}</span>
    {modal==='export' && <ExportDialog render={render} onClose={()=>setModal(null)}
      onStatistics={()=>setModal('stats')}
      choice={area===atlas.root?undefined:{root:name(atlas.root),area:name(area),local:localCard,select:setLocalCard}}
      fileName={journal?'affairs-ive-slept.png':atlas.definition.filename} description={[name(scope),...(atlas.levelForChildren(scope.id)!==atlas.definition.levels.at(-1)?[total.children+' '+words.summaryUnit(atlas,scope,total.children)]:[]),
        total.cities+' '+words.level(atlas.definition.levels.at(-1)!,total.cities===1), words.stay(total.stays)].join(' · ')}/>}
    {modal==='info' && <InfoDialog atlas={atlas} onClose={()=>setModal(null)}/>}
    {modal==='stats' && <StatisticsDialog store={store} journal={journal} theme={painter.theme} onClose={()=>setModal(null)}/>}
    {modal==='gate' && <UnlockDialog atlas={atlas} onReady={setMode} onClose={()=>setModal(null)}/>}
    {confirm && <ConfirmDialog {...confirm} onClose={()=>setConfirm(undefined)}
      onConfirm={()=>{setConfirm(undefined);confirm.approve()}}/>}
    {cityChoice && <LinkedCityDialog {...cityChoice} onClose={()=>setCityChoice(undefined)}
      onSelect={link=>assignCity(cityChoice.city,link)}
      onCreate={()=>{setCityChoice(undefined);open(cityChoice.city,'list');change(cityChoice.city,1)}}/>}
    {editing && journal && <EntryEditor journal={journal} editing={editing} onClose={()=>setEditing(undefined)}
      onSave={()=>{
        setEditing(undefined)
        setAnnouncement(t('detailSaved',name(editing.place)))
      }}/>}
  </div></LanguageContext.Provider>
}
