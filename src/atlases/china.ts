import type { AtlasDefinition, Attribution, MapLayers, Place } from '../domain/atlas.ts'

const sources: Attribution[] = [
  {
    label: 'Natural Earth · Public domain',
    url: 'https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-1-states-provinces/',
    detail: 'Admin 1 and Land v5.1.1, Rivers v5.0.0 and Shaded Relief (SR_LR, file v2.0.0). Boundaries are grouped, projected and simplified for this map.',
  },
  {
    label: 'CTAmap v2 · CC BY 4.0',
    url: 'https://doi.org/10.5281/zenodo.22179207',
    detail: 'Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026). Prefecture boundaries from the 2026 snapshot are projected, simplified and fitted to regional outlines.',
  },
  {
    label: 'GeoNames · CC BY 4.0',
    url: 'https://www.geonames.org/export/',
    detail: 'Places from cities500 on 15 December 2026. Names are localized and coordinates projected for the atlas.',
  },
  {
    label: 'Creative Commons Attribution 4.0',
    url: 'https://creativecommons.org/licenses/by/4.0/',
    detail: 'License for the adapted CTAmap and GeoNames data.',
  },
  {
    label: 'Administrative divisions · 2023',
    url: 'https://github.com/modood/Administrative-divisions-of-China/tree/c49d495b40ac73eb1a66f6eeae5f8fd10696f035',
    detail: 'City names and groupings adapted from the 2023 dataset by modood (WTFPL 2).',
  },
]

function credits(traditional: boolean) {
  const labels = ['Natural Earth · '+(traditional?'公有領域':'公有领域'), 'CTAmap v2 · CC BY 4.0', 'GeoNames · CC BY 4.0',
    traditional?'創用 CC 姓名標示 4.0':'知识共享署名 4.0',traditional?'行政區劃 · 2023':'行政区划 · 2023']
  const details = traditional ? [
    '行政區及陸地 v5.1.1、河流 v5.0.0、地形暈渲 SR_LR v2.0.0。邊界經過整合、投影及簡化。',
    'Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026)。2026 年地級邊界經過投影、簡化，並與地區輪廓對齊。',
    '城市資料取自 2026 年 12 月 15 日的 cities500。地名已在地化，座標經過投影。',
    'CTAmap 及 GeoNames 資料的授權條款。',
    '城市名稱和分組參考 modood 於 2023 年發布的資料（WTFPL 2）。',
  ] : [
    '行政区及陆地 v5.1.1、河流 v5.0.0、地形晕渲 SR_LR v2.0.0。边界经过整合、投影和简化。',
    'Cheng, R., Xiao, C., Wang, Y. & Hu, Y. (2026)。2026 年地级边界经过投影、简化，并与地区轮廓对齐。',
    '城市数据取自 2026 年 12 月 15 日的 cities500。地名已本地化，坐标经过投影。',
    'CTAmap 和 GeoNames 数据的许可条款。',
    '城市名称和分组参考 modood 于 2023 年发布的数据（WTFPL 2）。',
  ]
  return sources.map((source,i) => ({...source,label:labels[i],detail:details[i]}))
}

export function sourceList(locale: string) {
  return locale === 'en' ? sources : credits(locale === 'zh-TW')
}

async function read<T>(url: string): Promise<T> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Unable to load the map')
  return response.json()
}

// Existing v1 and v2 stays for places outside this edition remain on-device.
export const chinaLegacyKeys = ['places-ive-slept:cn:v1','places-ive-slept:v1','places-ive-been:china:v1','places-ive-been:v1']
export const retainedIds: Record<string, string[]> = {
  'cn:71': ['71', 'TW', 'CN-TW', '台湾', '臺灣', '台灣'],
  'cn:81': ['81', 'HK', 'CN-HK', '香港'],
  'cn:82': ['82', 'MO', 'CN-MO', '澳门', '澳門'],
  'cn:81:8101': [],
  'cn:82:8201': [],
}
for (const code of 'CHA CYI CYQ HSQ HSZ HUA ILA KEE KHH KIN MIA NAN PEN PIF TAO TNN TPE TPQ TTT TXG YUN'.split(' ')) {
  retainedIds['cn:71:71' + code] = []
}

