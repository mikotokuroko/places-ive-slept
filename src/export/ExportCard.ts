import type { Atlas, Place } from '../domain/atlas.ts'
import type { StayStore } from '../domain/stays.ts'
import { Labels } from '../language.ts'
import { arrangeLabels, cameraFor } from '../map/framing.ts'
import { drawCompass, inkBaseline, textAt } from '../map/MapPainter.ts'
import type { MapPainter } from '../map/MapPainter.ts'
import { displayFont, hanFace, italicFont, localizedBody, palettes, scaleFor, stayStyle, titleFace } from '../map/scale.ts'
import type { Theme } from '../map/scale.ts'

export const productName = 'Places I’ve slept'

/** All figures, names and colors come from the same tree and scale as the editor. */
export function exportSummary(atlas: Atlas, store: StayStore, area = atlas.root,
  words = new Labels(), theme: Theme = 'light') {
  const { stays, cities, places, children } = store.totalsFor(area.id)
  const scope = new Set([area.id,...atlas.descendants(area.id).map(p=>p.id)])
  return {
    title: productName, stays, cities, places, children, legend: scaleFor(theme),
    regions: atlas.children(area.id).map(place => {
      const count = store.totalsFor(place.id).stays
      return { id: place.id, name: words.name(place), count, fill: stayStyle(count,theme).fill }
    }),
    entries: store.entries().filter(e => scope.has(e.place.id))
      .sort((a,b)=>Number(atlas.isLeaf(b.place.id))-Number(atlas.isLeaf(a.place.id)))
      .map(({place,count}) => ({
        id: place.id, name: words.name(place), count,
        text: words.name(place) + ' ×' + count + (atlas.isLeaf(place.id) ? '' : ' ('+words.t('unspecified')+')'),
      })),
  }
}

async function prepareFonts(sample: string, language: string) {
  if (!document.fonts) return
  await Promise.all([
    document.fonts.load('550 47px "Atlas Display"', productName),
    document.fonts.load('500 47px "Atlas Italic"', 'slept'),
    document.fonts.load('500 17px "Atlas Sans"', '0123456789×–'),
    document.fonts.load('500 20px "'+hanFace(language)+'"', sample),
    document.fonts.load('650 43px "'+titleFace(language)+'"', sample),
  ])
  await document.fonts.ready
}

export class ExportCard {
  private painter: MapPainter
  private area: Place

  constructor(painter: MapPainter, area = painter.atlas.root) {
    this.painter = painter
    this.area = area
  }

  private drawHeading(ctx: CanvasRenderingContext2D, summary: ReturnType<typeof exportSummary>) {
    const { atlas,theme,words } = this.painter
    const { ink,pine,muted } = palettes[theme]
    const prefix = 'Places I’ve '
    ctx.textAlign = 'left'
    ctx.textBaseline = 'alphabetic'
    ctx.font = '550 47px ' + displayFont
    const baseline = inkBaseline(ctx,prefix,65)
    ctx.fillStyle = ink
    ctx.fillText(prefix,45,baseline)
    const end = 45+ctx.measureText(prefix).width
    ctx.font = '500 47px ' + italicFont
    ctx.fillStyle = pine
    ctx.fillText('slept',end,baseline)
    const leaf = atlas.definition.levels.at(-1)!
    const first = atlas.levelForChildren(this.area.id)
    const measures = [
      ...(first === leaf ? [] : [[summary.children,words.level(first,summary.children===1)]]),
      [summary.cities,words.level(leaf,summary.cities===1)],
      [summary.stays,words.t(summary.stays===1?'stay':'stays').toLowerCase()],
    ]
    measures.forEach(([value,caption],i) => {
      const x = 1075 - (measures.length-1-i)*137
      textAt(ctx,String(value),x,46,'550 40px ' + displayFont,ink)
      textAt(ctx,String(caption),x,84,'500 17px ' + localizedBody(words.language),muted)
    })
  }

  private drawLegend(ctx: CanvasRenderingContext2D) {
    const { theme,words,atlas } = this.painter
    const { ink,muted } = palettes[theme]
    const body = localizedBody(words.language)
    textAt(ctx,words.t('staysShort'),46,1037,'600 19px ' + body,ink,'left')
    let x = 116
    for (const step of scaleFor(theme)) {
      ctx.beginPath()
      ctx.roundRect(x,1027,25,19,4)
      ctx.fillStyle = step.fill
      ctx.fill()
      ctx.strokeStyle = theme==='dark' ? '#ddcdb179' : step.from ? '#00000022' : '#bbb1a4'
      ctx.lineWidth=1
      ctx.stroke()
      textAt(ctx,step.label,x + 34,1037,'500 18px ' + body,ink,'left')
      x += 77
    }
    const credits = atlas.definition.creditLine.split('\n')
    credits.forEach((line,i) => textAt(ctx,line,1154,1037+(i-(credits.length-1)/2)*19,'400 14px ' + body,muted,'right'))
  }

  private drawEntries(ctx: CanvasRenderingContext2D, summary: ReturnType<typeof exportSummary>) {
    const { words,theme } = this.painter
    const all = summary.entries
    if (!all.length) return
    const font = '500 22px ' + localizedBody(words.language)
    ctx.font = font
    const labels: string[] = []
    for (const {text} of all) {
      const line = [...labels,text].join('   ·   ')
      if (ctx.measureText(line).width > 975) break
      labels.push(text)
    }
    if (labels.length !== all.length) labels.push(words.t('more',all.length-labels.length))
    textAt(ctx,labels.join('   ·   '),600,1104,font,palettes[theme].ink)
  }

  async render(): Promise<Blob> {
    const { atlas, store, words, theme } = this.painter
    const colors = palettes[theme]
    const sample = [...atlas.index.values()].map(words.name).join('')
    await Promise.all([prepareFonts(sample,words.language),this.painter.ready])
    const summary = exportSummary(atlas,store,this.area,words,theme)
    const page = document.createElement('canvas')
    const width = 1200, height = summary.entries.length ? 1150 : 1080
    page.width = width*2
    page.height = height*2
    const ctx = page.getContext('2d', { alpha:false })
    if (!ctx) throw new Error('Canvas not supported')
    ctx.scale(2,2)
    ctx.fillStyle = colors.paper
    ctx.fillRect(0,0,width,height)
    this.drawHeading(ctx,summary)
    const view = { width:1112, height:880 }
    const frame = cameraFor(atlas,this.area,view)
    const labels = arrangeLabels(atlas,store,this.area,frame,view,undefined,
      [{x:0,y:0,width:185,height:104},{x:1000,y:0,width:112,height:140}],words.name,true)
    ctx.save()
    ctx.translate(44,120)
    ctx.beginPath()
    ctx.rect(0,0,view.width,view.height)
    ctx.clip()
    this.painter.background(ctx,this.area,frame,view)
    this.painter.labels(ctx,labels,view)
    drawCompass(ctx,view.width-62,77,1.12,theme)
    textAt(ctx,words.name(this.area),43,57,'650 43px "'+titleFace(words.language)+'", "Atlas Han", serif',colors.ink,'left')
    ctx.strokeStyle = colors.frame
    ctx.lineWidth=1.5
    ctx.strokeRect(0,0,view.width,view.height)
    ctx.restore()
    this.drawLegend(ctx)
    this.drawEntries(ctx,summary)
    return new Promise((resolve,reject) => page.toBlob(blob => {
      page.width = page.height = 1
      if (!blob || !blob.size) reject(new Error('PNG encoding failed'))
      else resolve(blob)
    },'image/png'))
  }
}
