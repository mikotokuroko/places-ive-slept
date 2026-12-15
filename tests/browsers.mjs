import { chromium, webkit } from 'playwright'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { build } from 'vite'
import { checkLocales } from './locales.mjs'
import { checkWorld } from './world-browser.mjs'
import { serve } from './serve.mjs'

const local = !process.argv[2] ? await serve() : undefined
const url = new URL(local?.url ?? process.argv[2])
const live = url.protocol === 'https:'
const includeWorld = !live || url.searchParams.get('atlas')==='world'
if (includeWorld) url.searchParams.set('atlas','cn')
const output = resolve('.work',live?'published':'checks')
await mkdir(output,{recursive:true})
const key = 'places-ive-slept:v2:cn'
const engines = [
  { name:'chromium', engine:chromium, viewport:{width:1440,height:900}, mobile:false },
  { name:'webkit', engine:webkit, viewport:{width:390,height:844}, mobile:true },
]

function locations(page,mobile) {
  const map=id=>page.locator('[data-map-id="'+id+'"]')
  const list=id=>page.locator('[data-list-id="'+id+'"]')
  const click=async locator=>mobile?locator.tap():locator.click()
  const idle=async()=>page.locator('canvas[data-moving="false"]').waitFor()
  const open=async locator=>{ await click(locator); await idle() }
  const stats=async(expected)=>{
    const actual=await page.locator('[data-stat]').allTextContents()
    assert.deepEqual(actual.map(x=>parseInt(x,10)),expected)
  }
  const snapshot=async()=>page.evaluate(k=>JSON.parse(localStorage.getItem(k))?.counts??{},key)
  return {map,list,click,idle,open,stats,snapshot}
}

async function ready(page) {
  await page.goto(url.href,{waitUntil:'networkidle',timeout:60000})
  assert.equal(await page.title(),'Places I’ve slept')
  await page.locator('.overview').waitFor()
  await page.evaluate(()=>document.fonts.ready)
  assert.equal(await page.locator('.map-target').count(),31)
  assert.equal(await page.locator('[data-list-id]').count(),31)
  assert.equal(await page.locator('[data-map-id="cn:81"],[data-map-id="cn:82"],[data-map-id="cn:71"]').count(),0)
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false)
  assert.ok(await page.evaluate(()=>document.fonts.check('500 17px "Atlas Han"','广州广东') && document.fonts.check('550 38px "Atlas Display"','Places')))
}

