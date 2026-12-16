/** All geometry in one atlas uses the same projected plane (positive y points down). */
export type Point = [number, number]
export type Bounds = [number, number, number, number]
export type PlaceId = string

export interface Place {
  id: PlaceId
  parentId?: PlaceId
  name: string
  names?: Record<string,string>
  point: Point
  labelPoint?: Point
  radius?: number
  bounds?: Bounds
  /** Camera crop for territories with remote islands. Geometry uses full bounds. */
  viewBounds?: Bounds
  /** Override the child level for uneven trees or areas without a city list. */
  childLevel?: number
  /** An area that doubles as a single city. Its own outline is the stay target. */
  singlePlace?: boolean
  /** Directly markable subdivisions can share their parent's map with cities. */
  inline?: boolean
  shortName?: string
  /** Optional SVG symbol for the explorer heading, resolved by the atlas loader. */
  illustration?: string
  composite?: { level: Level; insets: Bounds[] }
  loadDetail?: () => Promise<void>
  geometry?: string
  aliases?: string[]
  legacyIds?: string[]
  sourceId?: string
  priority?: number
}

export interface MapLayers {
  land?: string
  grid?: string
  rivers?: string
  outline?: string
  reliefBounds?: Bounds
  reliefUrl?: string
}

export interface Attribution {
  label: string
  url: string
  detail: string
}

export interface Level {
  singular: string
  plural: string
  names?: Record<string,string>
}

export interface AtlasDefinition {
  id: string
  rootId: PlaceId
  nodes: Place[]
  layers: MapLayers
  projection: string
  locale: string
  levels: Level[]
  placeLocales?: Record<string,string>
  localized?: Record<string,{notes:string; projection:string; sources:Attribution[]}>
  notes: string
  sources: Attribution[]
  creditLine: string
  filename: string
  legacyKeys?: string[]
  /** Combine former districts under one destination without losing repeat stays. */
  mergedIds?: Record<PlaceId,PlaceId>
  /** A read-only starting snapshot before the first edit of a new edition. */
  previousEdition?: {
    atlasId: string
    legacyKeys?: string[]
    placeId: (source: string) => PlaceId | undefined
  }
  /** Opening crop in the atlas coordinate system. Print uses the whole extent. */
  openingBounds?: Bounds
  layout?: 'global' | 'regional'
  /** IDs outside this edition. Preserve saved counts without creating map places. */
  retainedIds?: Record<PlaceId, string[]>
  labelPolicy: {
    placeFont: string
    cityFont: string
    minimumFrame?: number
    abbreviations?: Record<string, string>
    offsets?: Record<string, Point>
    compactOffsets?: Record<string, Point>
    compactMarkedOffsets?: Record<string, Point>
    searchNormalize?: (query: string) => string
  }
}

/** The tree, index and naming policy are independent of the UI and map engine. */
export class Atlas {
  readonly definition: AtlasDefinition
  readonly root: Place
  readonly index = new Map<PlaceId, Place>()
  private childIndex = new Map<PlaceId, Place[]>()
  private previousIds = new Map<string, PlaceId>()

  constructor(definition: AtlasDefinition) {
    this.definition = definition
    for (const place of definition.nodes) {
      if (!place.id.startsWith(definition.id + ':') || this.index.has(place.id)) {
        throw new Error('Duplicate or unscoped place ID ' + place.id)
      }
      this.index.set(place.id, place)
      this.childIndex.set(place.id, [])
    }
    this.root = this.get(definition.rootId)
    if (this.root.parentId || !this.root.bounds) throw new Error('Expected a bounded root')
    for (const place of definition.nodes) {
      if (place === this.root) continue
      const parent = place.parentId && this.childIndex.get(place.parentId)
      if (!parent) throw new Error('Missing parent for ' + place.id)
      parent.push(place)
      for (const key of place.legacyIds ?? []) this.previousIds.set(key.toLowerCase(), place.id)
      if (place.parentId === this.root.id) {
        for (const name of [place.name, ...Object.values(place.names ?? {})]) this.previousIds.set(name.toLowerCase(), place.id)
      }
    }
    for (const [id, aliases] of Object.entries(definition.retainedIds ?? {})) {
      if (!id.startsWith(definition.id + ':') || this.index.has(id)) {
        throw new Error('Invalid retained ID ' + id)
      }
      for (const key of [id, ...aliases]) this.previousIds.set(key.toLowerCase(), id)
    }
    // A connected single-parent tree cannot contain an unreachable cycle.
    if (this.descendants(this.root.id).length !== this.index.size - 1) {
      throw new Error('Disconnected places in atlas')
    }
  }

