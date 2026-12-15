import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { Atlas } from '../src/domain/atlas.ts'
import { Journal, rating } from '../src/domain/journal.ts'
import { StayStore } from '../src/domain/stays.ts'
import { loadWorld } from '../src/atlases/world.ts'
import { Labels } from '../src/language.ts'
import { exportSummary } from '../src/export/ExportCard.ts'

const original=globalThis.fetch
let atlas
try {
  globalThis.fetch=async url=>new Response(await readFile(new URL(url,import.meta.url)))
  atlas=new Atlas(await loadWorld('../public/'))
} finally { globalThis.fetch=original }
const root=atlas.root.id, france='world:FR',paris='world:FR:2988507'
const japan='world:JP',italy='world:IT'
const linked={mixed:true,countries:[japan,italy,japan,france,root,paris],style:'dashed',notes:'Example'}
const words=new Labels('en',true)
const edit=(book,n,details,id=paris)=>book.update(id,new Map([[n,details]]),new Map())

test('one mixed entry covers three distinct countries but contributes exactly one slept', ()=>{
  const book=new Journal(atlas)
  const store=book.stays
  store.change(paris,1)
  edit(book,1,linked)
  const summary=exportSummary(atlas,store,atlas.root,words)
  assert.deepEqual([summary.children,summary.stays,summary.cities,summary.places],[3,1,1,1])
  assert.equal(words.t('globalSummary'),'Countries')
  assert.equal(words.stay(1),'1 slept')
  assert.equal(book.connections().length,2)
  assert.ok(book.connections().every(link=>link.from.id===france && link.style==='dashed'))
  assert.equal(store.totalsFor(italy).stays,1)
  assert.equal(store.direct(italy),0)
  assert.equal(book.linkedFrom(italy)[0].place.id,paris)
  assert.equal(JSON.stringify(summary).includes('Example'),false)
  store.change(italy,1)
  assert.equal(store.totalsFor(root).children,3)
  assert.equal(store.totalsFor(root).stays,2)
  assert.equal(store.totalsFor(italy).stays,2)
  edit(book,1,{})
  assert.equal(store.totalsFor(root).children,2)
  assert.equal(store.totalsFor(root).stays,2)
  assert.equal(book.connections().length,0)
})
test('earlier links remain available when a new entry has no links',()=>{
  const book=new Journal(atlas)
  book.stays.change(paris,1)
  edit(book,1,linked)
  book.stays.change(paris,1)
  assert.equal(book.hasLinks(paris),true)
  assert.equal(book.hasLinks(japan),false)
  assert.equal(book.connections().length,2)
  edit(book,1,{mixed:false})
  assert.equal(book.hasLinks(paris),false)
})
test('the alternate counters use the requested Chinese label',()=>{
  for(const locale of ['zh-TW','zh-CN']) {
    const labels=new Labels(locale,true)
    for(const key of ['stays','stay','staysShort','visitedShort']) assert.equal(labels.t(key),'睡過')
  }
})
test('retired places and links stay outside the active journal and export',()=>{
  const aq='world:AQ'
  const book=new Journal(atlas,undefined,{version:1,counts:{[aq]:1,[paris]:1},entries:{
    [aq+'#1']:{mixed:true,countries:[japan]},
    [paris+'#1']:{mixed:true,countries:[aq]},
  }})
  assert.equal(book.hasLinks(paris),false)
  assert.deepEqual(book.entry(paris,1).countries,[])
  assert.equal(book.stays.totalsFor(root).stays,1)
  assert.equal(book.stays.totalsFor(root).children,1)
  assert.deepEqual(exportSummary(atlas,book.stays).entries.map(row=>row.name),['Paris'])
  assert.deepEqual(book.connections(),[])
  assert.deepEqual(book.linkedFrom(japan),[])
})
test('every other country can be linked without creating hidden stays',()=>{
  const book=new Journal(atlas)
  book.stays.change(paris,1)
  edit(book,1,{mixed:true,countries:atlas.children(root).map(p=>p.id)})
  assert.equal(book.connections().length,248)
  assert.equal(book.stays.totalsFor(root).children,249)
  assert.equal(book.stays.totalsFor(root).stays,1)
  book.stays.reset()
  assert.equal(book.connections().length,0)
  assert.equal(book.stays.totalsFor(root).children,0)
})
test('rating ignores unused sliders, clears correctly and rounds once',()=>{
  assert.equal(rating(),undefined)
  assert.equal(rating({skill:0,personality:6}),undefined)
  assert.equal(rating({skill:4}),'4.0')
  assert.equal(rating({skill:4,personality:5,appearance:4}),'4.3')
})
test('half-point scores survive reload and only valid marks affect the average',async()=>{
  assert.equal(rating({skill:0.5}),'0.5')
  assert.equal(rating({skill:4.5,personality:4,appearance:4.5}),'4.3')
  assert.equal(rating({skill:4.25,personality:5.5,appearance:0}),undefined)
  let state
  const memory={write:async data=>{state=structuredClone(data)}}
  const book=new Journal(atlas,memory)
  book.stays.change(paris,1)
  edit(book,1,{scores:{skill:4.5,personality:0.5,appearance:4.25}})
  await book.flush()
  const restored=new Journal(atlas,memory,state)
  assert.deepEqual(restored.entry(paris,1).scores,{skill:4.5,personality:0.5})
  assert.equal(rating(restored.entry(paris,1).scores),'2.5')
})

test('separate occurrences preserve details on assignment, reload and decrement',async()=>{
  let state
  const memory={write:async data=>{state=structuredClone(data)}}
  const book=new Journal(atlas,memory)
  book.stays.change(france,1)
  edit(book,1,linked,france)
  book.stays.change(paris,1)
  assert.equal(book.entry(france,1),undefined)
  assert.equal(book.entry(paris,1).notes,'Example')
  book.stays.change(paris,1)
  edit(book,2,{gender:'female',mixed:true,countries:[japan],scores:{skill:5}})
  await book.flush()
  const restored=new Journal(atlas,memory,state)
  assert.equal(restored.stays.totalsFor(root).stays,2)
  assert.equal(restored.stays.totalsFor(root).children,3)
  assert.equal(restored.stays.linked(japan),2)
  restored.stays.change(paris,-1)
  assert.equal(restored.stays.linked(japan),1)
  assert.equal(restored.entry(paris,2),undefined)
  assert.equal(restored.entry(paris,1).notes,'Example')
  assert.equal(restored.stays.totalsFor(root).stays,1)
})
test('reset scopes are isolated and a blank ledger prevents legacy reimport',async()=>{
  const regular=new Map([['places-ive-slept:v2:cn',JSON.stringify({version:2,atlas:'cn',counts:{'cn:44':1}})]])
  const storage={getItem:key=>regular.get(key)??null,setItem:(key,value)=>regular.set(key,value)}
  const normal=new StayStore(atlas,storage)
  assert.equal(normal.totalsFor(root).stays,1)
  const book=new Journal(atlas)
  assert.equal(book.stays.totalsFor(root).stays,0)
  book.stays.change(paris,1)
  edit(book,1,linked)
  normal.reset()
  assert.equal(new StayStore(atlas,storage).totalsFor(root).stays,0)
  assert.equal(book.stays.totalsFor(root).stays,1)
  assert.equal(book.connections().length,2)
  normal.change(japan,1)
  book.stays.reset()
  assert.equal(book.stays.totalsFor(root).stays,0)
  assert.equal(new StayStore(atlas,storage).totalsFor(root).stays,1)
})