async function workflow(browser,{name,viewport,mobile}) {
  const context=await browser.newContext({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:1,
    reducedMotion:'no-preference',acceptDownloads:true})
  if (!mobile) await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:url.origin})
  const page=await context.newPage()
  const errors=[],external=[]
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if (r.status()>=400) errors.push(r.status()+' '+r.url())})
  page.on('request',r=>{
    if (r.url().startsWith('http') && (!r.url().startsWith(new URL('.',url).href) || r.method()!=='GET' || (r.url()!==url.href && new URL(r.url()).search && !/\/data\/(?:cities|china)\.json\?v=2$/.test(r.url())))) external.push(r.url())
  })
  const {map,list,idle,click,open,stats,snapshot}=locations(page,mobile)
  const add=page.locator('#add-stay')
  const minus=page.locator('.stay-controls button').first()
  const back=page.locator('.back')
  const picture=async tag=>{
    if(!mobile) await page.mouse.move(8,6)
    await page.screenshot({path:output+'/'+name+'-'+tag+'.png'})
  }
  const reload=async()=>{await page.reload({waitUntil:'networkidle'});await idle()}
  await ready(page)
  await stats([0,0,0])
  assert.deepEqual(await snapshot(),{})
  await picture('start')
  assert.equal(await page.locator('.storage').count(),0)
  await click(page.locator('.map-info'))
  assert.match(await page.locator('.info-dialog').innerText(),/Saved in this browser only. No sync./)
  await click(page.locator('.info-dialog header button'))
  await page.evaluate(()=>{window.fixtureCanvas=document.querySelector('canvas')})
  await open(map('cn:44'))
  assert.deepEqual(await snapshot(),{})
  assert.equal(await page.locator('h2').innerText(),'广东')
  const city = map('cn:44:4401')
  await click(city)
  assert.deepEqual(await snapshot(),{'cn:44:4401':1})
  assert.equal(await city.getAttribute('aria-pressed'),'true')
  await click(city)
  assert.deepEqual(await snapshot(),{})
  assert.equal(await city.getAttribute('aria-pressed'),'false')
  assert.equal(await city.getAttribute('aria-current'),null)
  await click(city)
  for(let i=2;i<=3;i++) {
    await click(add)
    assert.deepEqual(await snapshot(),{'cn:44:4401':i})
  }
  assert.equal(await map('cn:44:4401').textContent(),'广州')
  assert.match(await map('cn:44:4401').getAttribute('aria-label'),/广州, 3 stays/)
  assert.doesNotMatch(await page.locator('.map-viewport').textContent(),/×\d/)
  assert.match(await list('cn:44:4401').textContent(),/广州 ×3/)
  assert.equal(await page.locator('.counter').innerText(),'3')
  assert.doesNotMatch(await page.locator('.edit-box').innerText(),/unspecified|×/)
  await picture('city')
  await click(city)
  assert.deepEqual(await snapshot(),{})
  assert.equal(await page.locator('#undo-stay').innerText(),'Undo removal of 广州')
  await click(page.locator('#undo-stay'))
  assert.deepEqual(await snapshot(),{'cn:44:4401':3})
  await open(back)
  await stats([1,1,3])
  assert.equal(await page.evaluate(()=>window.fixtureCanvas===document.querySelector('canvas')),true)
  assert.equal(page.url(),url.href)
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-map-id')==='cn:44')
  await reload()
  await stats([1,1,3])
  assert.equal(await list('cn:44').locator('.row-count').innerText(),'×3')
  assert.match(await map('cn:44').getAttribute('aria-label'),/广东, 3 stays/)
  assert.equal(await map('cn:44').textContent(),'广东')
  assert.doesNotMatch(await page.locator('.map-viewport').textContent(),/×\d/)
  assert.equal(await list('cn:13').locator('.row-count').count(),0)
  await open(list('cn:44'))
  await click(list('cn:44:4401'))
  assert.deepEqual(await snapshot(),{'cn:44:4401':3})
  await click(minus)
  assert.equal((await snapshot())['cn:44:4401'],2)
  await click(add)
  await click(map('cn:44:4403'))
  await open(back)
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-list-id')==='cn:44')
  await open(list('cn:35'))
  await click(add)
  await open(back)
  await reload()
  await stats([2,2,5])
  assert.deepEqual(await snapshot(),{'cn:44:4401':3,'cn:44:4403':1,'cn:35':1})
  assert.equal(await list('cn:35').locator('.row-count').innerText(),'×1')
  assert.equal(await list('cn:44').locator('.row-count').innerText(),'×4')
  assert.match(await map('cn:35').getAttribute('aria-label'),/福建, 1 stay/)
  assert.match(await map('cn:44').getAttribute('aria-label'),/广东, 4 stays/)
  await picture('marked')

  await click(page.locator('.export-button'))
  await page.locator('.export-image').waitFor()
  const png=await page.locator('.export-image').evaluate(img=>{
    const canvas=document.createElement('canvas')
    canvas.width=img.naturalWidth;canvas.height=img.naturalHeight
    const ctx=canvas.getContext('2d')
    ctx.drawImage(img,0,0)
    const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
    const tally=[0,0]
    for(let i=0;i<pixels.length;i+=4) {
      if(pixels[i]===130&&pixels[i+1]===92&&pixels[i+2]===66)tally[0]++
      if(pixels[i]===233&&pixels[i+1]===205&&pixels[i+2]===169)tally[1]++
    }
    return { width:img.naturalWidth,height:img.naturalHeight,tally }
  })
  assert.equal(png.width,2400)
  assert.equal(png.height,2300)
  assert.ok(png.tally.every(n=>n>6000))
  await picture('preview')
  const [download]=await Promise.all([page.waitForEvent('download'),click(page.locator('.export-download'))])
  assert.equal(download.suggestedFilename(),'places-ive-slept-cn.png')
  const filename=output+'/'+name+'-card.png'
  await download.saveAs(filename)
  const bytes=await readFile(filename)
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),2400)
  assert.equal(bytes.readUInt32BE(20),2300)
  const copy=page.locator('.export-copy')
  await click(copy)
  await page.waitForFunction(()=>!document.querySelector('.export-copy')?.disabled &&
    !document.querySelector('.export-status')?.textContent.startsWith('PNG ·'))
  const copyResult=await page.locator('.export-status').innerText()
  if (!mobile) {
    assert.match(copyResult,/copied to clipboard/)
    const size=await page.evaluate(async()=>{
      const [item]=await navigator.clipboard.read()
      const blob=await item.getType('image/png')
      const image=await createImageBitmap(blob)
      const dimensions=[image.width,image.height]
      image.close()
      return dimensions
    })
    assert.deepEqual(size,[2400,2300])
  } else assert.match(copyResult,/copied to clipboard|Download the PNG/)
  console.log(name,'real clipboard:',copyResult,'PNG:',png)
  // Denial and absent API are separate failure modes and must both leave saving available.
  for(const mode of ['denied','absent']) {
    await page.evaluate(mode=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:mode==='denied'
        ? {write:async()=>{throw new DOMException('Denied','NotAllowedError')}} : undefined})
    },mode)
    await click(copy)
    await page.getByText(/Download the PNG or press and hold/).waitFor()
    assert.ok(await page.locator('.export-download').isVisible())
  }
  await page.keyboard.press('Escape')
  await page.locator('.export-dialog').waitFor({state:'hidden'})
  await open(list('cn:35'))
  await click(minus)
  await open(back)
  await reload()
  await stats([1,2,4])
  assert.equal(await list('cn:35').locator('.row-count').count(),0)
  assert.match(await map('cn:35').getAttribute('aria-label'),/0 stays/)
  assert.match(await map('cn:44').getAttribute('aria-label'),/4 stays/)
  assert.deepEqual(await snapshot(),{'cn:44:4401':3,'cn:44:4403':1})
  await click(page.locator('.visited-switch'))
  assert.equal(await page.locator('[data-list-id]').count(),1)
  await click(page.locator('.visited-switch'))
  await page.locator('input').fill('广州市')
  assert.equal(await page.locator('[data-list-id]').count(),1)
  await page.keyboard.press('Enter')
  await idle()
  assert.equal(await page.locator('.counter').innerText(),'3')
  await page.keyboard.press('Escape')
  await idle()
  assert.equal(await page.locator('input').inputValue(),'广州市')
  await page.locator('input').fill('')
  await open(map('cn:44'))
  await click(map('cn:44:4403'))
  await reload()
  await stats([1,1,3])
  assert.deepEqual(await snapshot(),{'cn:44:4401':3})
  const canvas=page.locator('canvas')
  const {width,height}=await canvas.boundingBox()
  const tapAt=async(x,y)=>{
    const position={x:width*x,y:height*y}
    if(mobile) await canvas.tap({position})
    else await canvas.click({position})
    await idle()
  }
  for(const [region,x,y] of [['cn:61',.08,.50],['cn:44',.82,.75]]) {
    await open(list(region))
    if (mobile) assert.equal(await page.locator('.legend').isVisible(),false)
    else await click(page.locator('.legend'))
    assert.ok(await back.isVisible())
    await tapAt(x,y)
    await page.locator('.overview').waitFor()
    await page.waitForFunction(id=>document.activeElement?.getAttribute('data-list-id')===id,region)
    await stats([1,1,3])
    assert.deepEqual(await snapshot(),{'cn:44:4401':3})
  }
  await tapAt(.02,.03)
  await stats([1,1,3])
  assert.deepEqual(errors,[])
  assert.deepEqual(external,[])
  console.log(name,'PASS · blank, zoom, outside tap to return, three stays, reload, decrement, fill, restore focus, list, export, fallback, search')
  await context.close()
}