type CityGeometry = Pick<Place,'geometry'|'bounds'|'labelPoint'|'radius'>

/** Geography, typography, hierarchy and projection defaults are specific to this atlas. */
export async function loadChina(base: string): Promise<AtlasDefinition> {
  const [{ nodes, ...layers }, shapes] = await Promise.all([
    read<{ nodes: Place[] } & MapLayers>(base + 'data/china.json?v=2'),
    read<Record<string,CityGeometry>>(base + 'data/cities.json?v=2'),
  ])
  const firstLabels = ['4401','4403','4406','4419','4404','4407','4402','4414','4408','4405','4413','4417','4418','4409']
    .map(id => 'cn:44:' + id)
  for (const node of nodes) {
    if (shapes[node.id]) Object.assign(node, shapes[node.id])
    const priority = firstLabels.indexOf(node.id)
    if (priority !== -1) node.priority = priority
  }
  return {
    id: 'cn',
    rootId: 'cn:root',
    nodes,
    layers: { ...layers, reliefUrl: base + 'data/relief.webp' },
    projection: 'Albers equal-area, 105° E central meridian, 25° N and 47° N standard parallels.',
    locale: 'zh-CN',
    placeLocales: { 'zh-TW':'zh-TW' },
    levels: [
      { singular: 'region', plural: 'regions', names:{'zh-CN':'地区','zh-TW':'地區'} },
      { singular: 'city', plural: 'cities', names:{'zh-CN':'城市','zh-TW':'城市'} },
    ],
    filename: 'places-ive-slept-cn.png',
    retainedIds,
    legacyKeys: chinaLegacyKeys,
    labelPolicy: {
      placeFont: '"Atlas Han", "PingFang SC", "Microsoft YaHei", sans-serif',
      cityFont: '"Atlas Han", "PingFang SC", "Microsoft YaHei", sans-serif',
      minimumFrame: 14,
      offsets: {
        'cn:11': [-18,-26], 'cn:12': [38,1], 'cn:31': [38,0],
      },
      compactOffsets: {
        'cn:11':[28,-9], 'cn:12':[48,16], 'cn:31':[40,0], 'cn:35':[31,-6],
      },
      compactMarkedOffsets: { 'cn:44':[52,14], 'cn:35':[40,-7], 'cn:11':[21,-29], 'cn:31':[38,3] },
      searchNormalize: query => query.trim().toLowerCase().replace(/\s/g,'')
        .replaceAll('臺','台').replace(/市$/,''),
    },
    notes: 'Regions and boundaries vary by source. City areas include prefectures and county-level units, sometimes named after their seat. This map groups places for travel records.',
    creditLine: 'Natural Earth 5.1.1  ·  Cheng et al., CTAmap v2  ·  GeoNames.org\nAdapted under CC BY 4.0  ·  creativecommons.org/licenses/by/4.0/',
    sources,
    localized: {
      'zh-CN': {
        notes: '不同来源的地区名称和边界可能存在差异。城市范围包括地级和县级行政区，部分以行政驻地命名。本图仅用于记录旅行。',
        projection: '阿尔伯斯等积投影，中央经线为东经 105°，标准纬线为北纬 25° 和 47°。',
        sources: credits(false),
      },
      'zh-TW': {
        notes: '不同來源的地區名稱和邊界可能存在差異。城市範圍包括地級和縣級行政區，部分以行政中心命名。本圖僅用於記錄旅行。',
        projection: '阿爾伯斯等積投影，中央經線為東經 105°，標準緯線為北緯 25° 和 47°。',
        sources: credits(true),
      },
    },
  }
}
