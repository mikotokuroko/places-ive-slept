import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import type { Place } from '../domain/atlas.ts'
import { countryOf, criteria, rating, ratingMax, ratingStep, withLinkedCity } from '../domain/journal.ts'
import type { Details, Journal, Scores } from '../domain/journal.ts'
import { routeColors } from '../map/connections.ts'
import { Icon } from './Icon.tsx'
import { Dialog } from './MapDialogs.tsx'
import { useLabels } from './Preferences.tsx'
import './EntryEditor.css'

type Change = (patch: Partial<Details>) => void

/** Decode on device, correct browser image orientation and re-encode just the
 * rendered pixels. The original file name, EXIF and GPS data stay out. */
async function reducePhoto(file: File) {
  if (!/^image\/(jpeg|png|webp|gif|avif|heic|heif)$/i.test(file.type)) throw new Error('Unsupported image')
  const source=URL.createObjectURL(file)
  const img=new Image()
  try {
    img.src=source
    await img.decode()
    const scale=Math.min(1,1440/Math.max(img.naturalWidth,img.naturalHeight))
    const page=document.createElement('canvas')
    page.width=Math.max(1,Math.round(img.naturalWidth*scale))
    page.height=Math.max(1,Math.round(img.naturalHeight*scale))
    const ctx=page.getContext('2d')!
    ctx.fillStyle='#fff8f3'
    ctx.fillRect(0,0,page.width,page.height)
    ctx.drawImage(img,0,0,page.width,page.height)
    return await new Promise<Blob>((ok,fail)=>page.toBlob(data=>data?ok(data):fail(),'image/jpeg',.83))
  } finally { URL.revokeObjectURL(source) }
}

function Picture({journal,id,pending}:{journal:Journal;id:string;pending?:Blob}) {
  const {t}=useLabels()
  const [src,setSrc]=useState('')
  const [error,setError]=useState(false)
  useEffect(()=>{
    let current=true, url=''
    Promise.resolve(pending ?? journal.picture(id)).then(blob=>{
      if (current) { url=URL.createObjectURL(blob); setSrc(url) }
    }).catch(()=>{if(current)setError(true)})
    return ()=>{current=false;if(url)URL.revokeObjectURL(url)}
  },[id,journal,pending])
  if (error) return <p role="alert">{t('photoError')}</p>
  return src ? <img className="entry-picture" alt={t('photoLabel')} src={src}/> : null
}

const marks=Array.from({length:ratingMax},(_,i)=>i+1)
const position=(value=ratingStep)=>(value-ratingStep)/(ratingMax-ratingStep)*100+'%'

function Ratings({scores,onChange}:{scores:Scores;onChange:Change}) {
  const {t}=useLabels()
  const score=rating(scores)
  return <section className="entry-rating" aria-labelledby="rating-title">
    <div className="rating-heading">
      <h3 id="rating-title">{t('ratings')}</h3>
      <output className="average" aria-live="polite">{score ? <>{score}<small>/{ratingMax}</small></> : <small>{t('unrated')}</small>}</output>
    </div>
    {criteria.map(key=>{
      const title=t(key==='appearance'?'looks':key)
      const value=scores[key]
      const set=(n?:number)=>onChange({scores:{...scores,[key]:n}})
      return <div className="rating-line" key={key}>
        <label htmlFor={'range-'+key}>{title}</label>
        <div className={'rating-bar'+(value?' set':'')} style={{'--position':position(value)} as CSSProperties}>
          <div className="rating-track" aria-hidden="true">{marks.map(n=><i key={n} style={{left:position(n)}} className={value && n<=value?'on':''}/>)}</div>
          <input type="range" id={'range-'+key} min={ratingStep} max={ratingMax} step={ratingStep} value={value ?? 3}
            aria-valuetext={value ? value+' / '+ratingMax : t('unrated')}
            onChange={e=>set(e.currentTarget.valueAsNumber)}
            onPointerUp={e=>set(e.currentTarget.valueAsNumber)}
            onKeyDown={e=>{
              if (e.key==='Delete' || e.key==='Backspace') {e.preventDefault();set()}
              if (e.key===' ' || e.key==='Enter') {e.preventDefault();set(e.currentTarget.valueAsNumber)}
            }}/>
        </div>
        <button type="button" className="rating-value" disabled={!value} onClick={()=>set()}
          aria-label={t('clearRating',title)}>{value ?? '–'}{value && <Icon name="close" size={13}/>}</button>
      </div>
    })}
  </section>
}

type LinkProps = {journal:Journal;details:Details;onChange:Change}

