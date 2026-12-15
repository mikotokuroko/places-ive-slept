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
      text = this.storage.getItem(this.key)
      if (text === null) {
        for (const oldKey of this.atlas.definition.legacyKeys ?? []) {
          text = this.storage.getItem(oldKey)
          if (text !== null) break
        }
      }
    } catch { this.status = 'unavailable'; return }
    if (text === null) return
    this.read(text)
  }

  private read(text: string | null) {
    this.status = 'saved'
    if (text === null) { this.counts.clear(); this.retained.clear(); this.totals.clear(); return }
    let input: unknown
    try { input = JSON.parse(text) } catch { this.status = 'corrupt'; return }
    const record = asRecord(input)
    if (record?.version !== undefined && record.version !== 2 && record.version !== 1) {
      this.status = 'newer'
      return
    }
    const legacy = record?.version !== 2
    if (record?.atlas !== undefined && record.atlas !== this.atlas.definition.id) {
      this.status = 'corrupt'
      return
    }
    const raw = legacy ? (record?.visited ?? record?.regions ?? record?.counts ?? input) : record?.counts
    const data = legacy && Array.isArray(raw)
      ? Object.fromEntries(raw.filter(v => typeof v === 'string').map(v => [v, true])) : asRecord(raw)
    if (!data) { this.status = 'corrupt'; return }
    const next = new Map<string, number>()
    const retained = new Map<PlaceId, number>()
    for (const [key, value] of Object.entries(data)) {
      const id = legacy ? this.atlas.fromLegacy(key) : key
      const inactive = id && Object.hasOwn(this.atlas.definition.retainedIds ?? {}, id)
      if (!id || (!inactive && !this.atlas.index.has(id)) || id === this.atlas.root.id) {
        this.status = 'corrupt'
        continue
      }
      const n = typeof value === 'boolean' ? Number(value) : value
      if (typeof n !== 'number' || !Number.isSafeInteger(n) || n < 0 || n > MAX_COUNT) {
        this.status = 'corrupt'
        continue
      }
      if (n) (inactive ? retained : next).set(id, n)
    }
    this.counts = next
    this.retained = retained
    this.totals.clear()
    if (legacy && this.status === 'saved') this.save()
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

  totalsFor(id: PlaceId): Totals {
    const known = this.totals.get(id)
    if (known) return known
    const direct = this.direct(id)
    const children = this.atlas.children(id)
    const result = { stays: direct, direct, children: 0, places: 0, cities: 0 }
    for (const child of children) {
      const sub = this.totalsFor(child.id)
      result.stays += sub.stays
      result.children += Number(sub.stays > 0)
      result.cities += sub.cities
      result.places += sub.places
    }
    if (direct > 0 && !result.children) result.places++
    if (!children.length && direct > 0) result.cities++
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

  /** A map tap affects only a leaf, never an area opened for browsing. */
  toggle(id: PlaceId): number {
    const place = this.atlas.get(id)
    if (!place.parentId || !this.atlas.isLeaf(id)) throw new Error('Expected a leaf place')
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
        !this.atlas.isLeaf(id) || !Number.isSafeInteger(count) || count < 1 || count > MAX_COUNT) return false
    this.counts.set(id, count)
    this.commit()
    return true
  }

  private commit() {
    this.totals.clear()
    this.save()
    this.notify()
  }

  entries(): { place: Place; count: number }[] {
    return [...this.counts].map(([id,count]) => ({ place: this.atlas.get(id), count }))
      .sort((a,b) => b.count - a.count || a.place.id.localeCompare(b.place.id))
  }
}
