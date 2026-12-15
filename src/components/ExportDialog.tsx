import { useId, useLayoutEffect, useRef, useState } from 'react'

import { useLabels } from './Preferences.tsx'
import './ExportDialog.css'

interface ExportDialogProps {
  kind?: 'map' | 'statistics'
  onStatistics?: () => void
  render: () => Promise<Blob>
  onClose: () => void
  fileName: string
  description: string
  choice?: { root:string; area:string; local:boolean; select:(local:boolean)=>void }
}

interface Preview {
  blob: Blob
  url: string
  dimensions: string
  shareFile?: File
}

const png = 'image/png'


function shareableFile(blob: Blob, fileName: string) {
  try {
    if (!window.isSecureContext || typeof navigator.share !== 'function') return
    const file = new File([blob], fileName, { type: png })
    if (navigator.canShare?.({ files: [file] })) return file
  } catch {
    // Some embedded browsers expose the API but block file sharing.
  }
}

export function ExportDialog({ kind='map', onStatistics, render, onClose, fileName, description, choice }: ExportDialogProps) {
  const {t,journal} = useLabels()
  const fallback = t('fallback')
  const dialog = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [preview, setPreview] = useState<Preview>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')

  useLayoutEffect(() => {
    const modal = dialog.current!
    const trigger = document.activeElement
    modal.showModal()
    modal.querySelector<HTMLButtonElement>('.export-choice [aria-pressed="true"]')?.focus({ preventScroll:true })
    return () => {
      modal.close()
      if (trigger instanceof HTMLElement && trigger.isConnected) trigger.focus({ preventScroll: true })
    }
  }, [])

  // Invalidate the old download before the newly selected scope can paint.
  useLayoutEffect(() => {
    let cancelled = false
    let url: string | undefined
    setFailed(false)
    setPreview(undefined)
    setMessage('')

    async function prepare() {
      try {
        const blob = await render()
        if (cancelled) return
        if (!blob.size || blob.type !== png) throw new Error('Expected a PNG image')
        url = URL.createObjectURL(blob)
        const img = new Image()
        img.src = url
        await img.decode()
        if (cancelled) return
        setPreview({
          blob, url, shareFile: shareableFile(blob, fileName),
          dimensions: `PNG · ${img.naturalWidth} × ${img.naturalHeight} px`,
        })
      } catch {
        if (!cancelled) setFailed(true)
      }
    }

    // Avoid a duplicate high-resolution render during Strict Mode's setup probe.
    queueMicrotask(() => { if (!cancelled) void prepare() })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [render, fileName, attempt])

  async function copyImage() {
    if (!preview || busy) return
    setBusy(true)
    setMessage('')
    try {
      if (!window.isSecureContext || typeof ClipboardItem === 'undefined' ||
          typeof navigator.clipboard?.write !== 'function' || ClipboardItem.supports?.(png) === false) {
        setMessage(t('noCopy')+' '+fallback)
        return
      }
      // Keep the write in the click event's user activation, particularly on WebKit.
      const item = new ClipboardItem({ [png]: preview.blob })
      await navigator.clipboard.write([item])
      setMessage(t('copied'))
    } catch {
      setMessage(t('copyFailed')+' '+fallback)
    } finally {
      setBusy(false)
    }
  }

  async function shareImage() {
    if (!preview?.shareFile || busy) return
    setBusy(true)
    setMessage('')
    try {
      await navigator.share({ files: [preview.shareFile] })
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) {
        setMessage(t('shareFailed')+' '+fallback)
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <dialog className="export-dialog" ref={dialog} aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); onClose() }}
      onClick={event => {
        if (event.target !== event.currentTarget) return
        const { top, right, bottom, left } = event.currentTarget.getBoundingClientRect()
        const { clientX: x, clientY: y } = event
        if (x < left || x > right || y < top || y > bottom) onClose()
      }}>
      <header className="export-header">
        <h2 id={titleId}>{t(kind==='map'?'exportTitle':'exportStats')}</h2>
        {choice && <div className="export-choice">
          <button type="button" disabled={busy} aria-pressed={!choice.local} onClick={()=>choice.select(false)}>{choice.root}</button>
          <button type="button" disabled={busy} aria-pressed={choice.local} onClick={()=>choice.select(true)}>{choice.area}</button>
        </div>}
        <button type="button" className="export-close" aria-label={t('closeExport')} onClick={onClose}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
            strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M6 18 18 6" /></svg>
        </button>
      </header>
      {journal && kind==='map' && <p className="export-scope-note">{t('privateExport')}</p>}
      <div className="export-preview">
        {preview ? (
          <img className="export-image" src={preview.url} alt={description} />
        ) : failed ? (
          <div className="export-error">
            <p role="alert">{t('failed')}</p>
            <button type="button" className="export-retry" onClick={() => setAttempt(n => n + 1)}>{t('retry')}</button>
          </div>
        ) : <p className="export-loading" role="status">{t('preview')}</p>}
      </div>
      {onStatistics && <a className="export-stats-link" href="#statistics" aria-haspopup="dialog"
        onClick={event=>{event.preventDefault();onStatistics()}}>{t('seeStats')}</a>}
      {preview && (
        <div className="export-actions">
          <button type="button" className="export-copy" disabled={busy} onClick={copyImage}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
              <rect x="8" y="8" width="13" height="13" rx="2.5" /><path d="M15 5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2" />
            </svg>
            {t('copy')}
          </button>
          {preview.shareFile && (
            <button type="button" className="export-share" disabled={busy} onClick={shareImage}>
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M12 15V3m-4 4 4-4 4 4M7 10H5a1 1 0 0 0-1 1v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a1 1 0 0 0-1-1h-2" />
              </svg>
              {t('share')}
            </button>
          )}
          <a className="export-download" download={fileName} href={preview.url}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
            </svg>
            {t('download')}
          </a>
        </div>
      )}
      <p className="export-status" role="status">{message || preview?.dimensions}</p>
    </dialog>
  )
}
