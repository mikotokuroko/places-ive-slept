import { useLayoutEffect, useRef } from 'react'
import type { Atlas } from '../domain/atlas.ts'
import { Icon } from './Icon.tsx'
import { CoffeeLink } from './SupportLinks.tsx'
import { useLabels } from './Preferences.tsx'

export function InfoDialog({ atlas, onClose }: { atlas: Atlas; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null)
  const { t, language, journal } = useLabels()
  const { notes, projection, sources } = atlas.definition.localized?.[language] ?? atlas.definition
  const steps = journal ? [
    ['count', t('privateMark')], ['edit', t('privateEdit')],
    ['link', t('privateLinks')], ['pin', t('privateReturn')],
  ] as const : [
    ['search', t('howOpen')], ['pin', t(atlas.definition.layout==='global'?'howWorld':'howStay')],
    ['count', t('howCount')],
  ] as const

  useLayoutEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    dialog.querySelector('h2')?.focus({preventScroll:true})
    return () => dialog.close()
  },[])

  return <dialog className="info-dialog" aria-labelledby="info-title" ref={ref}
    onCancel={event=>{event.preventDefault();onClose()}}>
    <header>
      <h2 id="info-title" tabIndex={-1}>{t('how')}</h2>
      <button type="button" onClick={onClose} aria-label={t('closeInfo')}><Icon name="close"/></button>
    </header>
    <ul className="how-steps">
      {steps.map(([icon,label])=><li key={icon}><Icon name={icon} size={20}/>{label}</li>)}
    </ul>
    <p className="save-note"><Icon name="lock" size={16}/>{t(journal?'privateStorage':'saved')}</p>
    <div className="info-links">
      <CoffeeLink label={t('coffee')}/>
      <details>
        <summary>{t('sources')}<Icon name="right" size={16}/></summary>
        <div className="source-notes">
          <p>{notes}</p><p>{projection}</p>
          {sources.map(source=><p key={source.url}>
            <a href={source.url} target="_blank" rel="noreferrer">{source.label}</a><br/>{source.detail}
          </p>)}
          <p>{t('fonts')}</p>
        </div>
      </details>
    </div>
  </dialog>
}
