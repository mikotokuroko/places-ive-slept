import type { StatisticsSummary } from '../domain/statistics.ts'
import { ratingMax } from '../domain/journal.ts'
import { drawCompass, textAt } from '../map/MapPainter.ts'
import { displayFont, localizedBody, palettes, titleFace } from '../map/scale.ts'
import type { MapTheme } from '../map/scale.ts'
import { encodePNG, fittedFont, prepareFonts, productName } from './ExportCard.ts'

type BarRow = {label:string; text:string; ratio:number}

/** Typeset the entire summary independently of the dialog's scroll position and viewport. */
export async function renderStatistics(summary:StatisticsSummary,theme:MapTheme):Promise<Blob> {
  const {language,title,area,ratings,lists,totals,empty}=summary
  const {paper,ink,pine,muted,frame}=palettes[theme]
  const body=localizedBody(language)
  const heading='"Atlas Display", "'+titleFace(language)+'", '+body
  const subtitle=ratings ? area : productName+' · '+area
  await prepareFonts(title+subtitle+(ratings?.highest?.names ?? ''),language)
  const page=document.createElement('canvas')
  const ctx=page.getContext('2d',{alpha:false})
  if (!ctx) throw new Error('Canvas not supported')
  const width=600, left=38, right=width-left
  const font='500 19px '+body
  const bold='650 22px '+body

  const wrap=(text:string,limit:number)=>{
    ctx.font=font
    const lines:string[]=[]
    let line=''
    for (const word of text.split(' ')) {
      const next=line ? line+' '+word : word
      if (ctx.measureText(next).width<=limit) {line=next;continue}
      if (line) lines.push(line)
      line=''
      for (const ch of word) {
        if (ctx.measureText(line+ch).width>limit) {lines.push(line);line=''}
        line+=ch
      }
    }
    if (line) lines.push(line)
    return lines
  }

  // Measure first so every wrapped label and tied place fits the final bitmap.
  function rows(items:BarRow[]) {
    return items.map(row=>{
      const lines=wrap(row.label,228)
      return {...row,lines,height:lines.length*24+16}
    })
  }
  const sections=lists.map(list=>({title:list.title,rows:rows(list.rows)}))
  const categories=rows(ratings?.categories ?? [])
  const winners=wrap(ratings?.highest?.names ?? '',390)
  const hint=wrap(empty ?? '',right-left)
  const heightOf=(lines:{height:number}[])=>lines.reduce((sum,item)=>sum+item.height,0)
  const height=250 + (ratings ? 164+heightOf(categories) : 0)
    + (winners.length ? 62+winners.length*24 : 0)
    + sections.reduce((h,s)=>h+72+heightOf(s.rows),0)
    + (hint.length ? 34+hint.length*24 : 0) + 24

  page.width=width*2
  page.height=height*2
  ctx.scale(2,2)
  ctx.fillStyle=paper
  ctx.fillRect(0,0,width,height)
  const rule=(y:number)=>{
    ctx.fillStyle=frame
    ctx.fillRect(left,y,right-left,1)
  }
  const barRows=(items:ReturnType<typeof rows>,top:number)=>{
    for (const row of items) {
      const mid=top+row.height/2
      row.lines.forEach((line,i)=>textAt(ctx,line,left,top+20+i*24,font,ink,'left'))
      const x=left+246, track=right-x-86
      for (const [fraction,color] of [[1,frame],[row.ratio,pine]] as const) {
        if (!fraction) continue
        ctx.fillStyle=color
        ctx.beginPath()
        ctx.roundRect(x,mid-4,track*fraction,8,4)
        ctx.fill()
      }
      textAt(ctx,row.text,right,mid,fittedFont(ctx,row.text,body,20,78,650),ink,'right')
      top+=row.height
    }
    return top
  }
  textAt(ctx,title,left,58,fittedFont(ctx,title,heading,48,418),ink,'left')
  textAt(ctx,subtitle,left,104,fittedFont(ctx,subtitle,body,19,426,500),muted,'left')
  drawCompass(ctx,right-34,77,1.12,theme)
  rule(134)
  const column=(right-left)/totals.length
  totals.forEach(({label,value},i)=>{
    const x=left+column*(i+.5)
    if (i) {ctx.fillStyle=frame;ctx.fillRect(left+i*column,160,1,65)}
    textAt(ctx,String(value),x,181,fittedFont(ctx,String(value),displayFont,44,column-20),ink)
    textAt(ctx,label,x,220,fittedFont(ctx,label,body,18,column-10,500),muted)
  })

  let y=250
  if (ratings) {
    rule(y)
    ratings.breakdown.forEach(({label,value},i)=>{
      const text=label+'  '+value
      textAt(ctx,text,left+column*(i+.5),y+30,fittedFont(ctx,text,body,18,column-8,600),pine)
    })
    y+=60
    rule(y)
    textAt(ctx,ratings.title,left,y+31,bold,ink,'left')
    textAt(ctx,ratings.count,left,y+60,font,muted,'left')
    textAt(ctx,ratings.score+' / '+ratingMax,right,y+43,'650 28px '+body,pine,'right')
    y=barRows(categories,y+84)+20
    const best=ratings.highest
    if (best) {
      rule(y)
      textAt(ctx,best.title,left,y+31,bold,ink,'left')
      winners.forEach((line,i)=>textAt(ctx,line,left,y+62+i*24,font,pine,'left'))
      textAt(ctx,best.score+' / '+ratingMax,right,y+43,'650 28px '+body,pine,'right')
      y+=62+winners.length*24
    }
  }
  for (const section of sections) {
    rule(y)
    textAt(ctx,section.title,left,y+32,bold,ink,'left')
    y=barRows(section.rows,y+54)+18
  }
  if (hint.length) {
    rule(y)
    hint.forEach((line,i)=>textAt(ctx,line,width/2,y+35+i*24,font,muted))
  }
  return encodePNG(page,summary.credits)
}
