import type { AtlasDefinition, Attribution, Bounds, MapLayers, Place } from '../domain/atlas.ts'
import { chinaLegacyKeys, retainedIds, sourceList } from './china.ts'

const languageCodes = ['en', 'zh-CN', 'zh-TW'] as const
const countries = {
  singular:'country', plural:'countries',
  names:{'zh-CN':'国家和地区','zh-TW':'國家和地區'},
}
const states = {singular:'state',plural:'states',names:{'zh-CN':'州及特区','zh-TW':'州及特區'}}
const regions = {singular:'region', plural:'regions', names:{'zh-CN':'地区','zh-TW':'地區'}}
const cities = {singular:'city', plural:'cities', names:{'zh-CN':'城市','zh-TW':'城市'}}

const notes = [
  'Countries and territories are grouped for travel records. Boundaries and names vary by source. City lists are curated. Hong Kong and Macau each have one counter. The China map opens by region.',
  '本图按旅行记录需要划分国家和地区。不同来源的名称和边界可能存在差异。仅列出部分城市，香港、澳门各自作为一个地点记录。中国地图按省级地区展开。',
  '本圖依旅行紀錄需要劃分國家和地區。不同來源的名稱和邊界可能有所差異。僅列出部分城市，香港、澳門各自作為一個地點記錄。中國地圖依省級地區展開。',
]
const projection = [
  'Web Mercator, centered on Greenwich. The world view spans 84° N to 60° S and enlarges polar areas. Some views focus on the main islands or mainland. The US uses an Albers map with Alaska and Hawaii shown in separate insets.',
  '采用网络墨卡托投影，中央经线为 0°。世界地图显示北纬 84° 至南纬 60°，高纬度地区面积会放大。部分地图以主要岛屿或大陆为中心。美国地图采用阿尔伯斯投影，阿拉斯加和夏威夷以插图显示。',
  '採用網路麥卡托投影，中央經線為 0°。世界地圖顯示北緯 84° 至南緯 60°，高緯度地區面積會放大。部分地圖以主要島嶼或大陸為中心。美國地圖採用阿爾伯斯投影，阿拉斯加和夏威夷以插圖顯示。',
]

function attribution(index: number): Attribution[] {
  const sources=sourceList(languageCodes[index])
  const geography = {
    label:'Natural Earth · Admin 0 v5.1.1',
    url:'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-details/',
    detail:[
      'Public domain. Map Units, Countries and Scale Rank Minor Islands are grouped, projected and simplified. Coastal detail for 香港, 澳门 and 台湾 is adapted from CTAmap v2.',
      '公有领域。国家和地区边界经整合、投影和简化。香港、澳门和台湾的海岸细节改编自 CTAmap v2。',
      '公有領域。國家和地區邊界經整合、投影和簡化。香港、澳門和臺灣的海岸細節改編自 CTAmap v2。',
    ][index],
  }
  const names = {
    label:'Natural Earth · Populated Places v5.1.2',
    url:'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-populated-places/',
    detail:['Additional city names and translations, public domain.',
      '补充城市名称与译名，公有领域。','補充城市名稱與譯名，公有領域。'][index],
  }
  const lakes = {
    label:'Natural Earth · Lakes v5.0.0',
    url:'https://www.naturalearthdata.com/downloads/10m-physical-vectors/10m-lakes/',
    detail:['Great Lakes shorelines, public domain.','五大湖岸线，公有领域。','五大湖岸線，公有領域。'][index],
  }
  return [geography,names,lakes,...sources]
}

// Old areas outside the standalone edition are mapped only when first opening
// the world atlas. A historic place without a matching city stays unspecified.
const formerCities: Record<string,string> = {
  TPE:'1668341', KHH:'1673820', TXG:'1668399', TNN:'1668355', TPQ:'12908892',
  TAO:'6696918', HSQ:'1675151', KEE:'1678228', CYI:'1678836', HUA:'1674504',
  TTT:'1668295', ILA:'1674199',
}

function previousId(id: string) {
  if (id === 'cn:71' || id.startsWith('cn:71:')) {
    const city = formerCities[id.slice(-3)]
    return city ? 'world:TW:' + city : 'world:TW'
  }
  if (id === 'cn:81' || id === 'cn:81:8101') return 'world:HK'
  if (id === 'cn:82' || id === 'cn:82:8201') return 'world:MO'
  return id.startsWith('cn:') ? 'world:CN:' + id.slice(3) : undefined
}

function previousEdition(detail: Place[]) {
  // Resolve short codes such as GD only inside the former China storage key.
  // The same string can name a different place in the world edition.
  const aliases = new Map<string,string>()
  for (const place of detail) {
    if (!place.legacyIds) continue
    for (const key of [...place.legacyIds,place.name,...Object.values(place.names ?? {})]) {
      aliases.set(key.toLowerCase(),place.id)
    }
    delete place.legacyIds
  }
  for (const [oldId,keys] of Object.entries(retainedIds)) {
    const current = previousId(oldId)
    if (current) for (const key of keys) aliases.set(key.toLowerCase(),current)
  }
  return {
    atlasId:'cn',
    legacyKeys:chinaLegacyKeys,
    placeId:(key: string) => previousId(key) ?? aliases.get(key.toLowerCase()),
  }
}

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Unable to load atlas')
  return response.json()
}

interface StateSheet {
  bounds: Bounds
  geometry: Record<string,Place>
  cities: Record<string,Place>
  insets: Record<string,Bounds>
}

