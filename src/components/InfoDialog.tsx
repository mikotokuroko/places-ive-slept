import { useLayoutEffect, useRef } from 'react'
import type { Atlas } from '../domain/atlas.ts'
import { Icon } from './Icon.tsx'
import { CoffeeLink } from './SupportLinks.tsx'
import { useLabels } from './Preferences.tsx'

export function InfoDialog({ atlas, onClose }: { atlas: Atlas; onClose: () => void }) {
  const global = atlas.definition.layout === 'global'
  const ref = useRef<HTMLDialogElement>(null)
  const { t, language } = useLabels()
  const { notes, projection, sources } = atlas.definition.localized?.[language] ?? atlas.definition
  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  },[])
  return <dialog className="info-dialog" aria-labelledby="info-title" ref={ref}
    onCancel={event=>{event.preventDefault();onClose()}}>
    <header>
      <h2 id="info-title">{t('about')}</h2>
      <button type="button" onClick={onClose} aria-label={t('closeInfo')}><Icon name="close"/></button>
    </header>
    <h3>{t('yourStays')}</h3>
    <p>{t(global?'howWorld':'howStay')}</p>
    {atlas.definition.nodes.some(p=>p.composite) && <p>{t('howStates')}</p>}
    <p>{t(global?'howWorldOnly':'howOnly')}</p>
    <h3>{t('saved')}</h3>
    <p>{t('howSave')}</p>
    <CoffeeLink label={t('coffee')}/>
    <h3>{t('sources')}</h3>
    <p>{notes}</p>
    <p>{projection}</p>
    {sources.map(source=><p key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.label}</a>
      <br/>{source.detail}</p>)}
    <p>{t('fonts')}</p>
  </dialog>
}