  get(id: PlaceId): Place {
    const node = this.index.get(id)
    if (!node) throw new Error('Unknown place ' + id)
    return node
  }

  children(id: PlaceId): readonly Place[] {
    return this.childIndex.get(id) ?? []
  }

  isLeaf(id: PlaceId): boolean {
    return this.children(id).length === 0 && this.index.get(id)?.childLevel === undefined
  }

  canToggle(id: PlaceId): boolean {
    return this.countsAsCity(id) || this.index.get(id)?.inline === true
  }

  countsAsCity(id: PlaceId): boolean {
    return this.isLeaf(id) || this.index.get(id)?.singlePlace === true
  }

  ancestors(id: PlaceId): Place[] {
    const path: Place[] = []
    let node = this.get(id)
    while (node.parentId) {
      node = this.get(node.parentId)
      path.push(node)
    }
    return path
  }

  descendants(id: PlaceId): Place[] {
    return this.children(id).flatMap(child => [child, ...this.descendants(child.id)])
  }

  levelForChildren(id: PlaceId): Level {
    const levels = this.definition.levels
    return this.get(id).composite?.level ?? levels[this.get(id).childLevel ?? this.ancestors(id).length] ?? { singular: 'place', plural: 'places' }
  }

  fromLegacy(key: string) {
    return this.index.has(key) ? key : this.previousIds.get(key.toLowerCase())
  }

  search(id: PlaceId, raw: string): Place[] {
    const normalize = this.definition.labelPolicy.searchNormalize ?? ((s: string) => s.toLowerCase().trim())
    const query = normalize(raw)
    if (!query) return [...this.children(id)]
    const names = (p: Place) => [p.name, ...Object.values(p.names ?? {})]
    const exact = (p: Place) => names(p).some(name => normalize(name) === query) ? 2 :
      p.aliases?.some(alias => normalize(alias) === query) ? 1 : 0
    return this.descendants(id).filter(place =>
      [...names(place), ...(place.aliases ?? [])].some(term => normalize(term).includes(query)))
      .sort((a,b) => exact(b) - exact(a))
  }
}

export class AtlasRegistry {
  private atlases = new Map<string, Atlas>()

  register(definition: AtlasDefinition): Atlas {
    if (this.atlases.has(definition.id)) throw new Error('Atlas is already registered')
    const atlas = new Atlas(definition)
    this.atlases.set(definition.id, atlas)
    return atlas
  }

  get(id: string): Atlas {
    const atlas = this.atlases.get(id)
    if (!atlas) throw new Error('Unknown atlas ' + id)
    return atlas
  }
}

/** The root's direct child owns every level of a destination. */
export function countryOf(atlas: Atlas, id: string) {
  const path = [atlas.get(id),...atlas.ancestors(id)]
  return path.at(-2)!
}

/** Navigation is read-only. The interaction layer chooses whether to change a stay. */
export class AtlasNavigation {
  readonly atlas: Atlas
  area: Place
  selected?: Place

  constructor(atlas: Atlas) {
    this.atlas = atlas
    this.area = atlas.root
  }

  open(id: PlaceId) {
    const place = this.atlas.get(id)
    if (place.parentId && (this.atlas.isLeaf(id) || place.inline)) {
      const parent = this.atlas.get(place.parentId)
      this.area = parent.inline && parent.parentId ? this.atlas.get(parent.parentId) : parent
      this.selected = place
    } else {
      this.area = place
      this.selected = undefined
    }
  }

  back() {
    if (this.area.parentId) this.open(this.area.parentId)
  }
}
