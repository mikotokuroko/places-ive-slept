import type { Atlas, Level, Place } from './domain/atlas.ts'

export const languages = ['en', 'zh-CN', 'zh-TW'] as const
export type Language = typeof languages[number]

const messages = {
  findPlace: ['Search places','搜索地点','搜尋地點'],
  visitedShort: ['Visited','已去过','已去過'],
  coffee: ['Buy me a coffee','请我喝杯咖啡','請我喝杯咖啡'],
  github: ['View this project on GitHub','在 GitHub 上查看项目','在 GitHub 上查看專案'],
  noCities: ['No cities are listed here. Use the counter above to record a stay.',
    '此处没有城市列表。请用上方的计数器记录住宿。','此處沒有城市清單。請用上方的計數器記錄住宿。'],
  globalTitle: ['Countries & regions','国家和地区','國家和地區'],
  globalSummary: ['Regions','地区','地區'],
  globalOne: ['region','地区','地區'],
  globalSearch: ['Search countries or cities','搜索国家、地区或城市','搜尋國家、地區或城市'],
  globalSelect: ['Choose a country or region.', '选择国家或地区。', '選擇國家或地區。'],
  howWorld: ['Use + and − on the map to zoom, then drag to move. Select a country or region to open it. Tap a city dot or name to add a stay. Tap it again to remove its stays. Tap land away from the dots to record a country-only stay. Undo restores the full count. Use the list and + and − for repeat stays. Tap outside the area to return. Hong Kong and Macau each have one counter. Tap their outline to mark or unmark them.',
    '用地图上的 + 和 − 缩放，拖动可移动地图。选择国家或地区查看详情。点按城市圆点或名称记录一次住宿，再按一次移除该城市的全部记录。点按圆点外的陆地可只记录国家或地区。撤销可恢复原次数。用列表中的 + 和 − 调整次数，点按地区外的空白处返回。香港和澳门各自作为一个地点，点按轮廓即可记录或取消。',
    '使用地圖上的 + 和 − 縮放，拖曳可移動地圖。選擇國家或地區查看詳情。點選城市圓點或名稱記錄一次住宿，再按一次移除該城市的全部紀錄。點選圓點外的陸地可只記錄國家或地區。復原可恢復原次數。在清單中用 + 和 − 調整次數，點選地區外的空白處返回。香港和澳門各自作為一個地點，點選輪廓即可記錄或取消。'],
  howStates: ['Tap a US state to mark it. Zoom in to see major cities, or select a state to see them in the list.',
    '点按美国各州即可标记。放大地图可查看部分主要城市，也可以选择州，在列表中查看城市。',
    '點選美國各州即可標記。放大地圖可查看部分主要城市，也可以選擇州，在清單中查看城市。'],
  howWorldOnly: ['If your city isn’t listed, use the area counter. A single unspecified stay moves to the first city you add. Existing China stays in this browser carry over to the world map. Each atlas then saves its own records.',
    '如果列表中没有您要找的城市，可只记录地区。首次添加城市时，单次未指定住宿将转入该城市。首次使用时会复制本浏览器中的中国地图住宿记录，之后各地图独立保存。',
    '如果清單中沒有您要找的城市，可只記錄地區。首次新增城市時，單次未指定住宿將轉入該城市。首次使用時會複製本瀏覽器中的中國地圖住宿紀錄，之後各地圖獨立儲存。'],
  language: ['Language', '语言', '語言'],
  theme: ['Appearance', '外观', '外觀'],
  light: ['Light', '浅色', '淺色'],
  dark: ['Dark', '深色', '深色'],
  system: ['System', '跟随系统', '跟隨系統'],
  how: ['How it works', '使用说明', '使用說明'],
  help: ['How to use this map', '如何使用地图', '如何使用地圖'],
  export: ['Export PNG', '导出 PNG', '匯出 PNG'],
  exportShort: ['Export', '导出', '匯出'],
  legend: ['Map legend, number of stays', '地图图例，住宿次数', '地圖圖例，住宿次數'],
  stays: ['Stays', '住宿次数', '住宿次數'],
  stay: ['Stay', '住宿次数', '住宿次數'],
  staysShort: ['Stays', '次数', '次數'],
  count: ['{0} stays', '{0} 次住宿', '{0} 次住宿'],
  one: ['1 stay', '1 次住宿', '1 次住宿'],
  total: ['{0} stays in total.', '共住宿 {0} 次。', '共住宿 {0} 次。'],
  map: ['Interactive travel map', '互动旅行地图', '互動旅行地圖'],
  back: ['Back to', '返回', '返回'],
  mapZoom: ['Map zoom', '地图缩放', '地圖縮放'],
  zoomIn: ['Zoom in', '放大', '放大'],
  zoomOut: ['Zoom out', '缩小', '縮小'],
  fitMap: ['Fit map', '显示全图', '顯示全圖'],
  mapPlaces: ['Map places', '地图地点', '地圖地點'],
  mapKeys: ['Use arrow keys to move and Enter to open a region or toggle a city’s stays. Escape returns to the previous view.',
    '按方向键移动，回车键打开地区或切换城市的住宿记录，Esc 键返回上一级。', '按方向鍵移動，Enter 鍵開啟地區或切換城市的住宿紀錄，Esc 鍵返回上一層。'],
  sourcesPrivacy: ['Map sources and privacy','地图来源与隐私','地圖來源與隱私'],
  mapInfo: ['Map info','地图信息','地圖資訊'],
  unspecified: ['unspecified','未指定','未指定'],
  counter: ['Stay count for {0}', '{0}的住宿次数','{0}的住宿次數'],
  remove: ['Remove one stay from {0}','减少一次{0}住宿','減少一次{0}住宿'],
  add: ['Add one stay in {0}','增加一次{0}住宿','增加一次{0}住宿'],
  quick: ['Quick add a stay in {0}','快速增加一次{0}住宿','快速增加一次{0}住宿'],
  search: ['Search {0}', '搜索{0}', '搜尋{0}'],
  searchAll: ['Search {0} or {1}', '搜索{0}或{1}', '搜尋{0}或{1}'],
  saved: ['Saved in this browser only. No sync.', '仅保存在此浏览器，不会同步。', '僅儲存在此瀏覽器，不會同步。'],
  corrupt: ['Some saved data was unreadable. Check your stays before editing.',
    '部分数据无法读取，请先核对住宿记录。', '部分資料無法讀取，請先核對住宿紀錄。'],
  unavailable: ['Storage unavailable. Changes last until you reload.',
    '无法保存，刷新页面后更改将会丢失。','無法儲存，重新整理後將失去變更。'],
  newer: ['Saved data is from a newer version. Changes are temporary.',
    '数据来自较新版本，更改仅临时有效。','資料來自較新版本，變更僅暫時有效。'],
  explorer: ['Place explorer','地点列表','地點清單'],
  select: ['Select a {0} to add stays.', '选择{0}，记录住宿次数。', '選擇{0}，記錄住宿次數。'],
  stayedIn: ['Stays in','住宿地点','住宿地點'],
  areaOnly: ['{0} only','仅记录{0}','只記錄{0}'],
  unknown: ['{0} unspecified', '未指定{0}', '未指定{0}'],
  undo: ['Undo removal of {0}', '撤销移除{0}', '復原移除{0}'],
  removed: ['Removed {0}, {1}.', '已移除{0}的 {1}。', '已移除{0}的 {1}。'],
  assign: ['Your first {0} will take this stay.', '选择首个{0}后，这次住宿会转入该地。','選擇第一個{0}後，這次住宿會轉入該地。'],
  clear: ['Clear search', '清空搜索', '清除搜尋'],
  results: ['Results', '搜索结果','搜尋結果'],
  visited: ['Visited only','只看住过的','只看住過的'],
  empty: ['No stays here yet.', '这里还没有住宿记录。','這裡還沒有住宿紀錄。'],
  noMatch: ['No matching places.', '没有找到匹配的地点。','找不到符合的地點。'],
  showAll: ['Show all {0}', '显示所有{0}','顯示所有{0}'],
  about: ['About this map','关于地图','關於地圖'],
  closeInfo: ['Close map information','关闭地图信息','關閉地圖資訊'],
  yourStays: ['Your stays','住宿记录','住宿紀錄'],
  howStay: ['Open a region to zoom in. Tap outside it to go back. Tap a city on the map to record one stay. Tap it again to remove all its stays, or choose Undo to restore them. Select a city in the list to edit its count with + and −.',
    '点按地区放大地图，点按地区外的空白处返回。点按地图上的城市记录一次住宿，再点一次移除该城市的全部记录。误删时可点按“撤销”。在列表中选择城市，用 + 和 − 调整次数。',
    '點選地區放大地圖，點選地區外的空白處返回。點選地圖上的城市記錄一次住宿，再點一次移除該城市的所有紀錄。誤刪時可點選「復原」。在清單中選擇城市，用 + 和 − 調整次數。'],
  howOnly: ['With no city selected, use Region only to record an unspecified stay. Adding your first city assigns a single unspecified stay to it. Additional region-only stays count separately.',
    '如果不确定城市，可以只记录地区。只有一次未指定住宿时，首次添加城市会将这一次转入该城市。额外的地区住宿单独统计。',
    '如果不確定城市，可以只記錄地區。只有一次未指定住宿時，首次新增城市會將這一次轉入該城市。額外的地區住宿分開計算。'],
  howSave: ['Clearing website data removes your stays. Your PNG is made on this device.',
    '清除网站数据会删除记录。PNG 图片在本机生成。',
    '清除網站資料會刪除紀錄。PNG 圖片在本機產生。'],
  sources: ['Map sources','地图来源','地圖來源'],
  fonts: ['Local typefaces from Google Fonts are licensed under the SIL Open Font License.',
    '本站使用来自 Google Fonts 的本地字体，遵循 SIL 开放字体许可证。',
    '本站使用來自 Google Fonts 的本機字型，遵循 SIL 開放字型授權條款。'],
  exportTitle: ['Export map','导出地图','匯出地圖'],
  closeExport: ['Close export','关闭导出窗口','關閉匯出視窗'],
  preview: ['Preparing your map…','正在生成地图…','正在產生地圖…'],
  failed: ['Couldn’t create the PNG. Your stays are unchanged.', '无法生成 PNG，住宿记录没有改变。','無法產生 PNG，住宿紀錄沒有改變。'],
  startupFailed: ['The map couldn’t load. Your saved stays are unchanged.', '地图加载失败，住宿记录没有改变。','地圖載入失敗，住宿紀錄沒有改變。'],
  retry: ['Try again','重试','重試'],
  copy: ['Copy Image','复制图片','複製圖片'],
  download: ['Download PNG','下载 PNG','下載 PNG'],
  share: ['Share','分享','分享'],
  copied: ['Image copied to clipboard.', '图片已复制到剪贴板。','圖片已複製到剪貼簿。'],
  noCopy: ['Image copying is unavailable.', '无法使用图片复制功能。','無法使用圖片複製功能。'],
  copyFailed: ['Couldn’t copy the image.', '无法复制图片。','無法複製圖片。'],
  shareFailed: ['Couldn’t share the image.', '无法分享图片。','無法分享圖片。'],
  fallback: ['Download the PNG or press and hold the preview on iOS.', '请下载 PNG，或在 iOS 上长按预览图。','請下載 PNG，或在 iOS 上長按預覽圖。'],
  more: ['+{0} more', '另有 {0} 处', '另有 {0} 處'],
} as const satisfies Record<string, readonly [string, string, string]>

export class Labels {
  readonly language: Language
  private position: number

  constructor(language: Language = 'en') {
    this.language = language
    this.position = languages.indexOf(language)
  }

  t = (key: keyof typeof messages, ...values: (string | number)[]): string =>
    messages[key][this.position].replace(/\{(\d+)\}/g, (_,index) => String(values[index]))

  name = (place: Place) => place.names?.[this.language] ?? place.name

  placeLocale(atlas: Atlas) {
    return atlas.definition.placeLocales?.[this.language] ?? atlas.definition.locale
  }

  level = (level: Level, singular = false) =>
    level.names?.[this.language] ?? (singular ? level.singular : level.plural)

  summaryUnit(atlas: Atlas, area: Place, count: number) {
    if (area === atlas.root && atlas.definition.layout === 'global') {
      return this.t(count === 1 ? 'globalOne' : 'globalSummary').toLowerCase()
    }
    return this.level(atlas.levelForChildren(area.id),count === 1)
  }

  stay = (n: number) => n === 1 ? this.t('one') : this.t('count',n)
}
