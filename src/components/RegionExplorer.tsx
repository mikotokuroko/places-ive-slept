import { useSheetHandle } from './useSheetHandle.ts'
import type { Place } from '../domain/atlas.ts'
import { MAX_COUNT } from '../domain/stays.ts'
import type { Journal } from '../domain/journal.ts'
import { rating, ratingMax } from '../domain/journal.ts'
import type { StayStore } from '../domain/stays.ts'
import { stayStyle } from '../map/scale.ts'
import { useLabels } from './Preferences.tsx'
import { Icon } from './Icon.tsx'
import './Landmarks.css'

export interface Filters { query: string; visited: boolean }
interface ExplorerProps {
  area: Place
  selected?: Place
  removed?: Place
  onUndo: () => void
  store: StayStore
  filters: Filters
  setFilters: (filters: Filters) => void
  onOpen: (place: Place) => void
  onChange: (place: Place, step: 1 | -1) => void
  onInfo: () => void
  journal?: Journal
  onEdit: (place:Place,index:number)=>void
  onShowLinks: ()=>void
  collapsed: boolean
  onCollapse: (collapsed:boolean)=>void
}

function Shape({ place, count }: { place: Place; count: number }) {
  const {journal}=useLabels()
  if (!place.bounds || !place.geometry) return <span className={'city-dot' + (count ? ' recorded' : '')}/>
  const [x,y,x2,y2] = place.bounds
  return <svg aria-hidden="true" className="shape" viewBox={[x,y,x2-x,y2-y].join(' ')}>
    <path d={place.geometry} vectorEffect="non-scaling-stroke" fillRule="evenodd"
      fill={count ? stayStyle(count,journal?'rose':'light').fill : '#d9d7c6'} stroke={journal ? 'var(--muted)' : count ? '#724c34' : '#928b70'}
      strokeWidth="0.8" strokeLinejoin="round"/>
  </svg>
}

export function StayControls({ place, store, onChange }: {
  place: Place
  store: StayStore
  onChange: ExplorerProps['onChange']
}) {
  const {t,name} = useLabels()
  const direct = store.direct(place.id)
  const count = direct + (store.atlas.isLeaf(place.id) ? store.linked(place.id) : 0)
  const only = !store.atlas.countsAsCity(place.id)
  const label = name(place)+(only ? ' ('+t('unspecified')+')' : '')
  return <div className="stay-controls" role="group" aria-label={t('counter',label)+' · '+count}>
    <button type="button" aria-label={t('remove',label)} disabled={!count}
      onClick={()=>onChange(place,-1)}><Icon name="minus"/></button>
    <span className="counter" aria-hidden="true">{count}</span>
    <button type="button" id="add-stay" aria-label={t('add',label)} disabled={direct >= MAX_COUNT}
      onClick={()=>onChange(place,1)}><Icon name="plus"/></button>
  </div>
}

