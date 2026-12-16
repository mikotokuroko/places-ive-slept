import assert from 'node:assert/strict'
import test from 'node:test'
import { Atlas } from '../src/domain/atlas.ts'
import { MAX_COUNT, StayStore } from '../src/domain/stays.ts'

const key = 'places-ive-slept:v2:t'
function open(snapshot) {
  const data = new Map([[key,JSON.stringify(snapshot)]])
  const storage = { getItem:k=>data.get(k) ?? null, setItem:(k,v)=>data.set(k,v) }
  const load = (restored=false) => new StayStore(new Atlas({
    id:'t', rootId:'t:root', mergedIds:{'t:old':'t:city'}, retainedIds:{'t:kept':['kept']},
    nodes:[
      {id:'t:root',bounds:[0,0,1,1]},
      {id:'t:city',parentId:'t:root',name:'New name',legacyIds:['before']},
      ...(restored ? [{id:'t:missing',parentId:'t:root',name:'Returned'}] : []),
    ],
  }),storage)
  return {store:load(),load,counts:()=>JSON.parse(data.get(key)).counts}
}

test('an edit retains missing and inactive IDs without counting them or guessing a rename',()=>{
  const {store,load,counts}=open({version:2,atlas:'t',counts:{
    't:city':2,'t:old':3,'t:missing':4,'t:kept':5,constructor:7,
  }})
  assert.equal(store.status,'saved')
  assert.equal(store.totalsFor('t:root').stays,5)
  assert.deepEqual(store.entries().map(e=>e.place.id),['t:city'])
  store.change('t:city',1)
  assert.deepEqual(counts(),{'t:city':6,'t:missing':4,'t:kept':5,constructor:7})
  assert.equal(load(true).totalsFor('t:root').stays,10)
})

test('legacy aliases, lists and old scoped IDs migrate once',()=>{
  const {store,load,counts}=open({version:1,visited:['before','kept','t:old','t:missing','lost']})
  assert.equal(store.direct('t:city'),2)
  load().change('t:city',1)
  assert.deepEqual(counts(),{'t:city':3,'t:kept':1,'t:missing':1,lost:1})
})

test('bad counts and root are rejected, future versions are never overwritten',()=>{
  const {store,counts}=open({version:2,counts:{
    't:city':MAX_COUNT,'t:root':1,a:0,b:-1,c:0.5,d:MAX_COUNT+1,e:'2',f:MAX_COUNT,
  }})
  assert.equal(store.status,'corrupt')
  assert.equal(store.change('t:city',1),false)
  store.change('t:city',-1)
  assert.deepEqual(counts(),{'t:city':MAX_COUNT-1,f:MAX_COUNT})
  const future=open({version:3,counts:{untouched:1}})
  future.store.change('t:city',1)
  assert.deepEqual(future.counts(),{untouched:1})
})

test('storage events do not write back or lose unknown counts at the next edit',()=>{
  const {store,counts}=open({version:2,counts:{}})
  store.receive({key,newValue:JSON.stringify({version:1,regions:{'New name':2,'t:later':6}})})
  assert.deepEqual(counts(),{})
  store.change('t:city',1)
  assert.deepEqual(counts(),{'t:city':3,'t:later':6})
})
