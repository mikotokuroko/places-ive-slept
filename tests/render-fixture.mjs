import { AtlasRegistry, AtlasNavigation } from '../src/domain/atlas.ts'
import { StayStore } from '../src/domain/stays.ts'
import { MapPainter } from '../src/map/MapPainter.ts'
import { MapController } from '../src/map/MapController.ts'
import { ExportCard, exportSummary } from '../src/export/ExportCard.ts'
import { loadChina } from '../src/atlases/china.ts'
import { sampleAtlas } from './fixture.mjs'

// Built in memory during browser QA only. Never imported by the deployed application.
window.runAtlasFixture = async function() {
  const registry = new AtlasRegistry()
  const china = registry.register(await loadChina('./'))
  const dataset = registry.register(sampleAtlas())
  const memory = new Map()
  const storage = { getItem:key=>memory.get(key)??null,setItem:(key,value)=>memory.set(key,value) }
  const primary = new StayStore(china,storage)
  const stays = new StayStore(dataset,storage)
  primary.change('cn:44:4401',1)
  const nav = new AtlasNavigation(dataset)
  const painter = new MapPainter(dataset,stays)
  const canvas = document.createElement('canvas')
  canvas.style.cssText='width:600px;height:600px;position:fixed;top:0;left:0;'
  document.body.appendChild(canvas)
  let last
  const controller = new MapController(canvas,painter,p=>{ last=p })
  const draw=()=>controller.update({area:nav.area,selected:nav.selected?.id})
  draw()
  nav.open('sample:44'); draw()
  nav.open('sample:44:4401'); draw()
  nav.open('sample:44:4401:o'); draw()
  for (let i=0;i<8;i++) stays.change(nav.selected.id,1)
  draw()
  const label=last.labels[0].text
  nav.back(); draw()
  nav.back(); draw()
  const blob=await new ExportCard(painter).render()
  const url=URL.createObjectURL(blob)
  const img=new Image()
  img.src=url
  await img.decode()
  const ctx=canvas.getContext('2d')
  ctx.resetTransform()
  ctx.drawImage(img,0,0,600,575)
  const color = Array.from(ctx.getImageData(200,200,1,1).data)
  URL.revokeObjectURL(url)
  controller.destroy()
  canvas.remove()
  return {label, color, width:img.naturalWidth, height:img.naturalHeight,
    count:exportSummary(dataset,stays).stays,
    original:new StayStore(china,storage).direct('cn:44:4401'), area:nav.area.id, independent:memory.size }
}
