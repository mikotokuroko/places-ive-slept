import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadWorld } from '../src/atlases/world.ts'
import { Atlas, AtlasNavigation } from '../src/domain/atlas.ts'
import { StayStore } from '../src/domain/stays.ts'
import { exportSummary } from '../src/export/ExportCard.ts'
import { Labels } from '../src/language.ts'
import { cameraFor, arrangeLabels, displayBounds, screen } from '../src/map/framing.ts'
import { MapZoom } from '../src/map/MapZoom.ts'
import { stayStyle } from '../src/map/scale.ts'

const fetchOriginal=globalThis.fetch
let atlas
try {
  globalThis.fetch=async url=>new Response(await readFile(new URL(url,import.meta.url)))
  atlas=new Atlas(await loadWorld('../public/'))
} finally { globalThis.fetch=fetchOriginal }
const root=atlas.root.id, cn='world:CN', gd='world:CN:44', gz='world:CN:44:4401'
const us='world:US', ca='world:US:CA', la='world:US:5368361', uk='world:GB', lon='world:GB:2643743'
const hk='world:HK', mo='world:MO'
class Storage {
  map=new Map()
  getItem(key){return this.map.get(key) ?? null}
  setItem(key,value){this.map.set(key,value)}
}

test('249 destinations, unequal depth, source IDs and localized place names',()=>{
  assert.equal(atlas.children(root).length,249)
  assert.equal(atlas.children(cn).length,31)
  assert.equal(atlas.descendants(cn).length,400)
  assert.equal(atlas.children(us).length,51)
  assert.equal(atlas.descendants(us).length,66)
  assert.equal(atlas.children('world:TW').length,12)
  assert.equal(atlas.children(hk).length+atlas.children(mo).length,0)
  assert.equal(atlas.children(root).filter(p=>!atlas.children(p.id).length && !p.singlePlace).length,4)
  assert.equal([...atlas.index.values()].filter(p=>atlas.isLeaf(p.id)).length,1310)
  for (const node of atlas.index.values()) {
    assert.ok(node.point.every(Number.isFinite))
    if(node.geometry) assert.ok(node.bounds.every(Number.isFinite))
    if(node.parentId===root) assert.ok(node.geometry)
    if(atlas.isLeaf(node.id) && !node.geometry) assert.match(node.sourceId,/^\d+$/)
    for(const locale of ['en','zh-CN','zh-TW'])assert.ok(new Labels(locale).name(node))
  }
  for (const name of ['London','Manchester','Cambridge','Durham']) {
    assert.equal(atlas.search(uk,name)[0]?.name,name)
  }
})

test('only destination headings with artwork refer to a local SVG symbol',async()=>{
  const art=await readFile(new URL('../public/assets/destinations.svg',import.meta.url),'utf8')
  const codes=[...art.matchAll(/<symbol id="([A-Z]{2})"/g)].map(match=>match[1])
  assert.equal(new Set(codes).size,codes.length)
  for (const code of ['FR','CN','AT','TH','VN','DE','TR','SE','KR']) assert.ok(codes.includes(code),code)
  const places=[...atlas.index.values()].filter(place=>place.illustration)
  assert.ok(places.every(place=>place.parentId===root))
  assert.deepEqual(places.map(p=>p.illustration).sort(),codes.map(code=>'../public/assets/destinations.svg#'+code).sort())
})

test('Mercator has straight meridians and excludes retired destinations from every view',()=>{
  const grid=atlas.definition.layers.grid.match(/M[^M]+/g)
  const world=atlas.root
  const store=new StayStore(atlas,new Storage())
  const [left,top,right,bottom]=displayBounds(atlas,world,store)
  const y=lat=>-6378.137*Math.asinh(Math.tan(lat*Math.PI/180))
  assert.ok(Math.abs(top-y(84))<.01 && Math.abs(bottom-y(-60))<.01)
  assert.ok(Math.abs((right-left)/(bottom-top) - 350/239)<.02)
  assert.equal(grid.length,36)
  for (const [index,path] of grid.entries()){
    const [a,b]=path.slice(1).split(' ').map(p=>p.split(',').map(Number))
    if(index<25) assert.equal(a[0],b[0])
    else assert.equal(a[1],b[1])
  }
  const storage=new Storage()
  const key='places-ive-slept:v2:world'
  storage.setItem(key,JSON.stringify({version:2,atlas:'world',counts:{'world:AQ':4,[gz]:1}}))
  const restored=new StayStore(atlas,storage)
  assert.equal(atlas.index.has('world:AQ'),false)
  assert.equal(restored.status,'saved')
  assert.equal(restored.totalsFor(root).stays,1)
  assert.deepEqual(displayBounds(atlas,world,restored),world.viewBounds)
  assert.deepEqual(exportSummary(atlas,restored).entries.map(row=>row.text),['广州'])
  restored.change(gz,1)
  assert.equal(JSON.parse(storage.getItem(key)).counts['world:AQ'],4)
})

