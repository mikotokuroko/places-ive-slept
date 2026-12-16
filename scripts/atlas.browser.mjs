// Run after npm run build. Pass a Vite output directory as the first argument if needed.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from 'playwright'
import { preview } from 'vite'

const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH})
const server = await preview({build:{outDir:process.argv[2] ?? 'docs'},preview:{port:0}})
const url = server.resolvedUrls.local[0]
const key = 'places-ive-slept:v2:world'
const errors = []
const counts = {'world:US:5128581':3,'world:US:CA':1,'world:CN:44:4401':2,'world:missing':7}
try {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,isMobile:true})
  page.setDefaultTimeout(8000)
  page.on('pageerror',error=>errors.push(error.message))
  const details = []
  const held = Promise.withResolvers()
  const late = Promise.withResolvers()
  await page.route('**/data/us-composite.json',async route=>{
    details.push('US')
    if (details.length===1) {
      await held.promise
      return route.fulfill({status:503})
    }
    if (details.length===4) await late.promise
    await route.continue()
  })
  await page.route('**/data/world-detail.json',async route=>{
    details.push('CN')
    await route.continue()
  })
  await page.addInitScript(({key,counts})=>{
    if (!localStorage.getItem(key)) localStorage.setItem(key,JSON.stringify({version:2,atlas:'world',counts}))
  },{key,counts})
  const row = id=>page.locator('[data-list-id="'+id+'"]')
  const search = page.getByRole('searchbox')
  const saved = ()=>page.evaluate(key=>JSON.parse(localStorage.getItem(key)).counts,key)
  const back = ()=>page.locator('#return-to-parent').tap()
  async function png() {
    const img=page.locator('.export-image')
    await img.waitFor()
    const download=page.waitForEvent('download')
    await page.locator('.export-download').tap()
    const file=await download
    const bytes=await readFile(await file.path())
    assert.equal(bytes.subarray(1,4).toString(),'PNG')
    assert.ok(bytes.includes('CC BY 4.0'))
    console.log(file.suggestedFilename(),await img.getAttribute('alt'),bytes.length)
    await page.locator('.export-close').tap()
  }
  await page.goto(url)
  await row('world:US').waitFor()
  assert.deepEqual(details,[])
  assert.equal(await page.locator('[data-stat=stays]').innerText(),'6')
  assert.match(await row('world:US').innerText(),/×4/)
  await page.locator('.sheet-toggle').tap()
  assert.equal(await page.locator('.sheet-toggle').getAttribute('aria-expanded'),'false')
  await page.locator('.sheet-toggle').tap()
  await search.fill('NYC')
  await row('world:US:5128581').tap()
  await page.locator('.detail-notice [role=status]').waitFor()
  await page.locator('.row-add').first().tap()
  counts['world:US:5128581']++
  assert.deepEqual(await saved(),counts)
  assert.equal(await page.locator('[data-stat=stays]').innerText(),'7')
  held.resolve()
  await page.locator('.detail-notice [role=alert]').waitFor()
  assert.deepEqual(await saved(),counts)
  await page.locator('.detail-notice button').first().tap()
  await page.locator('[data-map-id="world:US:AK"]').waitFor({state:'attached'})
  assert.equal(await page.locator('.counter').innerText(),'4')
  await page.locator('.export-button').tap()
  await png()
  await back()
  assert.equal(await search.inputValue(),'NYC')
  await search.fill('Guangzhou')
  await row('world:CN:44:4401').tap()
  await page.locator('[data-map-id="world:CN:44:4401"]').waitFor({state:'attached'})
  assert.equal(await page.locator('.counter').innerText(),'2')
  await page.selectOption('#language','zh-TW')
  assert.equal(await page.locator('.landscape h2').innerText(),'廣東')
  await back()
  await back()
  assert.equal(await search.inputValue(),'Guangzhou')
  await search.fill('Japan')
  await row('world:JP').tap()
  const tokyo=page.locator('[data-map-id="world:JP:1850147"]')
  await tokyo.tap()
  await page.locator('#add-stay').tap()
  assert.equal(await page.locator('.counter').innerText(),'2')
  await tokyo.tap()
  await page.locator('#undo-stay').tap()
  counts['world:JP:1850147']=2
  assert.deepEqual(await saved(),counts)
  await page.reload()
  await row('world:JP').waitFor()
  assert.equal(await page.locator('html').getAttribute('lang'),'zh-TW')
  assert.equal(await page.locator('[data-stat=stays]').innerText(),'9')
  assert.deepEqual(details,['US','US','CN'])
  await page.locator('.brand-title').tap()
  assert.deepEqual(await page.locator('.stats-totals dd').allTextContents(),['3','3','9'])
  await page.locator('.stats-export').tap()
  await png()
  await page.locator('.statistics-dialog header button').tap()
  await page.locator('.export-button').tap()
  await png()
  assert.deepEqual(details,['US','US','CN'])
  // Opening a preview while a sheet is pending must keep the current scope.
  await row('world:US').tap()
  await page.locator('.detail-notice').waitFor()
  await page.locator('.export-button').tap()
  const response=page.waitForResponse('**/data/us-composite.json')
  late.resolve()
  await (await response).finished()
  await page.locator('.export-image').waitFor()
  await page.locator('.export-close').tap()
  assert.equal(await page.locator('.app').getAttribute('data-view'),'root')
  await row('world:US').tap()
  await page.locator('[data-map-id="world:US:HI"]').waitFor({state:'attached'})
  assert.deepEqual(details,['US','US','CN','US'])
  await page.goto(url+'?atlas=cn')
  await row('cn:44').tap()
  await row('cn:44:4401').tap()
  await page.locator('#add-stay').tap()
  assert.deepEqual(await saved(),counts)
  assert.deepEqual(errors,[])
  console.log('Phone navigation, storage, statistics and PNG passed')
} finally {
  await browser.close()
  await server.close()
}
