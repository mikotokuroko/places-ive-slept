import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

test('a share crawler gets absolute link metadata and a static 1200 × 630 PNG', async () => {
  const html = await readFile('index.html','utf8')
  const base = 'https://mikotokuroko.github.io/places-ive-slept/'
  const preview = base + 'assets/atlas-preview.png'
  const meta = name => html.match(new RegExp('(?:name|property)="' + name + '" content="([^"]+)"'))?.[1]
  assert.equal(meta('og:title'),'Places I’ve slept')
  assert.equal(meta('og:url'),base)
  assert.equal(meta('og:image'),preview)
  assert.equal(meta('og:image:type'),'image/png')
  assert.equal(meta('twitter:image'),preview)
  assert.equal(meta('twitter:card'),'summary_large_image')
  const bytes = await readFile('public/assets/atlas-preview.png')
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a')
  assert.equal(bytes.readUInt32BE(16),1200)
  assert.equal(bytes.readUInt32BE(20),630)
  assert.equal(meta('og:image:width'),'1200')
  assert.equal(meta('og:image:height'),'630')
})
