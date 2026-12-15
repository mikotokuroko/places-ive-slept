import type { Atlas, Place } from '../domain/atlas.ts'
import type { StayStore } from '../domain/stays.ts'
import { creditedPNG, repository } from './attribution.ts'
import { Labels } from '../language.ts'
import { arrangeLabels, cameraFor, displayBounds, printName } from '../map/framing.ts'
import { drawCompass, inkBaseline, textAt } from '../map/MapPainter.ts'
import type { MapPainter } from '../map/MapPainter.ts'
import { displayFont, hanFace, italicFont, localizedBody, palettes, scaleFor, stayStyle, titleFace } from '../map/scale.ts'
import type { MapTheme as Theme } from '../map/scale.ts'
import { isNight } from '../map/scale.ts'

export const productName = 'Places I’ve slept'
export const titleFor = (journal:boolean) => journal ? 'Affairs I’ve slept' : productName

/** All figures, names and colors come from the same tree and scale as the editor. */
export function exportSummary(atlas: Atlas, store: StayStore, area = atlas.root,
  words = new Labels(), theme: Theme = 'light') {
  const { stays, cities, places, children } = store.totalsFor(area.id)
  const scope = new Set([area.id,...atlas.descendants(area.id).map(p=>p.id)])
  return {
    title: titleFor(words.journal), stays, cities, places, children, legend: scaleFor(theme),
    regions: atlas.children(area.id).map(place => {
      const count = store.totalsFor(place.id).stays
      return { id: place.id, name: words.name(place), count, fill: stayStyle(count,theme).fill }
    }),
    entries: store.entries().filter(e => scope.has(e.place.id))
      .sort((a,b)=>Number(atlas.countsAsCity(b.place.id))-Number(atlas.countsAsCity(a.place.id)))
      .map(({place,count}) => ({
        id: place.id, name: words.name(place), count,
        text: printName(words.name(place),count),
      })),
  }
}

export async function prepareFonts(sample: string, language: string) {
  if (!document.fonts) return
  await Promise.all([
    document.fonts.load('550 47px "Atlas Display"', productName+sample),
    document.fonts.load('500 47px "Atlas Italic"', 'slept'),
    document.fonts.load('500 17px "Atlas Sans"', '0123456789×–'+sample),
    document.fonts.load('500 20px "'+hanFace(language)+'"', sample),
    document.fonts.load('650 43px "'+titleFace(language)+'"', sample),
  ])
  await document.fonts.ready
}

export function fittedFont(ctx: CanvasRenderingContext2D, text: string, family: string,
  size: number, limit: number, weight = 550) {
  ctx.font = weight+' '+size+'px '+family
  const width = ctx.measureText(text).width
  return weight+' '+(width>limit ? Math.floor(size*limit/width) : size)+'px '+family
}

export function encodePNG(page:HTMLCanvasElement,credits:string) {
  return new Promise<Blob>((resolve,reject) => page.toBlob(blob => {
    page.width = page.height = 1
    if (!blob?.size) reject(new Error('PNG encoding failed'))
    else resolve(creditedPNG(blob,credits))
  },'image/png'))
}

export class ExportCard {
  private painter: MapPainter
  private area: Place

  constructor(painter: MapPainter, area = painter.atlas.root) {
    this.painter = painter
    this.area = area
  }

  /** Keep the original regional print size, but fit wide projections to a landscape sheet. */
  private mapHeight() {
    const bounds = displayBounds(this.painter.atlas,this.area,this.painter.store)
    if (this.painter.atlas.definition.layout !== 'global' || !bounds) return 880
    const [left,top,right,bottom] = bounds
    const ratio = (bottom-top)/(right-left || 1)
    return Math.min(880,Math.max(580,Math.round(120*ratio)*10))
  }

  private drawHeading(ctx: CanvasRenderingContext2D, summary: ReturnType<typeof exportSummary>) {
    const { atlas,theme,words } = this.painter
    const { ink,pine,muted } = palettes[theme]
    const global = atlas.definition.layout === 'global'
    const prefix = summary.title.slice(0,-'slept'.length)
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = '550 47px ' + displayFont
    const baseline = inkBaseline(ctx,prefix,global ? 45 : 65)
    ctx.fillStyle = ink
    ctx.fillText(prefix,45,baseline)
    const end = 45+ctx.measureText(prefix).width
    ctx.font = '500 47px ' + italicFont
    ctx.fillStyle = pine
    ctx.fillText('slept',end,baseline)
    if (global) {
      // Long names should never run over map features or the first statistic.
      const name = words.name(this.area)
      const family = '"Atlas Display", "'+titleFace(words.language)+'", '+localizedBody(words.language)
      textAt(ctx,name,46,90,fittedFont(ctx,name,family,27,670),muted,'left')
    }
    const leaf = atlas.definition.levels.at(-1)!
    const first = atlas.levelForChildren(this.area.id)
    const measures = [
      ...(first === leaf ? [] : [[summary.children,words.summaryUnit(atlas,this.area,summary.children)]]),
      [summary.cities,words.level(leaf,summary.cities===1)],
      [summary.stays,words.t(summary.stays===1?'stay':'stays').toLowerCase()],
    ]
    measures.forEach(([value,caption],i) => {
      const x = 1075 - (measures.length-1-i)*137
      textAt(ctx,String(value),x,46,fittedFont(ctx,String(value),displayFont,40,128),ink)
      textAt(ctx,String(caption),x,84,'500 17px ' + localizedBody(words.language),muted)
    })
  }

