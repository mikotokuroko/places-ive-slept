// The four visit bands never change. Only the neutral ground adapts at night.
export const STAY_SCALE = [
  { from: 0, label: '0',   fill: '#faf9f3', ink: '#102c2c' },
  { from: 1, label: '1',   fill: '#a6e2d9', ink: '#102c2c' },
  { from: 2, label: '2–3', fill: '#42baac', ink: '#102c2c' },
  { from: 4, label: '4–7', fill: '#0f7369', ink: '#ffffff' },
  { from: 8, label: '8+',  fill: '#093e38', ink: '#ffffff' },
] as const
const nightScale = [{...STAY_SCALE[0],fill:'#364649',ink:'#edf4ee'},...STAY_SCALE.slice(1)]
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
    ink:'#102c2c', sea:'#d5e7ec', paper:'#fffefa', pine:'#105b53', muted:'#45625f',
    accent:'#c65229', land:'#e4e9e1', inactive:'#e1e8e1', coast:'#b6cccc',
    grid:'#486b7224', river:'#64a3b86e', boundary:'#8a9e99', outer:'#60827c',
    line:'#b3c4bf', guide:'#3e6866ad', frame:'#102c2c44', focus:'#104943',
  },
  dark: {
    ink:'#ebf4ee', sea:'#0e242d', paper:'#142324', pine:'#8bdbca', muted:'#b0c7c5',
    accent:'#ffa37b', land:'#233536', inactive:'#213333', coast:'#36525a',
    grid:'#8eacab21', river:'#91c5d553', boundary:'#778b8e', outer:'#9bafa8',
    line:'#44585a', guide:'#a0bebaba', frame:'#b8d3ce55', focus:'#c1fae7',
  },
}

export const bodyFont = '"Atlas Sans", "Atlas Han", system-ui, sans-serif'
export const displayFont = '"Atlas Display", Georgia, serif'
export const italicFont = '"Atlas Italic", Georgia, serif'
export const hanFace = (locale: string) => locale === 'zh-TW' ? 'Atlas Traditional' : 'Atlas Han'
export const titleFace = (locale: string) => locale === 'zh-TW' ? 'Atlas Title Traditional' : 'Atlas Title'
export const localizedBody = (locale: string) => bodyFont.replace('Atlas Han',hanFace(locale))