function LinkedPlaces({journal,details,onChange,onRemove}:LinkProps & {onRemove?:(id:string)=>void}) {
  const {name,t,language}=useLabels()
  const {atlas}=journal
  const selected=details.countries
  const options=useMemo(()=>selected?.map(id=>{
    const country=atlas.get(id)
    const cities=atlas.descendants(id).filter(p=>atlas.isLeaf(p.id))
      .sort((a,b)=>name(a).localeCompare(name(b),language))
    return {country,cities}
  }),[atlas,selected,name,language])
  if (!options?.length) return null
  return <div className="link-places">{options.map(({country,cities})=>{
    const id=country.id
    const city=atlas.index.get(details.linkedCities?.[id] ?? '')
    return <div key={id} className="link-place">
      <bdi>{name(country)}</bdi>
      {cities.length>0 && <label className="picker">
        <span>{city ? name(city) : t('chooseCity')}</span><Icon name="right" size={14}/>
        <select data-linked-city={id} value={city?.id ?? ''} aria-label={t('cityIn',name(country))}
          onChange={e=>onChange({linkedCities:withLinkedCity(details,id,e.target.value)})}>
          <option value="">{t('countryOnly')}</option>
          {cities.map(p=><option value={p.id} key={p.id}>
            {name(p)}{p.parentId!==id && p.parentId ? ' / '+name(atlas.get(p.parentId)) : ''}
          </option>)}
        </select>
      </label>}
      {onRemove && <button type="button" onClick={()=>onRemove(id)} aria-label={t('unlink',name(country))}>
        <Icon name="close" size={15}/></button>}
    </div>
  })}</div>
}

function CountryPicker({journal,place,details,onChange,onBack}:LinkProps & {place:Place;onBack:()=>void}) {
  const selected=details.countries ?? []
  const {t,name,language}=useLabels()
  const [query,setQuery]=useState('')
  const input=useRef<HTMLInputElement>(null)
  const atlas=journal.atlas
  const origin=countryOf(atlas,place.id)
  const countries=useMemo(()=>atlas.search(atlas.root.id,query)
    .filter(p=>p.parentId===atlas.root.id && p.id!==origin.id)
    .sort((a,b)=>name(a).localeCompare(name(b),language)),[atlas,query,name,language,origin])
  useEffect(()=>{input.current?.focus({preventScroll:true})},[])
  function toggle(id:string) {
    if (selected.includes(id)) onChange({countries:selected.filter(s=>s!==id),linkedCities:withLinkedCity(details,id)})
    else onChange({countries:[...selected,id]})
  }
  return <>
    <header><button type="button" aria-label={t('back')} onClick={onBack}><Icon name="left"/></button>
      <h2 id="dialog-title">{t('connect')}</h2></header>
    <div className="picker-top">
      <p className="minor">{name(origin)} · {t('linkHint')}</p>
      <div className="search"><Icon name="search"/>
        <input type="search" placeholder={t('linkSearch')} aria-label={t('linkSearch')}
          ref={input} autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)}/>
        {query && <button type="button" aria-label={t('clear')} onClick={()=>{setQuery('');input.current?.focus()}}>
          <Icon name="close" size={16}/></button>}
      </div>
      <LinkedPlaces journal={journal} details={details} onChange={onChange} onRemove={toggle}/>
    </div>
    <div className="link-options">
      {countries.map(p=><label key={p.id}><input type="checkbox" data-country={p.id}
        checked={selected.includes(p.id)} onChange={()=>toggle(p.id)}/>{name(p)}</label>)}
      {!countries.length && <p className="minor">{t('noMatch')}</p>}
    </div>
    <footer><span className="minor">{t('linked',selected.length)}</span>
      <button type="button" className="primary" onClick={onBack}>{t('done')}</button></footer>
  </>
}

function ConnectionTools({journal,details,onChange,open}:LinkProps & {open:()=>void}) {
  const {t}=useLabels()
  const style=details.style ?? 'solid'
  const color=details.color ?? 'raspberry'
  const count=details.countries?.length ?? 0
  return <div className="connection-tools">
    <button type="button" className="choose-links" onClick={open}>
      <Icon name="link" size={17}/>{t('connect')}<span>{count ? t('linked',count) : ''}</span><Icon name="right" size={16}/>
    </button>
    <LinkedPlaces journal={journal} details={details} onChange={onChange}/>
    <div className="style-line">
      <div role="group" aria-label={t('line')} className="lines">
        {(['solid','dashed','dotted'] as const).map(s=><button type="button" key={s} aria-label={t(s)}
          title={t(s)} aria-pressed={s===style} onClick={()=>onChange({style:s})}>
          <svg viewBox="0 0 40 8" width="34" aria-hidden="true"><path d="M3 4H37" fill="none" stroke="currentColor"
            strokeLinecap="round" strokeWidth="1.65" strokeDasharray={s==='solid'?'none':s==='dotted'?'.25 4':'6 4'}/></svg>
        </button>)}
      </div>
      <div role="group" className="swatches" aria-label={t('lineColor')}>
        {(['raspberry','plum','coral'] as const).map(c=><button type="button" key={c} aria-label={t(c)}
          title={t(c)} aria-pressed={c===color} onClick={()=>onChange({color:c})}>
          <i style={{'--day':routeColors[c][0],'--night':routeColors[c][1]} as CSSProperties}/>
        </button>)}
      </div>
    </div>
  </div>
}