async function protectiveCases(browser) {
  for(const mode of ['blocked','corrupt','quota','legacy']) {
    const page = await browser.newPage({reducedMotion:'reduce'})
    await page.addInitScript(({key,mode})=>{
      if(mode==='blocked') Object.defineProperty(window,'localStorage',{ get(){throw new DOMException('blocked','SecurityError')} })
      if(mode==='corrupt') localStorage.setItem(key,'{')
      if(mode==='quota') Storage.prototype.setItem=function(){throw new DOMException('full','QuotaExceededError')}
      if(mode==='legacy') localStorage.setItem('places-ive-been:v1', JSON.stringify({visited:{'CN-GD':true}}))
    },{mode,key})
    const {map,stats,click,open}=locations(page,false)
    await ready(page)
    await stats(mode==='legacy'?[1,0,1]:[0,0,0])
    if(mode==='blocked'||mode==='corrupt')assert.ok(await page.locator('.storage.notice').isVisible())
    await open(map('cn:44'))
    await click(map('cn:44:4401'))
    await open(page.locator('.back'))
    await stats([1,1,1])
    if(mode==='blocked'||mode==='quota')assert.ok(await page.locator('.storage.notice').isVisible())
    await click(page.locator('.export-button'))
    await page.locator('.export-image').waitFor()
    await page.close()
  }
  console.log('PASS · blocked, corrupt, unavailable, legacy assignment')
}

