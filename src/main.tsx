import { createRoot } from 'react-dom/client'
import { Labels } from './language.ts'
import { savedPreferences } from './components/Preferences.tsx'
import { App } from './App.tsx'
import { AtlasRegistry } from './domain/atlas.ts'
import { loadChina } from './atlases/china.ts'

const registry = new AtlasRegistry()
const root = createRoot(document.getElementById('root')!)

async function start() {
  try {
    const definition = await loadChina(import.meta.env.BASE_URL)
    const atlas = registry.register(definition)
    root.render(<App atlas={atlas}/>)
  } catch {
    const {t} = new Labels(savedPreferences().language)
    root.render(<main className="startup"><h1>Places I’ve slept</h1>
      <p role="alert">{t('startupFailed')}</p>
      <button type="button" onClick={()=>window.location.reload()}>{t('retry')}</button></main>)
  }
}
void start()
