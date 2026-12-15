import type { Place } from '../domain/atlas.ts'
import type { StayStore } from '../domain/stays.ts'
import type { Journal } from '../domain/journal.ts'
import { ratingMax } from '../domain/journal.ts'
import { Dialog } from './MapDialogs.tsx'
import { Icon } from './Icon.tsx'
import { useLabels } from './Preferences.tsx'
import './StatisticsDialog.css'

function Bar({label,value,max,score=false}:{label:string;value?:number;max:number;score?:boolean}) {
  return <li>
    <span>{label}</span>
    <i aria-hidden="true"><i style={{width:((value ?? 0)/max)*100+'%'}}/></i>
    <b>{score ? value?.toFixed(1) ?? '–' : value}</b>
  </li>
}

function JournalStats({journal}:{journal:Journal}) {
  const {t}=useLabels()
  const stats=journal.statistics()
  return <>
    <dl className="entry-breakdown">
      {(['female','male','mixed'] as const).map(key=><div key={key}>
        <dt title={t(key)}>{key==='mixed' ? t(key) : <><Icon name={key}/><span className="sr-only">{t(key)}</span></>}</dt>
        <dd>{stats[key]}</dd>
      </div>)}
    </dl>
    <section className="rating-summary">
      <div>
        <h3>{t('averageRating')}</h3>
        <small>{stats.rated ? t('ratedCount',stats.rated) : t('unrated')}</small>
      </div>
      <strong>{stats.average?.toFixed(1) ?? '–'}<small>/{ratingMax}</small></strong>
      <ul>{stats.categories.map(({key,value})=>
        <Bar key={key} label={t(key==='appearance'?'looks':key)} value={value} max={ratingMax} score/>
      )}</ul>
    </section>
  </>
}

export function StatisticsDialog({store,journal,onClose}:{
  store:StayStore;journal?:Journal;onClose:()=>void
}) {
  const words=useLabels()
  const {t,name,language}=words
  const {atlas}=store
  const root=atlas.root.id
  const global=atlas.definition.layout==='global'
  const totals=store.totalsFor(root)
  const areas=atlas.children(root)
  const top=(places:readonly Place[])=>places
    .map(place=>({id:place.id,label:name(place),value:store.totalsFor(place.id).stays}))
    .filter(row=>row.value>0)
    .sort((a,b)=>b.value-a.value || a.label.localeCompare(b.label,language))
    .slice(0,3)
  const cities=atlas.descendants(root).filter(p=>atlas.countsAsCity(p.id) && store.totalsFor(p.id).cities)
  const lists=[
    {title:t(global?'topCountries':'topRegions'),rows:top(areas)},
    {title:t('topCities'),rows:top(cities)},
  ]
  return <Dialog className="info-dialog statistics-dialog" onClose={onClose}>
    <header>
      <h2 id="dialog-title" lang={journal?'en':language} tabIndex={-1} data-initial>{t('statistics')}</h2>
      <button type="button" onClick={onClose} aria-label={t('closeStats')}><Icon name="close"/></button>
    </header>
    <dl className="stats-totals">
      <div><dt>{global ? t('globalSummary') : words.level(atlas.levelForChildren(root))}</dt><dd>{totals.children}</dd></div>
      <div><dt>{words.level(atlas.definition.levels.at(-1)!)}</dt><dd>{totals.cities}</dd></div>
      <div><dt>{t('stays')}</dt><dd>{totals.stays}</dd></div>
    </dl>
    {journal && <JournalStats journal={journal}/>}
    {lists.map(({title,rows})=>rows.length>0 && <section key={title}>
      <h3>{title}</h3>
      <ul>{rows.map(row=><Bar key={row.id} label={row.label} value={row.value} max={totals.stays}/>)}</ul>
    </section>)}
    {!totals.stays && <p className="stats-empty">{t('statsEmpty')}</p>}
  </Dialog>
}