export interface Editing { place: Place; index: number }

export function EntryEditor({journal,editing,onClose,onSave}:{
  journal:Journal;editing:Editing;onClose:()=>void;onSave:()=>void
}) {
  const {t,name}=useLabels()
  const {place}=editing
  const count=journal.stays.direct(place.id)
  const [index,setIndex]=useState(editing.index)
  const [changes,setChanges]=useState(new Map<number,Details>())
  const [picking,setPicking]=useState(false)
  const [busy,setBusy]=useState(false)
  const [error,setError]=useState(false)
  const pictures=useRef(new Map<string,Blob>())
  const file=useRef<HTMLInputElement>(null)
  const draft=changes.get(index) ?? journal.entry(place.id,index) ?? {}
  function patch(value: Partial<Details>) {
    setChanges(previous=>new Map(previous).set(index,{...previous.get(index) ?? journal.entry(place.id,index),...value}))
  }
  function save() {
    if (busy) return
    journal.update(place.id,changes,pictures.current)
    onSave()
  }
  async function pickPhoto(photo:File) {
    setBusy(true)
    setError(false)
    try {
      const blob=await reducePhoto(photo)
      const id=crypto.randomUUID()
      pictures.current.set(id,blob)
      patch({photo:id})
    } catch { setError(true) }
    finally {setBusy(false)}
  }
  function goBack() {
    setPicking(false)
    requestAnimationFrame(()=>document.querySelector<HTMLButtonElement>('.choose-links')?.focus())
  }

  return <Dialog className={'map-dialog entry-editor'+(picking?' picking':'')} onClose={picking?goBack:onClose}>
    {picking ? <CountryPicker journal={journal} place={place} details={draft} onChange={patch} onBack={goBack}/> : <>
      <header>
        <div><h2 id="dialog-title">{name(place)}</h2>
          <p className="minor">{t('optional')}</p>
        </div>
        <button type="button" aria-label={t('cancel')} onClick={onClose}><Icon name="close"/></button>
      </header>
      {count>1 && <div className="entry-pager">
        <button type="button" disabled={index<=1||busy} aria-label={t('previous')} onClick={()=>setIndex(index-1)}><Icon name="left" size={17}/></button>
        <span>{t('entry',index,count)}</span>
        <button type="button" disabled={index>=count||busy} aria-label={t('next')} onClick={()=>setIndex(index+1)}><Icon name="right" size={17}/></button>
      </div>}
      <div className="entry-scroll">
        <div className="entry-options">
          <div role="group" className="gender" aria-label={t('gender')}>
            {(['female','male'] as const).map(g=><button key={g} type="button" aria-label={t(g)} title={t(g)} aria-pressed={draft.gender===g}
              onClick={()=>patch({gender:g===draft.gender ? undefined : g})}><Icon name={g} size={24}/></button>)}
          </div>
          <label className="mixed-switch"><input type="checkbox" checked={!!draft.mixed}
            onChange={e=>patch({mixed:e.target.checked})}/>{t('mixed')}</label>
        </div>
        {draft.mixed && <ConnectionTools journal={journal} details={draft} onChange={patch} open={()=>setPicking(true)}/>}
        <Ratings scores={draft.scores ?? {}} onChange={patch}/>
        <label className="notes-label" htmlFor="entry-notes">{t('notes')}</label>
        <textarea id="entry-notes" placeholder={t('notePrompt')} rows={3} autoComplete="off" spellCheck={false}
          value={draft.notes ?? ''} onChange={e=>patch({notes:e.target.value})}/>
        {draft.photo && <Picture key={draft.photo} journal={journal} id={draft.photo} pending={pictures.current.get(draft.photo)}/>}
        <div className="photo-actions">
          <input ref={file} type="file" hidden accept="image/jpeg,image/png,image/webp,image/gif,image/avif,image/heic,image/heif"
            onChange={e=>{const image=e.target.files?.[0];e.target.value='';if(image)void pickPhoto(image)}}/>
          <button type="button" disabled={busy} onClick={()=>file.current?.click()}>
            <Icon name="image" size={17}/>{t(draft.photo?'changePhoto':'addPhoto')}</button>
          {draft.photo && <button type="button" disabled={busy} onClick={()=>patch({photo:undefined})}>{t('removePhoto')}</button>}
        </div>
        {error && <p role="alert">{t('photoError')}</p>}
      </div>
      <footer><button type="button" onClick={onClose}>{t('cancel')}</button>
        <button type="button" disabled={busy} className="primary" onClick={save}>{t('save')}</button></footer>
    </>}
  </Dialog>
}