test('search gives exact short aliases priority over partial names',()=>{
  for(const [query,id] of Object.entries({
    UK:uk,'U.K.':uk,GB:uk,MO:mo,Macau:mo,Macao:mo,澳门:mo,澳門:mo,HK:hk,US:us,USA:us,
    TW:'world:TW',臺灣:'world:TW',台湾:'world:TW',中国:cn,中國:cn,
    广州:gz,廣州:gz,Guangzhou:gz,NYC:'world:US:5128581',
  })) assert.equal(atlas.search(root,query)[0]?.id,id,query)
  assert.equal(atlas.search(us,'CA')[0].id,ca)
  assert.equal(atlas.search(us,'加州')[0].id,ca)
})

test('country and state stays transfer once and never double count across different depths',()=>{
  const db=new Storage(), store=new StayStore(atlas,db), nav=new AtlasNavigation(atlas)
  nav.open(uk)
  assert.equal(db.map.size,0)
  store.change(uk,1)
  store.toggle(lon)
  assert.equal(store.direct(uk),0)
  assert.equal(store.totalsFor(uk).stays,1)
  nav.open(ca)
  assert.equal(nav.area.id,us)
  assert.equal(nav.selected.id,ca)
  store.toggle(ca)
  assert.equal(store.totalsFor(us).cities,0)
  nav.open(la)
  assert.equal(nav.area.id,us)
  store.toggle(la)
  assert.equal(store.direct(ca),0)
  assert.equal(store.totalsFor(us).children,1)
  assert.equal(store.totalsFor(us).cities,1)
  nav.back()
  assert.equal(nav.area.id,root)
  nav.open(gz)
  assert.equal(nav.area.id,gd)
  store.toggle(gz)
  store.change(gz,1)
  store.change(gz,1)
  assert.deepEqual(store.totalsFor(root),{children:3,cities:3,direct:0,places:3,stays:5})
  nav.back()
  assert.equal(nav.area.id,cn)
  store.change('world:CN:44:4403',1)
  assert.equal(store.totalsFor(gd).stays,4)
  assert.equal(store.totalsFor('world:CN:13').stays,0)
  const copy=new StayStore(atlas,db)
  const output=exportSummary(atlas,copy,atlas.get(cn))
  assert.equal(output.regions.find(r=>r.id===gd).fill,stayStyle(4).fill)
  assert.equal(output.cities,2)
  assert.equal(output.stays,4)
  assert.equal(output.entries[0].text,'广州 ×3')
  copy.change(gz,-1)
  assert.equal(new StayStore(atlas,db).totalsFor(cn).stays,3)
})

test('old China stays are copied into the world atlas once without writing the original key',()=>{
  const db=new Storage()
  const oldKey='places-ive-slept:v2:cn'
  const original=JSON.stringify({version:2,atlas:'cn',counts:{'cn:44:4401':3,'cn:71:71TPE':2,'cn:81':true,'cn:82:8201':1}})
  db.setItem(oldKey,original)
  const store=new StayStore(atlas,db)
  assert.equal(db.getItem(store.key),null)
  assert.equal(store.direct('world:TW:1668341'),2)
  assert.equal(store.direct(gz),3)
  assert.equal(store.direct(hk),1)
  assert.equal(store.direct(mo),1)
  assert.equal(store.totalsFor(root).stays,7)
  store.toggle(mo)
  assert.equal(db.getItem(oldKey),original)
  assert.equal(new StayStore(atlas,db).direct(mo),0)
})

test('world restores legacy Chinese names, codes and booleans without writing their keys',()=>{
  const oldKey = 'places-ive-been:china:v1'
  for (const source of [
    {version:1,visited:{'CN-GD':true,'广西':false,'福建':true,'CN-HK':true,'澳門':true}},
    ['廣東','35','香港','MO'],
    {atlas:'cn',regions:['cn:44','FJ','81','cn:82']},
  ]) {
    const db = new Storage()
    db.setItem(oldKey,JSON.stringify(source))
    const store = new StayStore(atlas,db)
    assert.equal(store.direct(gd),1)
    assert.equal(store.direct('world:CN:35'),1)
    assert.equal(store.direct(hk),1)
    assert.equal(store.direct(mo),1)
    assert.equal(store.totalsFor(root).stays,4)
    assert.equal(db.map.size,1)
    store.toggle(gz)
    assert.equal(store.direct(gd),0)
    assert.equal(new StayStore(atlas,db).direct(gz),1)
    assert.equal(db.getItem(oldKey),JSON.stringify(source))
  }
})

test('a newer or unrelated previous edition is never interpreted as a legacy selection',()=>{
  for (const source of [
    {version:3,atlas:'cn',counts:{'cn:44':3}},
    {version:2,atlas:'other',counts:{'cn:44':3}},
    {version:1,atlas:'other',visited:['广东']},
  ]) {
    const db = new Storage()
    db.setItem('places-ive-slept:v2:cn',JSON.stringify(source))
    const store = new StayStore(atlas,db)
    assert.equal(store.totalsFor(root).stays,0)
    assert.equal(db.map.size,1)
  }
})

