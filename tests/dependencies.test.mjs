import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const json = async path => JSON.parse(await readFile(path,'utf8'))

test('locked and installed Vite copies include the CVE-2026-140097 fix', async () => {
  const { packages } = await json('package-lock.json')
  const pkg = await json('package.json')
  const all = Object.entries(packages).filter(([path]) => path.endsWith('/vite'))
  assert.ok(all.length > 0)
  assert.equal(pkg.devDependencies.vite,packages['node_modules/vite'].version)
  assert.ok(!Object.keys(packages).some(path => path.endsWith('/vite-plus')))
  for (const [path,entry] of all) {
    const { version } = await json(path + '/package.json')
    assert.equal(version,entry.version)
    assert.match(version,/^\d+\.\d+\.\d+$/)
    const [major,minor,patch] = version.split('.').map(Number)
    // Stable 8.3.7 is the Vite 8.3 branch's first patched release.
    assert.ok(major>8 || (major===8 && (minor>3 || (minor===3 && patch>=7))),path+' '+version)
  }
})
