import type { Atlas, Place } from './atlas.ts'
import { StayStore } from './stays.ts'

export const criteria = ['skill','personality','appearance'] as const
export type Criterion = typeof criteria[number]
export type Scores = Partial<Record<Criterion,number>>
export const ratingStep = 0.5
export const ratingMax = 5
export type LineStyle = 'solid' | 'dashed' | 'dotted'
export type LineColor = 'raspberry' | 'plum' | 'coral'

/** Only explicitly filled fields are stored. A photo is a local opaque ID. */
export interface Details {
  gender?: 'female' | 'male'
  mixed?: boolean
  countries?: string[]
  style?: LineStyle
  color?: LineColor
  scores?: Scores
  notes?: string
  photo?: string
}

export interface Connection {
  from: Place
  to: Place
  style: LineStyle
  color: LineColor
}

export interface JournalData {
  version: 1
  counts: Record<string, number>
  entries: Record<string,Details>
}

export interface JournalStorage {
  write(data: JournalData, additions: Map<string,Blob>): Promise<void>
  photo(id: string): Promise<Blob>
  close(): void
}

export const blankJournal = (): JournalData => ({version:1,counts:{},entries:{}})

function validScore(n: unknown): n is number {
  return typeof n==='number' && n>=ratingStep && n<=ratingMax && Number.isInteger(n/ratingStep)
}

export function rating(scores: Scores = {}): string | undefined {
  const values = criteria.map(key=>scores[key]).filter(validScore)
  if (values.length) return (values.reduce((a,b)=>a+b,0)/values.length).toFixed(1)
}

/** The root's direct child anchors every link, even for deeply nested places. */
export function countryOf(atlas: Atlas, id: string) {
  const path = [atlas.get(id),...atlas.ancestors(id)]
  return path.at(-2)!
}

function clean(atlas: Atlas, id: string, value: Details): Details {
  const result: Details = {}
  if (value.gender==='male' || value.gender==='female') result.gender = value.gender
  if (value.mixed) {
    result.mixed = true
    const origin = countryOf(atlas,id)
    const ids = new Set(value.countries)
    const destinations = atlas.children(atlas.root.id).filter(p=>p!==origin && ids.has(p.id))
    if (destinations.length) result.countries = destinations.map(p=>p.id)
    if (value.style==='dotted' || value.style==='dashed') result.style=value.style
    if (value.color==='coral' || value.color==='plum') result.color=value.color
  }
  for (const key of criteria) {
    const n=value.scores?.[key]
    if (validScore(n)) {
      result.scores ??= {}
      result.scores[key]=n
    }
  }
  if (value.notes?.trim()) result.notes=value.notes.trim()
  if (value.photo) result.photo=value.photo
  return result
}

const slot = (id:string,index:number)=>id+'#'+index
const split = (key:string):[string,number]=>[key.slice(0,key.lastIndexOf('#')), Number(key.slice(key.lastIndexOf('#')+1))]
export const photoIds = (data: JournalData) =>
  new Set(Object.values(data.entries).map(entry=>entry.photo).filter((id):id is string=>!!id))

/** A separate stay ledger and a sparse set of optional details per occurrence.
 * The adapter always supplies a v2 snapshot, including when the ledger is empty.
 * This prevents importing counts or handling storage events from the other map. */
export class Journal {
  readonly stays: StayStore
  readonly atlas: Atlas
  private storage?: JournalStorage
  private inbound = new Map<string,{place: Place; index: number}[]>()
  private data: JournalData
  private photos = new Map<string,Blob>()
  private revision = 0
  private changes = 0
  private pending = Promise.resolve()
  private listeners = new Set<()=>void>()
  status: 'saved'|'saving'|'failed'|'temporary'|'conflict'

  constructor(atlas: Atlas, storage?: JournalStorage, initial = blankJournal()) {
    this.atlas=atlas
    this.storage=storage
    this.data=initial
    this.status=storage ? 'saved' : 'temporary'
    this.stays=new StayStore(atlas,{
      getItem:()=>JSON.stringify({ version:2, atlas:atlas.definition.id, counts:initial.counts }),
      setItem:(_,raw)=>this.onCounts(JSON.parse(raw).counts),
    })
    this.recount()
    if (this.stays.status!=='saved') throw new Error('Invalid saved counts')
    for (const key of Object.keys(initial.entries)) {
      const [id,n]=split(key)
      if (Object.hasOwn(atlas.definition.retainedIds ?? {},id)) continue
      if (!Number.isInteger(n) || n<1 || n>this.stays.direct(id)) throw new Error('Invalid saved entry')
    }
  }