test('Hong Kong and Macau absorb previous district counts as single destinations',()=>{
  const db=new Storage()
  const key='places-ive-slept:v2:world'
  db.setItem(key,JSON.stringify({version:2,atlas:'world',counts:{
    'world:HK':1,'world:HK:12747064':2,'world:HK:1819609':3,
    'world:MO:1821274':1,'world:MO:1821263':2,'world:MO:13527314':1,
  }}))
  const store=new StayStore(atlas,db)
  assert.equal(store.direct(hk),6)
  assert.equal(store.direct(mo),4)
  assert.equal(store.totalsFor(root).cities,2)
  assert.equal(store.totalsFor(root).stays,10)
  assert.equal(exportSummary(atlas,store,atlas.get(mo)).entries[0].text,'Macau ×4')
  store.change(mo,-1)
  assert.deepEqual(JSON.parse(db.getItem(key)).counts,{[mo]:3,[hk]:6})
  const removed=store.toggle(hk)
  assert.equal(removed,6)
  assert.ok(store.restoreRemoved(hk,removed,store.snapshot()))
  assert.equal(new StayStore(atlas,db).direct(hk),6)
})

test('anchor-relative zoom preserves a focal point and bounded panning can return to fit',()=>{
  const zoom=new MapZoom(96)
  const view={width:1100,height:800}
  const frame=cameraFor(atlas,atlas.root,view)
  const point=atlas.get(cn).point
  const anchor=screen(frame,point)
  zoom.adjust(view,2.4,anchor)
  const focused=screen(zoom.apply(frame,view),point)
  assert.ok(Math.hypot(focused[0]-anchor[0],focused[1]-anchor[1])<1e-5)
  zoom.adjust(view,1,undefined,[10,10])
  assert.notDeepEqual(zoom.apply(frame,view),frame)
  zoom.adjust(view,100)
  assert.equal(zoom.factor,96)
  zoom.adjust(view,0)
  assert.deepEqual(zoom.apply(frame,view),frame)
})

test('country totals include a city and a separate country entry without duplicating either in print',()=>{
  const au='world:AU', melbourne='world:AU:2158177'
  const store=new StayStore(atlas,new Storage())
  store.change(melbourne,1)
  store.change(au,1)
  for (const journal of [false,true]) {
    const card=exportSummary(atlas,store,atlas.root,new Labels('en',journal))
    assert.deepEqual([card.children,card.cities,card.stays],[1,1,2])
    assert.equal(card.regions.find(r=>r.id===au).count,2)
    assert.deepEqual(card.entries.map(e=>e.text),['Melbourne','Australia'])
  }
})

test('printed single visits show bare names and repeats keep their count, without pins',()=>{
  const store=new StayStore(atlas,new Storage())
  for(const id of [gz,lon,mo,ca]) store.toggle(id)
  const view={width:1112,height:880}
  for(const id of [root,cn,gd,uk,us,mo]){
    const area=atlas.get(id)
    const frame=cameraFor(atlas,area,view)
    const labels=arrangeLabels(atlas,store,area,frame,view,undefined,[],p=>p.name,true)
    assert.ok(labels.every(l=>!l.dot && l.printed))
    assert.ok(labels.some(l=>l.visible && l.count===1),id)
    assert.ok(labels.every(l=>!l.text.includes('×1')),id)
    assert.ok(exportSummary(atlas,store,area).entries.every(row=>row.text===row.name),id)
    store.change(id===uk?lon:id===us?ca:id===mo?mo:gz,1)
    const more=arrangeLabels(atlas,store,area,frame,view,undefined,[],p=>p.name,true)
    assert.ok(more.some(l=>l.visible && l.text.endsWith(' ×2')),id)
    assert.ok(exportSummary(atlas,store,area).entries.some(row=>row.text===row.name+' ×2'),id)
    store.change(id===uk?lon:id===us?ca:id===mo?mo:gz,-1)
    for(const label of labels.filter(l=>l.visible)) {
      assert.ok(label.x>=0 && label.y>=0 && label.x+label.width<=view.width && label.y+label.height<=view.height)
    }
  }
})

test('world panning stops at all four projected edges and reverses immediately',()=>{
  for(const view of [{width:390,height:356},{width:1080,height:800}]){
    const canvas={...view,height:view.height+46}
    const start=cameraFor(atlas,atlas.root,view)
    const bounds=displayBounds(atlas,atlas.root)
    const [left,top,right,bottom]=bounds
    const camera=new MapZoom(96)
    camera.adjust(view,7)
    for(const direction of [-1,1]){
      camera.adjust(view,1,undefined,[direction*50000,direction*50000])
      const frame=camera.within(start,view,bounds,canvas)
      const nw=screen(frame,[left,top]),se=screen(frame,[right,bottom])
      assert.ok(nw[0]<=1e-7 && nw[1]<=1e-7)
      assert.ok(se[0]>=canvas.width-1e-7 && se[1]>=canvas.height-1e-7)
      camera.adjust(view,1,undefined,[-direction*5,-direction*5])
      const moved=camera.within(start,view,bounds,canvas)
      assert.ok(Math.abs(moved.x-frame.x+direction*5)<1e-7)
      assert.ok(Math.abs(moved.y-frame.y+direction*5)<1e-7)
    }
  }
})
