import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { AtlasRegistry, AtlasNavigation } from '../src/domain/atlas.ts'
import { StayStore, MAX_COUNT } from '../src/domain/stays.ts'
import { exportSummary } from '../src/export/ExportCard.ts'
import { stayStyle, STAY_SCALE } from '../src/map/scale.ts'
import { cameraFor, interpolate, screen, arrangeLabels } from '../src/map/framing.ts'
import { loadChina } from '../src/atlases/china.ts'
import { sampleAtlas } from './fixture.mjs'

async function localAtlas() {
  const fetchOriginal = globalThis.fetch
  try {
    globalThis.fetch = async url => new Response(await readFile(new URL(url,import.meta.url)))
    return await loadChina('../public/')
  } finally { globalThis.fetch = fetchOriginal }
}
const definition = await localAtlas()
const registry = new AtlasRegistry()
const atlas = registry.register(definition)
const root = 'cn:root', gd = 'cn:44', gz='cn:44:4401', sz='cn:44:4403', fj='cn:35'
class Memory {
  values = new Map()
  writes = 0
  getItem(k) { return this.values.get(k) ?? null }
  setItem(k,v) { this.values.set(k,v); this.writes++ }
}

test('Chinese names, stable IDs and all region/city coordinates', () => {
  assert.equal(atlas.children(root).length,31)
  assert.equal(atlas.children(gd).length,21)
  for (const id of ['cn:71','cn:81','cn:82']) assert.ok(!atlas.index.has(id))
  for (const name of ['台湾','臺灣','香港','澳门','澳門']) assert.deepEqual(atlas.search(root,name),[])
  assert.equal(atlas.search(root,'广东省')[0].id,gd)
  assert.equal(atlas.search(gd,'广州')[0].id,gz)
  const sourceIds=new Set()
  for (const place of atlas.index.values()) {
    assert.match(place.name,/^\p{Script=Han}+$/u)
    assert.ok(place.point.every(Number.isFinite))
    if (!atlas.isLeaf(place.id)) continue
    const [x,y] = place.point
    const [l,t,r,b]=atlas.get(place.parentId).bounds
    assert.ok(l-.01<=x && x<=r+.01 && t-.01<=y && y<=b+.01)
    sourceIds.add(place.sourceId)
  }
  assert.equal(sourceIds.size,369)
})

test('navigation is read-only, city stays aggregate once, decrement persists', () => {
  const memory=new Memory()
  let stays=new StayStore(atlas,memory)
  const nav = new AtlasNavigation(atlas)
  nav.open(gd)
  nav.open(gz)
  assert.equal(nav.area.id,gd)
  assert.equal(nav.selected.name,'广州')
  assert.equal(stays.totalsFor(root).stays,0)
  assert.equal(memory.writes,0)
  for(let i=1;i<=3;i++){
    stays.change(gz,1)
    assert.equal(memory.writes,i)
    assert.equal(stays.direct(gz),i)
  }
  nav.back()
  assert.equal(nav.area.id,root)
  assert.equal(nav.selected,undefined)
  stays=new StayStore(atlas,memory)
  assert.deepEqual(stays.totalsFor(root),{stays:3,children:1,cities:1,places:1,direct:0})
  assert.equal(stays.totalsFor('cn:13').stays,0)
  assert.equal(stays.totalsFor(gd).stays,3)
  assert.equal(exportSummary(atlas,stays).entries[0].text,'广州 ×3')
  stays.change(sz,1)
  stays.change(fj,1)
  const print=exportSummary(atlas,stays)
  assert.equal(print.title,'Places I’ve slept')
  assert.equal(print.regions.find(r=>r.id===gd).fill,STAY_SCALE[3].fill)
  assert.equal(print.regions.find(r=>r.id===fj).fill,STAY_SCALE[1].fill)
  assert.equal(print.stays,5)
  assert.equal(print.children,2)
  assert.equal(print.cities,2)
  stays.change(fj,-1)
  stays.change(gz,-1)
  stays=new StayStore(atlas,memory)
  assert.equal(stays.totalsFor(gd).stays,3)
  assert.equal(stays.direct(gz),2)
  assert.equal(stays.direct(fj),0)
  assert.equal(stays.change(fj,-1),false)
  assert.equal(stays.totalsFor(root).children,1)
})

