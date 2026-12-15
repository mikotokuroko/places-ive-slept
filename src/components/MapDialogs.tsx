import { useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { Atlas, type Place } from '../domain/atlas.ts'
import { loadWorld } from '../atlases/world.ts'
import { unlock } from '../domain/vault.ts'
import type { Journal, LinkedEntry } from '../domain/journal.ts'
import { useLabels } from './Preferences.tsx'
import { Icon } from './Icon.tsx'

export function Dialog({className,children,onClose}:{
  className:string;children:ReactNode;onClose:()=>void
}) {
  const ref=useRef<HTMLDialogElement>(null)
  useLayoutEffect(()=>{
    const dialog=ref.current!
    dialog.showModal()
    dialog.querySelector<HTMLElement>('[data-initial]')?.focus({preventScroll:true})
    return ()=>dialog.close()
  },[])
  return <dialog ref={ref} className={className} aria-labelledby="dialog-title"
    onCancel={e=>{e.preventDefault();onClose()}}>{children}</dialog>
}

export function ConfirmDialog({title,body,action,onConfirm,onClose}:{
  title:string;body:string;action:string;onConfirm:()=>void;onClose:()=>void
}) {
  const {t}=useLabels()
  return <Dialog className="map-dialog confirm-dialog" onClose={onClose}>
    <h2 id="dialog-title">{title}</h2>
    <p>{body}</p>
    <footer>
      <button type="button" data-initial onClick={onClose}>{t('cancel')}</button>
      <button type="button" className="destructive" onClick={onConfirm}>{action}</button>
    </footer>
  </Dialog>
}

export function LinkedCityDialog({city,links,onSelect,onCreate,onClose}:{
  city:Place;links:LinkedEntry[];onSelect:(link:LinkedEntry)=>void;onCreate:()=>void;onClose:()=>void
}) {
  const {name,t}=useLabels()
  const removing=links[0].city===city
  return <Dialog className="map-dialog linked-city-dialog" onClose={onClose}>
    <h2 id="dialog-title">{name(city)}</h2>
    <p>{t(removing?'clearFromEntry':'chooseEntry')}</p>
    <div className="city-origins">
      {links.map(link=><button type="button" key={link.place.id+'#'+link.index} onClick={()=>onSelect(link)}>
        <span>{name(link.place)}{link.index>1 && ' #'+link.index}</span>
        {!removing && link.city && <small>{t('replaceCity',name(link.city))}</small>}
        <Icon name="right" size={16}/>
      </button>)}
    </div>
    <footer>
      <button type="button" data-initial onClick={onClose}>{t('cancel')}</button>
      {!removing && <button type="button" className="primary" onClick={onCreate}>{t('separateEntry')}</button>}
    </footer>
  </Dialog>
}

export function PinButton({onPress}:{onPress:()=>void}) {
  const {journal,t}=useLabels()
  const presses=useRef<number[]>([])
  function activate() {
    if (journal) return onPress()
    const now=performance.now()
    presses.current=presses.current.filter(when=>now-when<2200)
    presses.current.push(now)
    if (presses.current.length===3) {
      presses.current=[]
      onPress()
    }
  }
  return <button className="brand-pin" type="button" aria-label={t(journal?'leave':'mapPin')} onClick={activate}>
    <img src={import.meta.env.BASE_URL+'assets/mark.svg'} alt="" draggable="false"/>
  </button>
}

export function UnlockDialog({atlas,onReady,onClose}:{
  atlas:Atlas;onReady:(journal:Journal)=>void;onClose:()=>void
}) {
  const {t}=useLabels()
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const input=useRef<HTMLInputElement>(null)
  const cancelled=useRef(false)
  const close=()=>{cancelled.current=true;onClose()}

  async function submit() {
    if (busy || !input.current?.value) return
    const field=input.current
    setBusy(true)
    setError('')
    try {
      const world=atlas.definition.layout==='global' ? atlas : new Atlas(await loadWorld(import.meta.env.BASE_URL))
      const journal=await unlock(field.value,world)
      field.value=''
      if (cancelled.current) { journal?.close(); return }
      if (journal) return onReady(journal)
      setError(t('wrong'))
    } catch {
      setError(t('unlockError'))
    } finally {
      setBusy(false)
      field.focus()
    }
  }
  return <Dialog className="map-dialog unlock-dialog" onClose={close}>
    <h2 id="dialog-title">{t('enterCode')}</h2>
    <form autoComplete="off" onSubmit={e=>{e.preventDefault();void submit()}}>
      <input type="password" data-initial ref={input} aria-label={t('enterCode')} required
        autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} readOnly={busy}/>
      {error && <p role="alert">{error}</p>}
      <footer>
        <button type="button" onClick={close}>{t('cancel')}</button>
        <button type="submit" className="primary" disabled={busy}>{t('unlock')}</button>
      </footer>
    </form>
  </Dialog>
}

export function JournalNotice({journal}:{journal:Journal}) {
  const {t}=useLabels()
  const key=journal.status==='failed'?'writeError':journal.status==='conflict'?'stale':'temporary'
  if (journal.status==='saved' || journal.status==='saving') return null
  return <div className="journal-notice" role="alert">
    <Icon name="info" size={17}/>{t(key)}
    {journal.status==='failed' && <button onClick={()=>journal.retry()}>{t('retry')}</button>}
  </div>
}