async function keysAndLayout(browser) {
  const page = await browser.newPage({reducedMotion:'reduce'})
  await ready(page)
  const {map,stats,list,idle}=locations(page,false)
  await map('cn:11').focus()
  await page.keyboard.press('ArrowRight')
  assert.notEqual(await page.evaluate(()=>document.activeElement.getAttribute('data-map-id')),'cn:11')
  assert.ok(await page.locator('.map-tip').isVisible())
  await map('cn:44').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('canvas').getAttribute('data-moving'),'false')
  await map('cn:44:4401').focus()
  await page.keyboard.press('Space')
  assert.equal(await page.evaluate(()=>document.activeElement.id),'add-stay')
  assert.equal(await map('cn:44:4401').getAttribute('aria-pressed'),'true')
  await page.keyboard.press('Escape')
  await idle()
  await stats([1,1,1])
  await page.waitForFunction(()=>document.activeElement?.getAttribute('data-map-id')==='cn:44')
  for (const name of ['澳門','香港','台湾']) {
    await page.locator('input').fill(name)
    assert.equal(await page.locator('[data-list-id]').count(),0)
  }
  await page.locator('input').fill('遼寧')
  await list('cn:21').focus()
  await page.keyboard.press('Enter')
  assert.equal(await page.locator('h2').innerText(),'辽宁')
  await page.keyboard.press('Escape')
  assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('data-list-id')),'cn:21')
  await page.locator('input').fill('')
  for(const [width,height] of [[320,568],[375,667],[390,844],[430,932],[768,1024],[844,390],[1024,768],[1280,720],[1536,960]]) {
    await page.setViewportSize({width,height})
    await page.waitForTimeout(100)
    for(const detail of [false,true]){
      if (detail) await list('cn:44').click()
      await idle()
      const bounds=await page.evaluate(()=>({
        width:document.documentElement.scrollWidth,
        list:document.querySelector('.place-list').clientHeight,
        overflow:Array.from(document.querySelectorAll('.masthead,.edit-box,.heading-row,.stay-row,.place-tools,.map-foot')).filter(e=>e.scrollWidth>e.clientWidth+2).map(e=>e.className)
      }))
      assert.equal(bounds.width,width)
      assert.ok(bounds.list>=44,width+'x'+height+' list measured '+bounds.list)
      assert.deepEqual(bounds.overflow,[],width+'x'+height+' overflow '+bounds.overflow)
      await page.screenshot({path:output+'/size-'+width+'-'+Number(detail)+'.png',fullPage:true})
      if (detail) await page.locator('.back').click()
    }
  }
  console.log('PASS · keyboard, focus, reduced motion and nine layouts')
  if (!live) {
    const bundle = await build({configFile:false,logLevel:'silent',build:{write:false,
      lib:{ entry:resolve('tests/render-fixture.mjs'),name:'Fixture',formats:['iife'] }}})
    const chunk=(Array.isArray(bundle)?bundle[0]:bundle).output.find(x=>x.type==='chunk')
    await page.addScriptTag({content:chunk.code})
    const result=await page.evaluate(()=>window.runAtlasFixture())
    assert.deepEqual(result,{label:'D',color:[73,46,33,255],width:2400,height:2300,count:8,original:1,area:'sample:root',independent:2})
    console.log('PASS · deeper dataset through actual canvas, controller and PNG')
  }
  await page.close()
}

try {
  for(const config of engines) {
    const app=resolve('.work/browsers/webkit-2370/pw_run.sh')
    const options=config.mobile && existsSync(app)?{executablePath:app}:{}
    const browser=await config.engine.launch({headless:true,...options})
    try {
      if (includeWorld) await checkWorld(browser,config,new URL('.',url),output)
      await workflow(browser,config)
      await checkLocales(browser,config,url,output)
      if(!config.mobile) {
        await protectiveCases(browser)
        await keysAndLayout(browser)
      }
    } finally {await browser.close()}
  }
} finally {local?.close()}