/** States are marked in place. Their optional cities keep the same global IDs. */
function addStates(nodes: Place[], sheet: StateSheet, base: string) {
  const us = nodes.find(p=>p.id==='world:US')!
  us.composite = { level:states, insets:Object.values(sheet.insets) }
  us.viewBounds = sheet.bounds
  for (const state of Object.values(sheet.geometry)) {
    state.inline = true
    state.childLevel = 2
    state.shortName = state.id.split(':').at(-1)
    if (state.shortName==='AK' || state.shortName==='HI') state.priority=0
    nodes.push(state)
  }
  nodes.push(...Object.values(sheet.cities))
  deferGeometry(us,Object.values(sheet.geometry),async ()=>
    Object.values((await read<StateSheet>(base+'data/us-composite.json')).geometry))
}

// Attach only paths, in place, after checking the entire sheet against the index.
function deferGeometry(country: Place, places: Place[], fetchPlaces: () => Promise<Place[]>) {
  let pending: Promise<void> | undefined
  country.loadDetail = () => pending ??= fetchPlaces().then(rows => {
    const paths = new Map(rows.map(p=>[p.id,p.geometry]))
    if (rows.length !== places.length || places.some(p=>!paths.get(p.id)?.match(/^M[-0-9., MZ]+Z$/))) {
      throw new Error('Incomplete country geometry')
    }
    for (const place of places) place.geometry = paths.get(place.id)
    delete country.loadDetail
  }).catch(error => {
    pending = undefined
    throw error
  })
}

const illustratedCountries = new Set([
  'AT','AU','BR','CA','CH','CN','DE','EG','ES','FR','GB','HK',
  'IN','IT','JP','KR','MO','SE','SG','TH','TR','TW','US','VN',
])

/** One atlas with national, subnational and point-based child layers. */
export async function loadWorld(base: string): Promise<AtlasDefinition> {
  const [{nodes, ...layers}, {destinations,detail,sheet}] = await Promise.all([
    read<{nodes:Place[]} & MapLayers>(base + 'data/world.json'),
    read<{destinations:Place[]; detail:Place[]; sheet:StateSheet}>(base + 'data/world-index.json'),
  ])
  layers.reliefUrl = base + 'data/world-relief.webp'
  layers.reliefBounds = nodes[0].bounds
  const englishNames = new Map(destinations.filter(p=>p.parentId==='world:CN').map(p=>[p.sourceId,p.name]))
  const prominent = ['US','CN','BR','AU','CA','RU','GB','IN','EG','ZA','JP','AR',
    'MX','ID','FR','NG','IR','DZ','ES','KZ','PE','CD','SA','ET',
    'TW','HK','KR','PH','TH','VN','MY','SG']
  for (const place of nodes) {
    const code = place.id.slice(6)
    if (illustratedCountries.has(code)) place.illustration = base + 'assets/destinations.svg#' + code
    const priority = prominent.indexOf(code)
    if (priority >= 0) place.priority = priority
    if (place.id === 'world:HK' || place.id === 'world:MO') place.singlePlace = true
    if (place.parentId) place.childLevel = place.id === 'world:CN' ? 1 : 2
  }
  for (const place of detail) {
    const alias = englishNames.get(place.sourceId)
    if (alias) place.aliases = [...place.aliases ?? [], alias]
    if (place.id === 'world:CN:44:4401') place.priority = 0
    if (place.id === 'world:CN:44:4403') place.priority = 1
  }
  // The detailed tree owns stays for these cities. Use the short list solely for search.
  nodes.push(...destinations.filter(p=>p.parentId!=='world:CN'), ...detail)
  addStates(nodes,sheet,base)
  deferGeometry(nodes.find(p=>p.id==='world:CN')!,detail,()=>read(base+'data/world-detail.json'))
  const info = (index:number)=>({notes:notes[index],projection:projection[index],sources:attribution(index)})
  return {
    id:'world', rootId:'world:root', nodes, layers, layout:'global',
    openingBounds:[7000,-7600,17000,1060],
    locale:'en', placeLocales:{'zh-CN':'zh-CN','zh-TW':'zh-TW'},
    levels:[countries,regions,cities],
    ...info(0),
    localized:{'zh-CN':info(1),'zh-TW':info(2)},
    creditLine:'Natural Earth 5.1.1 & 5.1.2  ·  Cheng et al., CTAmap v2  ·  GeoNames.org\nAdapted under CC BY 4.0  ·  creativecommons.org/licenses/by/4.0/',
    filename:'places-ive-slept-world.png',
    retainedIds:{'world:AQ':['AQ','ATA','Antarctica','南极洲','南極洲']},
    mergedIds:{
      'world:HK:12747064':'world:HK', 'world:HK:1819609':'world:HK', 'world:HK:12747063':'world:HK',
      'world:MO:1821274':'world:MO', 'world:MO:1821263':'world:MO', 'world:MO:13527314':'world:MO', 'world:MO:1821292':'world:MO',
    },
    previousEdition:previousEdition(detail),
    labelPolicy:{
      placeFont:'"Atlas Han", sans-serif',
      cityFont:'"Atlas Han", sans-serif',
      minimumFrame:1.6,
      abbreviations:{'United Kingdom':'UK','United States':'USA','Democratic Republic of the Congo':'DR Congo',
        'South Georgia and the South Sandwich Islands':'S. Georgia',
        '南乔治亚和南桑威奇群岛':'南乔治亚', '南喬治亞與南桑威奇':'南喬治亞'},
      offsets:{'world:CN:11':[-18,-26],'world:CN:12':[38,1],'world:CN:31':[38,0]},
      compactOffsets:{'world:CN:44':[9,6],'world:CN:11':[28,-9],'world:CN:12':[48,16],'world:CN:31':[40,0]},
      searchNormalize: query => query.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'')
        .replaceAll('臺','台').replaceAll('ł','l').replace(/[\s'’.,()-]/g,'').replace(/市$/,''),
    },
  }
}
