import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useState } from 'react'
import { Labels, languages } from '../language.ts'
import type { Language } from '../language.ts'
import { palettes } from '../map/scale.ts'
import type { Theme } from '../map/scale.ts'
import { Icon } from './Icon.tsx'

type Appearance = Theme | 'system'
type Preferences = { language: Language; appearance: Appearance }
const key = 'places-ive-slept:settings:v1'
const initial: Preferences = { language:'en',appearance:'system' }

export function savedPreferences(): Preferences {
  try {
    const prefs = JSON.parse(localStorage.getItem(key) ?? 'null')
    if (languages.includes(prefs?.language) && ['system','dark','light'].includes(prefs?.appearance)) {
      return { language:prefs.language, appearance:prefs.appearance }
    }
  } catch { /* Blocked storage does not prevent changing the display. */ }
  return initial
}

export function usePreferences() {
  const [settings,setSettings] = useState(savedPreferences)
  const [dark,setDark] = useState(()=>window.matchMedia('(prefers-color-scheme: dark)').matches)
  const theme: Theme = settings.appearance === 'system' ? dark ? 'dark' : 'light' : settings.appearance
  const words = useMemo(()=>new Labels(settings.language),[settings.language])

  useEffect(()=>{
    const system = window.matchMedia('(prefers-color-scheme: dark)')
    const update = () => setDark(system.matches)
    system.addEventListener('change',update)
    return ()=>system.removeEventListener('change',update)
  },[])

  useLayoutEffect(()=>{
    document.documentElement.lang = settings.language
    document.documentElement.dataset.theme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content',palettes[theme].paper)
  },[settings.language,theme])

  function change(next: Partial<Preferences>) {
    const value = {...settings,...next}
    setSettings(value)
    try { localStorage.setItem(key,JSON.stringify(value)) } catch { /* Keep session-only settings. */ }
  }
  return { words, settings, theme, change }
}

export const LanguageContext = createContext(new Labels())
export function useLabels() { return useContext(LanguageContext) }

export function DisplayControls({ settings,theme,change,words }: ReturnType<typeof usePreferences>) {
  const { t } = words
  return <div className="display-controls">
    <label className="picker" title={t('language')}>
      <Icon name="language" size={20}/>
      <span aria-hidden="true">{{ en:'EN','zh-CN':'简','zh-TW':'繁' }[settings.language]}</span>
      <select aria-label={t('language')} id="language" value={settings.language}
        onChange={e=>change({language:e.target.value as Language})}>
        <option value="en" lang="en">English</option>
        <option value="zh-CN" lang="zh-CN">简体中文</option>
        <option value="zh-TW" lang="zh-TW">繁體中文</option>
      </select>
    </label>
    <label className="picker" title={t('theme')+' · '+t(settings.appearance)}>
      <Icon name={theme==='dark'?'moon':'sun'} size={20}/>
      <select aria-label={t('theme')} id="appearance" value={settings.appearance}
        onChange={e=>change({appearance:e.target.value as Appearance})}>
        {(['system','light','dark'] as const).map(value=><option key={value} value={value}>{t(value)}</option>)}
      </select>
    </label>
  </div>
}
