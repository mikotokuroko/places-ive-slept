import type { Atlas, Place, PlaceId } from './atlas.ts'

export const MAX_COUNT = 999999
export type PersistenceState = 'saved' | 'unavailable' | 'corrupt' | 'newer'
type StoragePort = Pick<Storage, 'getItem' | 'setItem'>

export interface Totals {
  stays: number
  direct: number
  children: number
  cities: number
  places: number
}

function browserStorage(): StoragePort | undefined {
  try { return window.localStorage } catch { return undefined }
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : undefined
}

function firstSaved(storage: StoragePort, current: string, older: string[] = []) {
  for (const key of [current,...older]) {
    const value = storage.getItem(key)
    if (value !== null) return value
  }
  return null
}

type Snapshot = { data: Record<string,unknown>; legacy: boolean } | 'corrupt' | 'newer'

/** Decode both editions through one schema. Never assume the shape of future records. */
function decodeSnapshot(text: string, atlasId: string): Snapshot {
  let input: unknown
  try { input = JSON.parse(text) } catch { return 'corrupt' }
  const record = asRecord(input)
  if (record?.version !== undefined && record.version !== 2 && record.version !== 1) return 'newer'
  if (record?.atlas !== undefined && record.atlas !== atlasId) return 'corrupt'
  const legacy = record?.version !== 2
  const raw = legacy ? (record?.visited ?? record?.regions ?? record?.counts ?? input) : record?.counts
  const data = legacy && Array.isArray(raw)
    ? Object.fromEntries(raw.filter(v => typeof v === 'string').map(v => [v, true])) : asRecord(raw)
  return data ? {data,legacy} : 'corrupt'
}

/**
 * Each record is a direct stay count, never a cached sum. A regional stay has no
 * assigned city. A single unnamed first stay can be assigned to the first child.
 * Multiple explicitly entered stays are never silently decremented.
 */
export class StayStore {
  readonly atlas: Atlas
  readonly key: string
  private storage?: StoragePort
  private counts = new Map<PlaceId, number>()
  private links = new Map<PlaceId, number>()
  private retained = new Map<PlaceId, number>()
  private totals = new Map<PlaceId, Totals>()
  private listeners = new Set<() => void>()
  private revision = 0
  status: PersistenceState = 'saved'

  constructor(atlas: Atlas, storage: StoragePort | null | undefined = browserStorage()) {
    this.atlas = atlas
    this.key = 'places-ive-slept:v2:' + atlas.definition.id
    this.storage = storage ?? undefined
    this.restore()
  }

  snapshot = () => this.revision
  subscribe = (listener: () => void) => {
    this.listeners.add(listener)
    return () => { this.listeners.delete(listener) }
  }

  private notify() {
    this.revision++
    this.listeners.forEach(listener => listener())
  }

  private restore() {
    if (!this.storage) { this.status = 'unavailable'; return }
    let text: string | null
    try {
      text = firstSaved(this.storage,this.key,this.atlas.definition.legacyKeys)
    } catch { this.status = 'unavailable'; return }
    if (text === null) {
      this.restorePreviousEdition()
      return
    }
    this.read(text,true)
  }

