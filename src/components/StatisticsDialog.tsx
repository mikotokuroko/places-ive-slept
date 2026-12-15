import { useState } from 'react'
import type { StayStore } from '../domain/stays.ts'
import { ratingMax } from '../domain/journal.ts'
import type { Journal } from '../domain/journal.ts'
import { statisticsSummary } from '../domain/statistics.ts'
import type { StatisticsSummary } from '../domain/statistics.ts'
import { renderStatistics } from '../export/StatisticsCard.ts'
import type { MapTheme } from '../map/scale.ts'
import { Dialog } from './MapDialogs.tsx'
import { ExportDialog } from './ExportDialog.tsx'
import { Icon } from './Icon.tsx'
import { useLabels } from './Preferences.tsx'
import './StatisticsDialog.css'

function Bar({label,text,ratio}:{label:string;text:string;ratio:number}) {
  return <li>
    <span>{label}</span>
    <i aria-hidden="true"><i style={{width:(ratio*100)+'%'}}/></i>
    <b>{text}</b>
  </li>
}

function JournalStats({ratings}:{ratings:NonNullable<StatisticsSummary['ratings']>}) {
  const {highest}=ratings
  return <>
    <dl className="entry-breakdown">
      {ratings.breakdown.map(({key,label,value})=><div key={key}>
        <dt title={label}>{key==='mixed' ? label : <><Icon name={key}/><span className="sr-only">{label}</span></>}</dt>
        <dd>{value}</dd>
      </div>)}
    </dl>
    <section className="rating-summary">
      <div>
        <h3>{ratings.title}</h3>
        <small>{ratings.count}</small>
      </div>
      <strong>{ratings.score}<small>/{ratingMax}</small></strong>
      <ul>{ratings.categories.map(row=><Bar key={row.id} {...row}/>)}</ul>
    </section>
    {highest && <section className="highest-rated">
      <div>
        <h3>{highest.title}</h3>
        <p>{highest.names}</p>
      </div>
      <strong>{highest.score}<small>/{ratingMax}</small></strong>
    </section>}
  </>
}

export function StatisticsDialog({store,journal,theme,onClose}:{
  store:StayStore;journal?:Journal;theme:MapTheme;onClose:()=>void
}) {
  const words=useLabels()
  const {t,language}=words
  const [exporting,setExporting]=useState(false)
  const summary=statisticsSummary(store,words,journal)
  const {title,totals,ratings,lists,empty}=summary
  return <>
    <Dialog className="info-dialog statistics-dialog" onClose={onClose}>
      <header>
        <h2 id="dialog-title" lang={journal?'en':language} tabIndex={-1} data-initial>{title}</h2>
        <button type="button" onClick={onClose} aria-label={t('closeStats')}><Icon name="close"/></button>
      </header>
      <dl className="stats-totals">
        {totals.map(({label,value})=><div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>
      {ratings && <JournalStats ratings={ratings}/>}
      {lists.map(({title,rows})=><section key={title}>
        <h3>{title}</h3>
        <ul>{rows.map(row=><Bar key={row.id} {...row}/>)}</ul>
      </section>)}
      {empty && <p className="stats-empty">{empty}</p>}
      <button type="button" className="stats-export" aria-haspopup="dialog" onClick={()=>setExporting(true)}>
        <Icon name="image" size={19}/>{t('exportStats')}
      </button>
    </Dialog>
    {exporting && <ExportDialog kind="statistics" render={()=>renderStatistics(summary,theme)}
      fileName={journal?'sleptistics.png':store.atlas.definition.filename.replace(/\.png$/i,'-statistics.png')}
      description={[title,...totals.map(({value,label})=>value+' '+label)].join(' · ')}
      onClose={()=>setExporting(false)}/>}
  </>
}