export function RegionExplorer({ area, selected, removed, onUndo, store, filters, setFilters, onOpen, onChange, onInfo, journal, onEdit, onShowLinks, collapsed, onCollapse }: ExplorerProps) {
  const handle=useSheetHandle(collapsed,onCollapse,area.id)
  const { atlas } = store
  const words = useLabels()
  const { t,name } = words
  const locale = words.placeLocale(atlas)
  const { levels } = atlas.definition
  const root = area === atlas.root
  const worldwide = root && atlas.definition.layout === 'global'
  const noChildren = !atlas.children(area.id).length
  const stats = store.totalsFor(area.id)
  const level = atlas.levelForChildren(area.id)
  const leafLevel = levels.at(-1)
  const searchText = worldwide ? t('globalSearch') : leafLevel && leafLevel !== level
    ? t('searchAll',words.level(level),words.level(leafLevel)) : t('search',words.level(level))
  const areaLabel = area.parentId === atlas.root.id && words.language!=='en' && atlas.definition.layout==='global'
    ? t('globalSummary') : words.level(area.parentId ? atlas.levelForChildren(area.parentId) : level,true)
  const unit = words.level(level,true)
  const headingLabel = areaLabel.charAt(0).toUpperCase()+areaLabel.slice(1)
  const childLabel = unit.charAt(0).toUpperCase()+unit.slice(1)
  const target = selected ?? area
  const direct=store.direct(target.id)
  const incoming=journal?.linkedFrom(target.id) ?? []
  const source=!direct && incoming.length===1 && incoming[0].city===target ? incoming[0] : undefined
  const details=source ? journal?.entry(source.place.id,source.index) : journal?.entry(target.id,direct)
  const grade=rating(details?.scores)
  const actionLabel = source ? t('incoming',name(source.place)) : t(journal?.hasDetails(target.id)?'editDetails':'addDetails')
  const showConnections=!!journal && (incoming.length>0 || journal.hasLinks(target.id))
  const selection = selected?.inline ? selected.id : selected?.parentId
  const matches = atlas.search(area.id, filters.query)
    .flatMap(item=>!filters.query && item.inline && item.id===selection
      ? [item,...atlas.children(item.id)] : [item])
    .filter(item => !filters.visited || store.totalsFor(item.id).stays)
  const storageNote = store.status==='saved' ? null : t(store.status)
  const scopeCount = !root && level !== leafLevel
    ? stats.children+' '+words.level(level,stats.children===1)+' · ' : ''
  return <section className={'explorer '+(root?'overview':'detail')} aria-label={t('explorer')}>
    <div className="heading-row">
      <div className="collapsed-summary">
        <bdi lang={locale}>{journal && selected ? name(area)+' / '+name(target) : name(target)}</bdi>
        {removed
          ? <button type="button" id="compact-undo" onClick={onUndo} aria-label={t('undo',name(removed))}>{t('shortUndo')}</button>
          : (!journal || root) && <span>{words.stay(store.totalsFor(target.id).stays)}</span>}
      </div>
      <div className="landscape">
        {area.illustration && <svg className="destination-art" viewBox="0 0 216 120"
          preserveAspectRatio="xMaxYMax meet" aria-hidden="true" focusable="false">
          <use href={area.illustration}/>
        </svg>}
        <h2 lang={locale} className={name(area).length>20?'long':name(area).length>8?'medium':''}>{name(area)}</h2>
        {journal && selected && <bdi className="entry-place" lang={locale}>{name(target)}</bdi>}
        {!area.singlePlace && <p>{worldwide ? t('globalSelect') : root ? t('select',unit) : scopeCount+words.stay(stats.stays)}</p>}
      </div>
      {root && <dl className="totals">
        <div><dt>{worldwide ? t('globalSummary') : words.level(level)}</dt><dd data-stat="regions">{stats.children}<small> / {atlas.children(area.id).length}</small></dd></div>
        <div><dt>{words.level(leafLevel!)}</dt><dd data-stat="cities">{stats.cities}</dd></div>
        <div><dt>{t('stays')}</dt><dd data-stat="stays">{stats.stays}</dd></div>
      </dl>}
      <button ref={handle} type="button" className="sheet-toggle" aria-expanded={!collapsed}
        aria-label={t(collapsed?'expandPanel':'collapsePanel')}/>
    </div>

    {!root && <div className="edit-box">
      {grade && !removed && <strong className="stay-rating" aria-hidden="true">{grade}<small>/{ratingMax}</small></strong>}
      <div className="stay-row">
        <div className="stay-name">
          {area.singlePlace ? <strong>{t('stays')}</strong> : selected
            ? <><span className="micro-label">{t('stayedIn')}</span><bdi lang={locale}>{name(target)}</bdi></>
            : <><strong>{t('areaOnly',headingLabel)}</strong><span>{t('unknown',childLabel)}</span></>}
        </div>
        <StayControls place={target} store={store} onChange={onChange}/>
      </div>
      {journal && !removed && (direct>0 || showConnections) && <div className="entry-actions">
        {(direct>0 || source) && <button type="button" className="entry-open" onClick={()=>source ? onEdit(source.place,source.index) : onEdit(target,direct)}
          title={actionLabel} aria-label={grade ? actionLabel+' · '+t('ratings')+' '+grade+'/'+ratingMax : actionLabel}>
          <Icon name="edit" size={18}/>
        </button>}
        {showConnections && <button type="button" className="show-links" onClick={onShowLinks}
          aria-label={t('viewLinks')} title={t('viewLinks')}>
          <Icon name="link" size={18}/>
        </button>}
        {incoming.length>0 && !source && <div className="link-origins">{incoming.map(({place,index})=>
          <button key={place.id+'-'+index} type="button" onClick={()=>onEdit(place,index)}>
            {t('incoming',name(place))}{store.direct(place.id)>1?' · '+index:''}
          </button>)}</div>}
      </div>}
      {!journal && !selected && !removed && !noChildren && store.isAssignable(area.id) && <p className="edit-note">{t('assign',unit)}</p>}
      {removed && <button type="button" id="undo-stay" className="undo-stay" onClick={onUndo}>
        {t('undo',name(removed))}
      </button>}
    </div>}

    {area.singlePlace ? null : noChildren ? <p className="no-cities">{t('noCities')}</p> : <>
    <div className="place-tools">
      <div className="search" data-compact={t('findPlace')}>
        <Icon name="search" size={19}/>
        <input type="search" aria-label={searchText} placeholder={searchText}
          value={filters.query} onChange={e=>setFilters({...filters,query:e.target.value})}
          autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck={false}
          onKeyDown={e=>{
            if (e.nativeEvent.isComposing) return
            if (e.key === 'Escape' && filters.query) {
              e.stopPropagation(); e.preventDefault()
              setFilters({...filters,query:''})
            }
            if (e.key === 'Enter' && matches.length) {
              e.preventDefault()
              onOpen(matches[0])
            }
          }}/>
        {filters.query && <button type="button" aria-label={t('clear')}
          onClick={()=>setFilters({...filters,query:''})}><Icon name="close" size={17}/></button>}
      </div>
      <div className="list-heading">
        <h3>{filters.query ? t('results') : worldwide ? t('globalTitle') : words.level(level)}</h3>
        <button type="button" className="visited-switch" aria-label={t('visited')} aria-pressed={filters.visited}
          onClick={()=>setFilters({...filters,visited:!filters.visited})}>
          <span>{filters.visited && <Icon name="check" size={14}/>}</span>
          <b className="filter-full">{t('visited')}</b><b className="filter-short">{t('visitedShort')}</b>
        </button>
      </div>
    </div>

    <ul className="place-list" key={area.id+':'+filters.query+':'+filters.visited} aria-label={words.level(level)}>
      {matches.map(item=>{
        const count = store.totalsFor(item.id).stays
        const leaf = atlas.isLeaf(item.id) || !!item.inline
        const parent = item.parentId && item.parentId!==area.id ? atlas.get(item.parentId) : undefined
        const nested = !filters.query && parent && parent.inline
        return <li key={item.id} className={(item===selected?'selected ':'')+(nested?'nested':'')}>
          <button type="button" className="place-open" data-list-id={item.id}
            aria-label={[name(item),parent && name(parent),words.stay(count)].filter(Boolean).join(' · ')}
            aria-current={item===selected?'true':undefined}
            onClick={()=>onOpen(item===selected ? area : item)}>
            <Shape place={item} count={count}/>
            <bdi lang={locale}>{name(item)}</bdi>
            {count>0 && <span className="row-count"> ×{count}</span>}
            {parent && !nested && <span className="parent-name" lang={locale}>{name(parent)}</span>}
            {!leaf && <Icon name="right" size={17}/>}
          </button>
          {leaf && <button type="button" className="row-add" aria-label={t('quick',name(item))}
            disabled={store.direct(item.id) >= MAX_COUNT}
            onClick={()=>{
              if ((item.parentId===area.id || nested) && item!==selected) onOpen(item)
              onChange(item,1)
            }}><Icon name="plus" size={17}/></button>}
        </li>
      })}
      {!matches.length && <li className="empty-list">
        <p>{filters.visited && !filters.query ? t('empty') : t('noMatch')}</p>
        <button type="button" onClick={()=>setFilters({query:'',visited:false})}>{t('showAll',words.level(level))}</button>
      </li>}
    </ul>
    </>}

    {storageNote && <button type="button" className="storage notice" onClick={onInfo}>
      <Icon name="lock" size={15}/><span role="status">{storageNote}</span>
    </button>}
  </section>
}