  /** Copy valid direct counts from an earlier atlas. Never modify the source key. */
  private restorePreviousEdition() {
    const origin = this.atlas.definition.previousEdition
    if (!origin || !this.storage) return
    try {
      const text = firstSaved(this.storage,'places-ive-slept:v2:' + origin.atlasId,origin.legacyKeys)
      if (!text) return
      const source = decodeSnapshot(text,origin.atlasId)
      if (typeof source === 'string') return
      for (const [oldId, value] of Object.entries(source.data)) {
        const id = origin.placeId(oldId)
        if (!id || id === this.atlas.root.id) continue
        const n = value === true ? 1 : value
        if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 1 || n > MAX_COUNT) continue
        const destination = this.atlas.index.has(id) ? this.counts : this.retained
        destination.set(id, Math.min(MAX_COUNT, (destination.get(id) ?? 0) + n))
      }
    } catch { /* Invalid prior data never blocks a new atlas. */ }
  }

  private read(text: string | null, migrate = false) {
    this.status = 'saved'
    if (text === null) { this.counts.clear(); this.retained.clear(); this.totals.clear(); return }
    const snapshot = decodeSnapshot(text,this.atlas.definition.id)
    if (typeof snapshot === 'string') { this.status = snapshot; return }
    const { data, legacy } = snapshot
    const next = new Map<string, number>()
    const retained = new Map<PlaceId, number>()
    const { mergedIds } = this.atlas.definition
    for (const [key, value] of Object.entries(data)) {
      const source = legacy ? this.atlas.fromLegacy(key) ?? key : key
      const id = mergedIds && Object.hasOwn(mergedIds,source) ? mergedIds[source] : source
      if (!id.trim() || id === this.atlas.root.id) {
        this.status = 'corrupt'
        continue
      }
      const n = typeof value === 'boolean' ? Number(value) : value
      if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > MAX_COUNT) {
        this.status = 'corrupt'
        continue
      }
      if (n) {
        // Only explicit migrations change IDs. An absent place may return in a later atlas.
        const destination = this.atlas.index.has(id) ? next : retained
        destination.set(id, Math.min(MAX_COUNT, (destination.get(id) ?? 0) + n))
      }
    }
    this.counts = next
    this.retained = retained
    this.totals.clear()
    if (migrate && legacy && this.status === 'saved') this.save()
  }

  /** Refresh other tabs on this device only. Never write in response to a storage event. */
  receive(event: Pick<StorageEvent, 'key' | 'newValue'>) {
    if (event.key !== this.key && event.key !== null) return
    this.read(event.newValue)
    this.notify()
  }

  private save() {
    if (this.status === 'newer' || !this.storage) return
    try {
      this.storage.setItem(this.key, JSON.stringify({
        version: 2, atlas: this.atlas.definition.id, counts: Object.fromEntries([...this.retained, ...this.counts]),
      }))
      this.status = 'saved'
    } catch { this.status = 'unavailable' }
  }

  direct(id: PlaceId): number { return this.counts.get(id) ?? 0 }

  /** Validate stored occurrences even if their place is absent from this atlas. */
  savedCount(id: PlaceId) { return this.retained.get(id) ?? this.direct(id) }

  /** Coverage includes every level of a linked city's path. Each parent adds
   * its own coverage once and excludes the same links from its children's totals. */
  setCoverage(links: ReadonlyMap<PlaceId,number>) {
    this.links = new Map(links)
    this.totals.clear()
  }

  linked(id: PlaceId) { return this.links.get(id) ?? 0 }

  totalsFor(id: PlaceId): Totals {
    const known = this.totals.get(id)
    if (known) return known
    const direct = this.direct(id)
    const children = this.atlas.children(id)
    const result = { stays: direct, direct, children: 0, places: 0, cities: 0 }
    for (const child of children) {
      const sub = this.totalsFor(child.id)
      result.stays += sub.stays - this.linked(child.id)
      result.children += Number(sub.stays > 0)
      result.cities += sub.cities
      result.places += sub.places
    }
    result.stays += this.linked(id)
    if (direct > 0 && !result.children) result.places++
    if ((this.atlas.countsAsCity(id) && direct>0) || (this.atlas.isLeaf(id) && this.linked(id)>0)) result.cities++
    this.totals.set(id, result)
    return result
  }

  isAssignable(id: PlaceId) {
    const current = this.totalsFor(id)
    return current.direct === 1 && current.children === 0
  }

  change(id: PlaceId, step: 1 | -1): boolean {
    const place = this.atlas.get(id)
    if (!place.parentId) return false
    const next = this.direct(id) + step
    if (next < 0 || next > MAX_COUNT) return false
    if (step === 1 && next === 1) {
      for (const ancestor of this.atlas.ancestors(id)) {
        if (this.isAssignable(ancestor.id)) {
          this.counts.delete(ancestor.id)
          break
        }
      }
    }
    if (next) this.counts.set(id, next)
    else this.counts.delete(id)
    this.commit()
    return true
  }

  /** Browsing a parent never changes its total. Only direct stay targets toggle. */
  toggle(id: PlaceId): number {
    const place = this.atlas.get(id)
    if (!place.parentId || !this.atlas.canToggle(id)) throw new Error('Expected a direct stay target')
    const removed = this.direct(id)
    if (removed) {
      this.counts.delete(id)
      this.commit()
    } else {
      this.change(id, 1)
    }
    return removed
  }

  /** Restore the exact count without reassigning any other stay. */
  restoreRemoved(id: PlaceId, count: number, revision: number): boolean {
    if (revision !== this.revision || this.direct(id) || !this.atlas.get(id).parentId ||
        !this.atlas.canToggle(id) || !Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) return false
    this.counts.set(id, count)
    this.commit()
    return true
  }

  /** Save an explicit blank edition so a later reload cannot import older data. */
  reset() {
    this.counts.clear()
    this.commit()
  }

  private commit() {
    this.totals.clear()
    this.save()
    this.notify()
  }

  entries(): { place: Place; count: number }[] {
    // Print explicitly selected cities, never the extra countries or intermediate regions.
    const counts=new Map(this.counts)
    for (const [id,n] of this.links) if (this.atlas.isLeaf(id)) counts.set(id,this.direct(id)+n)
    return [...counts].map(([id,count]) => ({ place: this.atlas.get(id), count }))
      .sort((a,b) => b.count - a.count || a.place.id.localeCompare(b.place.id))
  }
}
