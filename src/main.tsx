import { createRoot } from 'react-dom/client'
import { Labels } from './language.ts'
import { palettes } from './map/scale.ts'
import { savedPreferences } from './components/Preferences.tsx'
import { App } from './App.tsx'
import { AtlasRegistry } from './domain/atlas.ts'
import { loadChina } from './atlases/china.ts'
import { loadWorld } from './atlases/world.ts'

// Apply the preferred colors before awaiting local geography and fonts.
const prefs = savedPreferences()
const dark = window.matchMedia('(prefers-color-scheme:dark)').matches
const theme = prefs.appearance === 'system' ? dark ? 'dark' : 'light' : prefs.appearance
document.documentElement.dataset.theme = theme
document.documentElement.lang = prefs.language
document.querySelector('meta[name="theme-color"]')?.setAttribute('content',palettes[theme].paper)

const registry = new AtlasRegistry()
const root = createRoot(document.getElementById('root')!)

async function start() {
  try {
    const loader = new URLSearchParams(location.search).get('atlas') === 'cn' ? loadChina : loadWorld
    const definition = await loader(import.meta.env.BASE_URL)
    const atlas = registry.register(definition)
    root.render(<App atlas={atlas}/>)
  } catch {
    const {t} = new Labels(prefs.language)
    root.render(<main className="startup"><h1>Places I’ve slept</h1>
      <p role="alert">{t('startupFailed')}</p>
      <button type="button" onClick={()=>window.location.reload()}>{t('retry')}</button></main>)
  }
}
void start()
