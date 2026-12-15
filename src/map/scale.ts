// The four visit bands never change. Only the neutral ground adapts at night.
export const STAY_SCALE = [
  { from: 0, label: '0',   fill: '#f8f5ec', ink: '#211e16' },
  { from: 1, label: '1',   fill: '#e9cda9', ink: '#211e16' },
  { from: 2, label: '2–3', fill: '#cc9145', ink: '#211e16' },
  { from: 4, label: '4–7', fill: '#825c42', ink: '#ffffff' },
  { from: 8, label: '8+',  fill: '#492e21', ink: '#ffffff' },
] as const
const nightScale = [{...STAY_SCALE[0],fill:'#484746',ink:'#f1eee8'},...STAY_SCALE.slice(1)]
export type Theme = 'light' | 'dark'
export type MapTheme = Theme | 'rose' | 'plum'
export const isNight = (theme: MapTheme) => theme==='dark' || theme==='plum'
export const mapTheme = (theme:Theme, journal:boolean):MapTheme =>
  journal ? (theme==='light' ? 'rose' : 'plum') : theme
const roseScale=STAY_SCALE.map((band,i)=>({
  ...band,fill:['#fff8f2','#ffc9b9','#f37da2','#ac3969','#661937'][i],
  ink:i<3?'#2d0a1e':'#fff9f5',
}))
const plumScale=[{...roseScale[0],fill:'#543747',ink:'#fff2ec'},...roseScale.slice(1)]
const scales={light:STAY_SCALE,dark:nightScale,rose:roseScale,plum:plumScale}
export const scaleFor = (theme: MapTheme) => scales[theme]
export function stayStyle(stays: number, theme: MapTheme = 'light') {
  const scale = scaleFor(theme)
  for (let i = scale.length - 1; i > 0; i--) {
    if (stays >= scale[i].from) return scale[i]
  }
  return scale[0]
}

export const palettes = {
  rose: {
    ink:'#330d22',sea:'#e8d5d9',paper:'#fff8f3',pine:'#a12a59',muted:'#76535e',
    accent:'#c63570',land:'#eddbd2',inactive:'#eddbd2',coast:'#c6a8ab',
    grid:'#77515f1c',river:'#987d925c',boundary:'#ab838d',outer:'#855565',
    line:'#cfacb3',guide:'#804357ad',frame:'#69244545',focus:'#891246',
  },
  plum: {
    ink:'#fff3e6',sea:'#24101f',paper:'#301021',pine:'#fc94b0',muted:'#d1adb9',
    accent:'#ff92af',land:'#39212f',inactive:'#39212f',coast:'#604050',
    grid:'#f3aaca1e',river:'#e7bdd354',boundary:'#af8292',outer:'#d8a4b8',
    line:'#775062',guide:'#edbcd0b6',frame:'#edbcd066',focus:'#ffd3dd',
  },
  light: {
    ink:'#211e16', sea:'#d1dbd8', paper:'#fbf9f4', pine:'#825c42', muted:'#625e4e',
    accent:'#b25c33', land:'#e3ded1', inactive:'#e1dbcf', coast:'#bdb9a7',
    grid:'#73694f22', river:'#718e956b', boundary:'#9a957f', outer:'#797454',
    line:'#bfb8aa', guide:'#63573ca3', frame:'#211e1644', focus:'#5f402c',
  },
  dark: {
    ink:'#f1eee8', sea:'#1b2a35', paper:'#18191b', pine:'#e3bd95', muted:'#bcbab6',
    accent:'#eea27b', land:'#2e3032', inactive:'#2e3032', coast:'#44515b',
    grid:'#a6b1bf1e', river:'#8ebccf65', boundary:'#969591', outer:'#b1b4b5',
    line:'#454b50', guide:'#c1c3c5b6', frame:'#b8bbbe55', focus:'#f9d9b2',
  },
}

export const bodyFont = '"Atlas Sans", "Atlas Han", system-ui, sans-serif'
export const displayFont = '"Atlas Display", Georgia, serif'
export const italicFont = '"Atlas Italic", Georgia, serif'
export const hanFace = (locale: string) => locale === 'zh-TW' ? 'Atlas Traditional' : 'Atlas Han'
export const titleFace = (locale: string) => locale === 'zh-TW' ? 'Atlas Title Traditional' : 'Atlas Title'
export const localizedBody = (locale: string) => bodyFont.replace('Atlas Han',hanFace(locale))
