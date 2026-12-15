import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

/** Exercise the built Pages project, including pointer hits on the actual canvas. */
export async function checkWorld(browser, {name,viewport,mobile}, url, output) {
  const context = await browser.newContext({
    viewport, isMobile:mobile, hasTouch:mobile, reducedMotion:'no-preference', acceptDownloads:true,
  })
  if (!mobile) await context.grantPermissions(['clipboard-read','clipboard-write'],{origin:url.origin})
  try {
    const page = await context.newPage()
    page.setDefaultTimeout(12000)
    const errors = []
    page.on('pageerror',error=>errors.push(error.message))
    page.on('response',response=>{ if (response.status()>=400) errors.push(response.url()) })
    page.on('request',request=>{
      const target = new URL(request.url())
      if (target.protocol.startsWith('http') && (!target.href.startsWith(url.href) ||
        request.method()!=='GET' || target.search)) errors.push(request.url())
    })
    const locate = selector=>page.locator(selector)
    const map = id=>locate('[data-map-id="world:'+id+'"]')
    const list = id=>locate('[data-list-id="world:'+id+'"]')
    const tap = target=>mobile ? target.tap() : target.click()
    const point = (x,y)=>mobile ? page.touchscreen.tap(x,y) : page.mouse.click(x,y)
    const counts = ()=>page.evaluate(()=>JSON.parse(localStorage.getItem('places-ive-slept:v2:world'))?.counts ?? {})
    const zoom = async()=>Number(await locate('.map-viewport').getAttribute('data-zoom'))
    const useZoom = async index=>{
      const button=locate('.map-zoom button').nth(index)
      if (!await button.isVisible()) await tap(locate('.zoom-toggle'))
      await tap(button)
    }
    const ready = async()=>{
      await locate('canvas[data-moving="false"]').waitFor()
      await page.evaluate(()=>document.fonts.ready)
    }
    const open = async target=>{ await tap(target); await ready() }
    const back = ()=>open(locate('.back'))
    const search = async text=>{
      await locate('.search input').fill(text)
      await page.keyboard.press('Enter')
      await ready()
    }
    const load = async()=>{ await page.goto(url.href,{waitUntil:'networkidle'}); await ready() }
    const add = locate('#add-stay')
    const shot = async tag=>{
      await page.mouse.move(1,1)
      await page.screenshot({path:output+'/'+name+'-world-'+tag+'.png'})
    }
    const card = async (tag,description,copy=false)=>{
      await tap(locate('.export-button'))
      const image = locate('.export-image')
      await image.waitFor()
      await image.evaluate(img=>img.decode())
      assert.match(await image.getAttribute('alt'),description)
      const [download] = await Promise.all([page.waitForEvent('download'),tap(locate('.export-download'))])
      const file = output+'/'+name+'-world-'+tag+'-card.png'
      await download.saveAs(file)
      const bytes = await readFile(file)
      assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
      assert.equal(bytes.readUInt32BE(16),2400)
      assert.ok(bytes.includes('https://github.com/mikotokuroko/places-ive-slept'))
      assert.ok(bytes.includes('iTXtCopyright'))
      assert.equal(bytes.readUInt32BE(20),await image.evaluate(img=>img.naturalHeight))
      if (copy) {
        await tap(locate('.export-copy'))
        await page.waitForFunction(()=>!document.querySelector('.export-status').textContent.startsWith('PNG'))
        if (!mobile) {
          assert.match(await locate('.export-status').innerText(),/copied to clipboard/)
          const size = await page.evaluate(async()=>{
            const [first] = await navigator.clipboard.read()
            const image = await createImageBitmap(await first.getType('image/png'))
            const result = [image.width,image.height]
            image.close()
            return result
          })
          assert.deepEqual(size,[2400,bytes.readUInt32BE(20)])
        }
        for (const blocked of [false,true]) {
          await page.evaluate(deny=>{
            Object.defineProperty(navigator,'clipboard',{configurable:true,value:deny
              ? {write:async()=>{throw new DOMException('Denied','NotAllowedError')}} : undefined})
          },blocked)
          await tap(locate('.export-copy'))
          await page.getByText(/Download the PNG or press and hold/).waitFor()
          assert.ok(await locate('.export-download').isVisible())
        }
      }
      await tap(locate('.export-close'))
    }
    await load()
    assert.equal(await page.title(),'Places I’ve slept')
    assert.deepEqual(await counts(),{})
    assert.equal(await locate('[data-list-id]').count(),249)
    assert.ok(await zoom()>2)
    const github = locate('.masthead .github-link')
    assert.deepEqual(await github.evaluate(a=>[a.href,a.target,a.rel]),[
      'https://github.com/mikotokuroko/places-ive-slept','_blank','noopener noreferrer'])
    assert.ok(await github.isVisible())
    assert.equal(await locate('.picker:has(#language) > span').count(),0)
    assert.equal(await locate('.coffee-link').count(),0)
    const help = locate(mobile ? '.map-info' : '.header-info')
    await tap(help)
    const coffee = locate('.info-dialog .coffee-link')
    assert.deepEqual(await coffee.evaluate(a=>[a.href,a.target,a.rel]),[
      'https://buymeacoffee.com/yesprincesa','_blank','noopener noreferrer'])
    assert.ok(await coffee.isVisible())
    assert.equal(await locate('.info-dialog .how-steps li').count(),3)
    assert.equal(await locate('.source-notes').isVisible(),false)
    await tap(locate('.info-dialog summary'))
    assert.ok(await locate('.source-notes').isVisible())
    await tap(locate('.info-dialog summary'))
    await tap(locate('.info-dialog header button'))
    assert.equal(await locate('.coffee-link').count(),0)
    if (mobile) {
      await tap(locate('.zoom-toggle'))
      await locate('.map-zoom button').first().focus()
      await page.keyboard.press('Escape')
      assert.ok(await locate('.zoom-toggle').evaluate(el=>el===document.activeElement))
    }
    await shot('start')
    await page.evaluate(()=>{window.originalMap=document.querySelector('canvas')})
    await open(map('CN'))
    assert.ok((await locate('.back').boundingBox()).width<=45)
    assert.ok((await locate('.map-info').boundingBox()).width<=45)
    assert.equal(await locate('.back').getAttribute('title'),'Back to World')
    assert.equal(await locate('[data-list-id]').count(),31)
    await open(map('CN:44'))
    assert.deepEqual(await counts(),{})
    await tap(map('CN:44:4401'))
    await tap(add)
    await tap(add)
    assert.deepEqual(await counts(),{'world:CN:44:4401':3})
    assert.equal(await locate('.counter').innerText(),'3')
    for (const button of [locate('.stay-controls button').first(), add, locate('.row-add').first()]) {
      const plain = await button.evaluate(el=>{
        const css=getComputedStyle(el)
        return css.borderWidth==='0px' && css.backgroundColor==='rgba(0, 0, 0, 0)' &&
          el.offsetWidth>=44 && el.offsetHeight>=44 && el.querySelector('svg')!==null
      })
      assert.ok(plain,'Counter buttons have large, unframed icons')
    }
    assert.match(await list('CN:44:4401').innerText(),/广州\s*×3/)
    assert.equal(await map('CN:44:4401').textContent(),'广州')
    await card('gd',/广东.*1 city.*3 stays/,true)
    await back()
    assert.equal(await map('CN:44').getAttribute('aria-label'),'广东, 3 stays')
    await card('cn',/China.*1 region.*1 city.*3 stays/)
    await back()
    assert.equal(page.url(),url.href)
    assert.ok(await page.evaluate(()=>window.originalMap===document.querySelector('canvas')))
    await page.emulateMedia({reducedMotion:'reduce'})
    await load()
    await search('廣州')
    assert.equal(await locate('.counter').innerText(),'3')
    await tap(locate('.stay-controls button').first())
    await load()
    assert.deepEqual(await counts(),{'world:CN:44:4401':2})
    await search('Guangzhou')
    await back()
    assert.equal(await list('CN:44').evaluate(b=>b===document.activeElement),true)
    await back()
    assert.equal(await locate('input').inputValue(),'Guangzhou')
    assert.equal(await list('CN:44:4401').evaluate(b=>b===document.activeElement),true)
    for (const code of ['HK','MO']) {
      await search(code)
      assert.equal(await locate('[data-list-id]').count(),0)
      await tap(map(code))
      await tap(add)
      assert.equal((await counts())['world:'+code],2)
      await tap(map(code))
      assert.equal((await counts())['world:'+code],undefined)
      await tap(locate('#undo-stay'))
      assert.equal((await counts())['world:'+code],2)
      await back()
    }
    await search('TW')
    assert.equal(await locate('[data-list-id]').count(),12)
    await back()
    await search('US')
    assert.equal(await locate('[data-list-id]').count(),51)
    assert.equal(await locate('[data-map-id]').count(),51)
    for (const code of ['DC','AK','HI']) assert.equal(await list('US:'+code).count(),1)
    const ca = await map('US:CA').boundingBox()
    const tapCA = ()=>point(ca.x+ca.width/2,ca.y+ca.height/2)
    await tapCA()
    assert.equal((await counts())['world:US:CA'],1)
    await tapCA()
    assert.equal((await counts())['world:US:CA'],undefined)
    assert.equal((await counts())['world:US:5368361'],undefined)
    await tapCA()
    await tap(list('US:5368361'))
    await tap(add)
    assert.equal((await counts())['world:US:5368361'],1)
    assert.equal((await counts())['world:US:CA'],undefined)
    await tap(map('US:TX'))
    assert.equal((await counts())['world:US:TX'],1)
    await shot('states')
    await card('us',/United States.*2 states.*1 city.*2 stays/)
    await useZoom(0)
    await useZoom(0)
    assert.ok(await locate('[data-map-id]').count()>51)
    await back()
    await search('UK')
    assert.equal(await locate('.landscape h2').innerText(),'United Kingdom')
    const london = map('GB:2643743')
    await london.focus()
    await page.keyboard.press('=')
    assert.ok(await zoom()>1.5)
    assert.equal(await london.evaluate(b=>b===document.activeElement),true)
    await page.keyboard.press('-')
    assert.equal(await zoom(),1)
    await page.keyboard.press('Space')
    assert.equal((await counts())['world:GB:2643743'],1)
    await page.keyboard.press('Escape')
    assert.equal(await list('GB').evaluate(b=>b===document.activeElement),true)
    await search('France')
    const box = await locate('canvas').boundingBox()
    const x = box.width*.48, y = box.y+box.height*.45
    const old = await counts()
    // Safari exposes cumulative scale. Two successive updates must yield
    // the final factor without multiplying the entire gesture twice.
    await locate('canvas').evaluate((el,{x,y})=>{
      for (const [type,scale] of [['gesturestart',1],['gesturechange',1.3],['gesturechange',2],['gestureend',2]]) {
        const e = Object.assign(new Event(type,{bubbles:true,cancelable:true}),{scale,clientX:x,clientY:y})
        el.dispatchEvent(e)
        if (!e.defaultPrevented) throw new Error('Map did not handle the gesture')
      }
    },{x,y})
    assert.equal(await zoom(),2)
    await useZoom(-1)
    await useZoom(0)
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+60,y+36,{steps:8})
    await page.mouse.up()
    if (!mobile) {
      await page.mouse.wheel(0,-130)
      await page.waitForFunction(()=>Number(document.querySelector('.map-viewport').dataset.zoom)>1.7)
    }
    assert.deepEqual(await counts(),old)
    await useZoom(-1)
    assert.equal(await zoom(),1)
    await point(x,y)
    assert.equal((await counts())['world:FR'],1)
    const paris = await map('FR:2988507').boundingBox()
    const dot = await page.evaluate(({x,y,width,height})=>{
      const canvas=document.querySelector('canvas'), bounds=canvas.getBoundingClientRect()
      for (const left of [x-8,x+width+8]) {
        const mid=y+height/2
        const rgb=canvas.getContext('2d').getImageData(left-bounds.x,mid-bounds.y,1,1).data
        if (rgb[0]<100 && rgb[1]<100 && rgb[2]<100) return [left,mid]
      }
    },paris)
    assert.ok(dot,'Visible city dot at the source anchor')
    await point(...dot)
    assert.equal((await counts())['world:FR'],undefined)
    assert.equal((await counts())['world:FR:2988507'],1)
    const landmark=locate('.destination-art')
    assert.equal(await landmark.getAttribute('aria-hidden'),'true')
    assert.equal(await landmark.isVisible(),!mobile)
    if (!mobile) await page.waitForFunction(()=>document.querySelector('.destination-art use')?.getBBox().width>10)
    await shot('france')
    if(mobile) {
      const handle=locate('.sheet-toggle')
      assert.equal(await locate('.legend').isVisible(),false)
      const expanded=await locate('canvas').boundingBox()
      const grip=await handle.boundingBox()
      await page.mouse.move(grip.x+grip.width/2,grip.y+10)
      await page.mouse.down()
      await page.mouse.move(grip.x+grip.width/2,grip.y+198,{steps:8})
      assert.ok(Math.abs((await handle.boundingBox()).y-grip.y-188)<2)
      await page.mouse.up()
      await locate('.app[data-collapsed=true]').waitFor()
      assert.equal(await locate('.place-tools').isVisible(),false)
      assert.ok((await locate('canvas').boundingBox()).height>expanded.height+60)
      await tap(handle)
      await locate('.app[data-collapsed=false]').waitFor()
      assert.ok(await locate('.place-tools').isVisible())
      assert.equal((await counts())['world:FR:2988507'],1)
    }
    await point(5,box.y+box.height*.76)
    assert.equal(await locate('.landscape h2').innerText(),'World')
    // Inspect only the printed labels. UI captions have their own smaller format.
    await page.evaluate(()=>{
      const proto=CanvasRenderingContext2D.prototype
      const draw=proto.fillText
      window.printed=[]
      proto.fillText=function(text,...args) {
        if(this.canvas.width===2400)window.printed.push(String(text))
        return draw.call(this,text,...args)
      }
      window.restoreDraw=()=>{proto.fillText=draw}
    })
    await card('complete',/World.*6 regions.*6 cities.*10 stays/)
    const printed=await page.evaluate(()=>{window.restoreDraw();return window.printed})
    assert.ok(!printed.some(text=>/×1\b|unspecified|↔/.test(text)))
    const footer=printed.find(text=>text.includes('London') && text.includes('Paris'))
    assert.ok(footer && !/[·•]/.test(footer) && /\s{2,}/.test(footer),footer)
    await locate('#language').selectOption('zh-TW')
    await locate('#appearance').selectOption('dark')
    await ready()
    await shot('dark')
    await search('澳門')
    assert.equal(await locate('.landscape h2').innerText(),'澳門')
    assert.equal(await locate('.counter').innerText(),'2')
    assert.deepEqual(errors,[])
    console.log(name,'PASS · world camera, same-map China, US states, country-only and city taps, single places, search, PNGs and copy')
  } finally {await context.close()}
}