test('unspecified first stays are assigned once, explicit extras are retained',()=>{
  const store=new StayStore(atlas,null)
  store.change(gd,1)
  assert.equal(store.totalsFor(root).cities,0)
  assert.equal(store.totalsFor(root).places,1)
  store.change(gz,1)
  assert.equal(store.direct(gd),0)
  assert.equal(store.direct(gz),1)
  store.change(gd,1)
  store.change(sz,1)
  assert.equal(store.direct(gd),1)
  assert.equal(store.totalsFor(gd).stays,3)
  assert.equal(store.totalsFor(gd).cities,2)
})

test('legacy booleans and arrays migrate, bad data cannot create IDs or totals',()=>{
  for (const input of [['CN-GD','CN-FJ'],{version:1,visited:{'CN-GD':true,'CN-FJ':true,'CN-HE':false}}, {广东:true,福建:true}]) {
    const memory=new Memory()
    memory.setItem('places-ive-been:v1',JSON.stringify(input))
    const store=new StayStore(atlas,memory)
    assert.equal(store.totalsFor(root).stays,2)
    assert.equal(JSON.parse(memory.getItem(store.key)).version,2)
    store.change(gz,1)
    assert.equal(store.totalsFor(gd).stays,1)
  }
  const memory=new Memory()
  const key=new StayStore(atlas,memory).key
  for (const input of ['{', 'null','{"version":2,"counts":null}', 'false']) {
    memory.setItem(key,input)
    const s=new StayStore(atlas,memory)
    assert.equal(s.status,'corrupt')
    assert.equal(s.totalsFor(root).stays,0)
    s.change(gz,1)
    assert.equal(new StayStore(atlas,memory).direct(gz),1)
  }
  memory.setItem(key,JSON.stringify({version:2,counts:{[gd]:-1,[fj]:MAX_COUNT+1,[sz]:2,[gz]:0.8,'bad:id':45}}))
  const partial=new StayStore(atlas,memory)
  assert.equal(partial.totalsFor(root).stays,2)
  assert.equal(partial.status,'corrupt')
  memory.setItem(key,'{"version":200}')
  const future=new StayStore(atlas,memory)
  future.change(gd,1)
  assert.equal(future.status,'newer')
  assert.equal(memory.getItem(key),'{"version":200}')
})

test('a city tap toggles once, with safe undo for repeat stays and no side effects on other records',()=>{
  const memory = new Memory()
  const store = new StayStore(atlas,memory)
  assert.throws(()=>store.toggle(gd))
  assert.equal(store.toggle(gz),0)
  assert.equal(store.direct(gz),1)
  store.change(gz,1)
  store.change(gz,1)
  store.change(gd,1)
  const before = memory.writes
  const removed = store.toggle(gz)
  assert.equal(removed,3)
  assert.equal(memory.writes,before+1)
  assert.equal(new StayStore(atlas,memory).direct(gz),0)
  assert.equal(store.direct(gd),1)
  const revision = store.snapshot()
  assert.ok(store.restoreRemoved(gz,removed,revision))
  assert.equal(new StayStore(atlas,memory).totalsFor(gd).stays,4)
  assert.equal(store.restoreRemoved(gz,removed,revision),false)
  store.toggle(gz)
  const stale = store.snapshot()
  store.change(fj,1)
  assert.equal(store.restoreRemoved(gz,removed,stale),false)
})

test('saved places outside this edition are kept out of the map and preserved through edits',()=>{
  const inactive = Object.keys(atlas.definition.retainedIds)
  assert.equal(inactive.length,26)
  for (const legacy of [false,true]) {
    const memory = new Memory()
    const key = new StayStore(atlas,memory).key
    const original = Object.fromEntries(inactive.map((k,i)=>[k,i+1]))
    if (legacy) memory.setItem('places-ive-been:v1',JSON.stringify({visited:{'CN-MO':true,HK:true,臺灣:true}}))
    else memory.setItem(key,JSON.stringify({version:2,atlas:'cn',counts:original}))
    const store = new StayStore(atlas,memory)
    assert.equal(store.status,'saved')
    assert.equal(store.totalsFor(root).stays,0)
    assert.deepEqual(store.entries(),[])
    store.toggle(gz)
    assert.equal(exportSummary(atlas,store).stays,1)
    const expected = legacy ? {'cn:71':1,'cn:81':1,'cn:82':1} : original
    assert.deepEqual(JSON.parse(memory.getItem(key)).counts,{...expected,[gz]:1})
    assert.equal(new StayStore(atlas,memory).totalsFor(root).stays,1)
    store.receive({key,newValue:null})
    store.change(fj,1)
    assert.deepEqual(JSON.parse(memory.getItem(key)).counts,{[fj]:1})
  }
})

