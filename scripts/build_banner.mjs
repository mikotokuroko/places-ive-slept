// Static link art uses only the public, unmarked atlas. No application, saved
// stays, credentials, or browser profile participates in this build step.
import { chromium } from 'playwright'
import { readFile, writeFile } from 'node:fs/promises'

const data = JSON.parse(await readFile('public/data/world.json','utf8'))
const asset = async (path,mime) => 'data:'+mime+';base64,'+(await readFile('public/'+path)).toString('base64')
const input = {
  fonts: await Promise.all(['newsreader','newsreader-italic','dmsans'].map(n=>asset('fonts/'+n+'.woff2','font/woff2'))),
  mark: await asset('assets/mark.svg','image/svg+xml'),
  relief: await asset('data/world-relief.webp','image/webp'),
  terrain: data.nodes[0].bounds, grid:data.grid,
  bounds:data.nodes[0].viewBounds,
  shapes:data.nodes.filter(n=>n.parentId==='world:root').map(n=>n.geometry),
}
const browser = await chromium.launch()
try {
  const page = await browser.newPage()
  const image = await page.evaluate(async input=>{
    const fonts = ['Display','Italic','Title']
    await Promise.all(input.fonts.map(async (url,i)=>{
      const font = new FontFace(fonts[i],'url('+url+')')
      document.fonts.add(await font.load())
    }))
    const src = async url=>{
      const image = new Image()
      image.src=url
      await image.decode()
      return image
    }
    const mark = await src(input.mark)
    const relief = await src(input.relief)
    const canvas = document.createElement('canvas')
    canvas.width=1200
    canvas.height=630
    const ctx=canvas.getContext('2d',{alpha:false})

    const sky = ctx.createLinearGradient(0,0,0,630)
    sky.addColorStop(0,'#fbf9f4')
    sky.addColorStop(1,'#ede5d8')
    ctx.fillStyle=sky
    ctx.fillRect(0,0,1200,630)

    // Render unmarked geography in the editor’s rectangular Mercator projection.
    const [x0,y0,x1,y1]=input.bounds
    const k = Math.min(620/(x1-x0),445/(y1-y0))
    ctx.save()
    ctx.translate(854-k*(x0+x1)/2,322-k*(y0+y1)/2)
    ctx.scale(k,k)
    ctx.beginPath()
    ctx.rect(x0,y0,x1-x0,y1-y0)
    ctx.clip()
    ctx.lineJoin='round'
    ctx.lineWidth=1/k
    ctx.strokeStyle='#91856b30'
    ctx.stroke(new Path2D(input.grid))
    ctx.restore()
    const mist = ctx.createLinearGradient(320,0,720,0)
    mist.addColorStop(0,'#fbf9f4')
    mist.addColorStop(1,'#fbf9f400')
    ctx.fillStyle=mist
    ctx.fillRect(0,0,1200,630)
    ctx.beginPath()
    ctx.arc(869,212,123,0,Math.PI*2)
    ctx.fillStyle='#d9a360'
    ctx.fill()

    let seed=184
    const noise = () => (seed = seed*16807 % 2147483647)/2147483647
    function mountain(profile, color, rough) {
      const points=[]
      function segment(a,b,v) {
        if (b[0]-a[0]<1.6) {points.push(a);return}
        const c=[(a[0]+b[0])/2,(a[1]+b[1])/2+(noise()-.5)*v]
        segment(a,c,v*.62)
        segment(c,b,v*.62)
      }
      for(let i=1;i<profile.length;i++) segment(profile[i-1],profile[i],rough)
      ctx.beginPath()
      ctx.moveTo(-2,632)
      for(const p of points) ctx.lineTo(...p)
      ctx.lineTo(1202,632)
      ctx.fillStyle=color
      ctx.fill()
    }
    mountain([[-2,467],[114,502],[219,492],[350,527],[551,436],[706,509],[819,495],[976,562],[1202,439]],'#e1d8cc',32)
    mountain([[-2,478],[192,544],[305,523],[390,559],[558,514],[739,540],[954,580],[1100,510],[1202,481]],'#c8c1ac',25)
    mountain([[-2,510],[97,549],[180,539],[317,594],[528,547],[730,601],[914,573],[965,592],[1202,515]],'#a29d83',26)
    mountain([[-2,557],[155,587],[241,582],[380,620],[568,582],[897,655],[1015,611],[1202,546]],'#797454',20)
    mountain([[-2,594],[122,605],[336,666],[615,607],[895,667],[1041,616],[1202,579]],'#575342',16)

    ctx.save()
    ctx.translate(854-k*(x0+x1)/2,322-k*(y0+y1)/2)
    ctx.scale(k,k)
    ctx.beginPath()
    ctx.rect(x0,y0,x1-x0,y1-y0)
    ctx.clip()
    ctx.lineJoin='round'
    const outline=new Path2D(input.shapes.join(''))
    ctx.fillStyle='#79785d'
    ctx.fill(outline,'evenodd')
    ctx.clip(outline,'evenodd')
    ctx.globalCompositeOperation='multiply'
    ctx.globalAlpha=.65
    const [x,y,right,bottom]=input.terrain
    ctx.drawImage(relief,x,y,right-x,bottom-y)
    ctx.globalCompositeOperation='source-over'
    ctx.globalAlpha=1
    for (const shape of input.shapes) {
      ctx.lineWidth=.52/k
      ctx.strokeStyle='#f9f2d9ae'
      ctx.stroke(new Path2D(shape))
    }
    ctx.restore()

    ctx.drawImage(mark,76,97,44,53)
    ctx.fillStyle='#575342'
    ctx.font='500 32px Title'
    ctx.fillText('World',139,135)
    ctx.fillStyle='#211e16'
    ctx.font='99px Display'
    ctx.letterSpacing='-3px'
    ctx.fillText('Places I’ve',75,300)
    ctx.fillStyle='#825c42'
    ctx.font='145px Italic'
    ctx.fillText('slept',76,424)

    ctx.strokeStyle='#575342'
    ctx.lineWidth=2.4
    ctx.lineCap='round'
    ctx.stroke(new Path2D('M548 126q13 1 20 10 5-12 21-14 M593 161q9 0 15 7 4-8 15-10 M636 98q8 0 12 6 4-8 13-8'))
    return canvas.toDataURL('image/png').split(',')[1]
  },input)
  await writeFile('public/assets/atlas-preview.png',Buffer.from(image,'base64'))
} finally { await browser.close() }