  private drawLegend(ctx: CanvasRenderingContext2D, y: number) {
    const { theme,words } = this.painter
    const { ink,muted } = palettes[theme]
    const body = localizedBody(words.language)
    textAt(ctx,words.t('staysShort'),46,y,'600 19px ' + body,ink,'left')
    let x = 116
    for (const step of scaleFor(theme)) {
      ctx.beginPath()
      ctx.roundRect(x,y-10,25,19,4)
      ctx.fillStyle = step.fill
      ctx.fill()
      ctx.strokeStyle = isNight(theme) ? '#ddcdb179' : step.from ? '#00000022' : '#bbb1a4'
      ctx.lineWidth=1
      ctx.stroke()
      textAt(ctx,step.label,x + 34,y,'500 18px ' + body,ink,'left')
      x += 77
    }
    textAt(ctx,repository,1154,y,'500 16px '+body,muted,'right')
  }

  private drawEntries(ctx: CanvasRenderingContext2D, summary: ReturnType<typeof exportSummary>, y: number) {
    const { words,theme } = this.painter
    const all = summary.entries
    if (!all.length) return
    const font = '500 22px ' + localizedBody(words.language)
    ctx.font = font
    const labels: string[] = []
    const separator = '\u2003\u2002' // 1½ em of space between place names.
    for (const {text} of all) {
      const remaining = all.length-labels.length-1
      const line = [...labels,text]
      if (remaining) line.push(words.t('more',remaining))
      if (ctx.measureText(line.join(separator)).width > 1108) break
      labels.push(text)
    }
    if (labels.length !== all.length) labels.push(words.t('more',all.length-labels.length))
    textAt(ctx,labels.join(separator),600,y,font,palettes[theme].ink)
  }

  async render(): Promise<Blob> {
    const { atlas, store, words, theme } = this.painter
    const colors = palettes[theme]
    const sample = [...atlas.index.values()].map(words.name).join('')
    await Promise.all([prepareFonts(sample,words.language),this.painter.ready])
    const summary = exportSummary(atlas,store,this.area,words,theme)
    const page = document.createElement('canvas')
    const view = { width:1112, height:this.mapHeight() }
    const mapBottom = 120+view.height
    const width = 1200, height = mapBottom+(summary.entries.length ? 150 : 80)
    page.width = width*2
    page.height = height*2
    const ctx = page.getContext('2d', { alpha:false })
    if (!ctx) throw new Error('Canvas not supported')
    ctx.scale(2,2)
    ctx.fillStyle = colors.paper
    ctx.fillRect(0,0,width,height)
    this.drawHeading(ctx,summary)
    const frame = cameraFor(atlas,this.area,view,store)
    const titleOnMap = atlas.definition.layout !== 'global'
    const reserved = [{x:1000,y:0,width:112,height:140}]
    if (titleOnMap) reserved.push({x:0,y:0,width:185,height:104})
    const labels = arrangeLabels(atlas,store,this.area,frame,view,undefined,reserved,words.name,true)
    ctx.save()
    ctx.translate(44,120)
    ctx.beginPath()
    ctx.rect(0,0,view.width,view.height)
    ctx.clip()
    this.painter.background(ctx,this.area,frame,view)
    this.painter.labels(ctx,labels,view)
    drawCompass(ctx,view.width-62,77,1.12,theme)
    if (titleOnMap) {
      textAt(ctx,words.name(this.area),43,57,'650 43px "'+titleFace(words.language)+'", "Atlas Han", serif',colors.ink,'left')
    }
    ctx.strokeStyle = colors.frame
    ctx.lineWidth=1.5
    ctx.strokeRect(0,0,view.width,view.height)
    ctx.restore()
    this.drawLegend(ctx,mapBottom+37)
    this.drawEntries(ctx,summary,mapBottom+104)
    const sources=atlas.definition.sources.map(source=>source.label+' · '+source.url)
    return encodePNG(page,[atlas.definition.creditLine,...sources].join('\n'))
  }
}
