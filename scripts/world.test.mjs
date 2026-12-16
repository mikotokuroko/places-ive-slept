import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { loadWorld } from '../src/atlases/world.ts'
import { Atlas } from '../src/domain/atlas.ts'
import { StayStore } from '../src/domain/stays.ts'

test('detail requests cannot change the tree, repeat counts or previous edition',async t=>{
  let broken=true
  const requests=[]
  t.mock.method(globalThis,'fetch',async url=>{
    requests.push(url)
    if (broken && url.endsWith('world-detail.json')) return Response.json([])
    return new Response(await readFile(url))
  })
  const atlas=new Atlas(await loadWorld('public/'))
  assert.deepEqual(requests,['public/data/world.json','public/data/world-index.json'])
  const cn=atlas.get('world:CN')
  const city=atlas.search(atlas.root.id,'Guangzhou')[0]
  const previous=JSON.stringify({version:2,atlas:'cn',counts:{'cn:44:4401':4,'cn:81':2,'cn:future':5}})
  const data=new Map([['places-ive-slept:v2:cn',previous]])
  const store=new StayStore(atlas,{getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)})
  assert.equal(store.direct(city.id),4)
  assert.equal(store.direct('world:HK'),2)
  const pending=cn.loadDetail()
  assert.equal(cn.loadDetail(),pending)
  await assert.rejects(pending,/Incomplete/)
  assert.equal(city.geometry,undefined)
  store.change('world:JP',1)
  assert.equal(data.get('places-ive-slept:v2:cn'),previous)
  assert.equal(JSON.parse(data.get(store.key)).counts['world:CN:future'],5)
  const totals=store.totalsFor(atlas.root.id)
  assert.equal(totals.stays,7)
  broken=false
  await cn.loadDetail()
  assert.equal(cn.loadDetail,undefined)
  assert.equal(atlas.get(city.id),city)
  assert.ok(city.geometry)
  assert.ok(atlas.descendants(cn.id).every(p=>p.geometry && p.bounds.every(Number.isFinite)))
  assert.equal(store.totalsFor(atlas.root.id),totals)
  assert.equal(store.totalsFor(cn.id).stays,4)
})
