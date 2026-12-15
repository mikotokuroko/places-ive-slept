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
export const scaleFor = (theme: Theme) => theme === 'light' ? STAY_SCALE : nightScale
export function stayStyle(stays: number, theme: Theme = 'light') {
  const scale = scaleFor(theme)
  for (let i = scale.length - 1; i > 0; i--) {
    if (stays >= scale[i].from) return scale[i]
  }
  return scale[0]
}

export const palettes = {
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