test('blocked, missing and over-quota storage preserve in-memory edits',()=>{
  for(const storage of [null,{getItem(){throw Error()},setItem(){throw Error()}},{getItem(){return null},setItem(){throw Error()}}]){
    const stays = new StayStore(atlas,storage)
    stays.change(gd,1)
    assert.equal(stays.status,'unavailable')
    assert.equal(stays.totalsFor(root).stays,1)
    stays.change(gd,-1)
    assert.equal(stays.totalsFor(root).stays,0)
  }
})

test('all five fixed fills are stable, ordered and have high-contrast text',()=>{
  const lum=hex=>hex.slice(1).match(/../g).reduce((sum,c,i)=>{
    const s=parseInt(c,16)/255
    return sum + [0.2126,0.7152,0.0722][i]*(s<=0.04045 ? s/12.92 : ((s+0.055)/1.055)**2.4)
  },0)
  for (const [n,i] of [[0,0],[1,1],[2,2],[3,2],[4,3],[7,3],[8,4],[999,4]]) {
    assert.equal(stayStyle(n),STAY_SCALE[i])
    const style=stayStyle(n)
    const [a,b]=[lum(style.fill),lum(style.ink)].sort((a,b)=>b-a)
    assert.ok((a+0.05)/(b+0.05)>=4.5)
    if(i>0) assert.ok(lum(style.fill)<lum(STAY_SCALE[i-1].fill))
  }
})

test('an independently registered deeper atlas reuses navigation, counts, framing, fills and export',()=>{
  const memory = new Memory()
  const current = new StayStore(atlas,memory)
  current.change(gz,1)
  const other = registry.register(sampleAtlas())
  const store=new StayStore(other,memory)
  assert.notEqual(store.key,current.key)
  assert.equal(store.totalsFor(other.root.id).stays,0)
  const nav=new AtlasNavigation(other)
  const size={width:960,height:790}
  const initial=cameraFor(other,nav.area,size)
  nav.open('sample:44')
  nav.open('sample:44:4401')
  nav.open('sample:44:4401:o')
  const final=cameraFor(other,nav.area,size)
  assert.ok(initial.k < interpolate(initial,final,.5).k && final.k>initial.k)
  const p=screen(final,nav.selected.point)
  assert.ok(p[0]>0 && p[0]<size.width && p[1]>0 && p[1]<size.height)
  for(let i=0;i<8;i++) store.change(nav.selected.id,1)
  assert.equal(arrangeLabels(other,store,nav.area,final,size)[0].text,'D')
  assert.equal(arrangeLabels(other,store,nav.area,final,size)[0].count,8)
  assert.equal(store.totalsFor('sample:44').stays,8)
  assert.equal(store.totalsFor('sample:44:4401').stays,8)
  assert.equal(store.totalsFor('sample:35').stays,0)
  nav.back()
  assert.equal(nav.area.id,'sample:44')
  nav.back()
  assert.equal(nav.area.id,other.root.id)
  const print=exportSummary(other,new StayStore(other,memory))
  assert.equal(print.entries[0].text,'D ×8')
  assert.equal(print.regions[0].fill,STAY_SCALE[4].fill)
  assert.equal(print.stays,8)
  assert.equal(new StayStore(atlas,memory).direct(gz),1)
  assert.throws(()=>store.change(gz,1))
  assert.throws(()=>registry.register(sampleAtlas()))
  assert.throws(()=>new AtlasRegistry().register({...sampleAtlas(),nodes:definition.nodes}))
})