  subscribe=(listener:()=>void)=>{
    this.listeners.add(listener)
    return ()=>{this.listeners.delete(listener)}
  }
  snapshot=()=>this.revision
  private emit() {
    this.revision++
    this.listeners.forEach(fn=>fn())
  }

  private onCounts(counts: Record<string,number>) {
    const entries={...this.data.entries}
    const added = Object.keys(counts).find(id=>!this.data.counts[id] && counts[id]===1)
    for (const key of Object.keys(entries)) {
      const [id,n]=split(key)
      if (n <= (counts[id] ?? 0)) continue
      // StayStore may assign a single unnamed stay to its first named child.
      if (added && this.data.counts[id]===1 && this.atlas.ancestors(added).some(p=>p.id===id)) {
        entries[slot(added,1)]=entries[key]
      }
      delete entries[key]
    }
    this.data={version:1,counts,entries}
    this.persist()
  }

  entry(id:string, index:number) {
    const record=this.data.entries[slot(id,index)]
    if (!record?.countries) return record
    return {...record,countries:record.countries.filter(country=>this.atlas.index.has(country))}
  }

  hasDetails(id:string, onlyLast=false) {
    if (onlyLast) return !!this.entry(id,this.stays.direct(id))
    return Object.keys(this.data.entries).some(key=>split(key)[0]===id)
  }

  hasLinks(id:string) {
    return Object.entries(this.data.entries).some(([key,details])=>
      split(key)[0]===id && details.mixed && details.countries?.some(target=>this.atlas.index.has(target)))
  }

  /** Save all changed occurrences at once, retaining untouched pages. */
  update(id:string, updates: Map<number,Details>, pictures: Map<string,Blob>) {
    const entries={...this.data.entries}
    for (const [n,value] of updates) {
      if (!Number.isInteger(n) || n<1 || n>this.stays.direct(id)) throw new Error('Unknown stay')
      const record = clean(this.atlas,id,value)
      if (Object.keys(record).length) entries[slot(id,n)]=record
      else delete entries[slot(id,n)]
    }
    this.data={...this.data,entries}
    pictures.forEach((blob,key)=>this.photos.set(key,blob))
    this.persist()
  }

  private recount() {
    this.inbound.clear()
    for (const [key,record] of Object.entries(this.data.entries)) {
      if (!record.mixed) continue
      const [id,index] = split(key)
      if (!this.atlas.index.has(id)) continue
      for (const country of new Set(record.countries)) {
        if (!this.atlas.index.has(country)) continue
        const origins=this.inbound.get(country) ?? []
        origins.push({place:this.atlas.get(id),index})
        this.inbound.set(country,origins)
      }
    }
    const coverage=new Map<string,number>()
    this.inbound.forEach((origins,country)=>coverage.set(country,origins.length))
    this.stays.setCoverage(coverage)
  }

  linkedFrom(id:string) {
    return this.inbound.get(id) ?? []
  }

  connections(): Connection[] {
    const lines=new Map<string,Connection>()
    for (const [key,record] of Object.entries(this.data.entries)) {
      if (!record.mixed || !record.countries) continue
      const [id]=split(key)
      if (!this.atlas.index.has(id)) continue
      const from=countryOf(this.atlas,id)
      for (const target of record.countries) {
        if (!this.atlas.index.has(target)) continue
        const to=this.atlas.get(target)
        const pair=[from.id,to.id].sort().join('|')
        lines.set(pair,{from,to,style:record.style ?? 'solid',color:record.color ?? 'raspberry'})
      }
    }
    return [...lines.values()]
  }

  async picture(id: string) {
    const value=this.photos.get(id) ?? await this.storage?.photo(id)
    if (!value) throw new Error('Missing photo')
    return value
  }

  private persist() {
    this.recount()
    const data=this.data, changes=++this.changes
    const current=photoIds(data)
    for (const key of this.photos.keys()) if (!current.has(key)) this.photos.delete(key)
    const storage=this.storage
    if (!storage || this.status==='conflict') { this.emit(); return }
    this.status='saving'
    this.emit()
    const pictures=new Map(this.photos)
    // Serialize writes so a slow photo conversion cannot resurrect a removed stay.
    this.pending=this.pending.then(async()=>{
      try {
        await storage.write(data,pictures)
        for (const key of pictures.keys()) this.photos.delete(key)
        if (this.changes===changes) this.status='saved'
      } catch (error) {
        if (this.changes===changes) {
          this.status=error instanceof Error && error.name==='ConflictError' ? 'conflict' : 'failed'
        }
      }
      if (this.changes===changes) this.emit()
    })
  }
  get unsaved() { return !!this.changes && this.status!=='saved' }
  retry() { this.persist() }
  flush() { return this.pending }
  close() { this.storage?.close(); this.photos.clear() }
}
