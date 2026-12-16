// Keep the complete hierarchy and projected anchors available before any detail request.
import { readFileSync, writeFileSync } from 'node:fs'

const data = name => JSON.parse(readFileSync('public/data/'+name+'.json','utf8'))
const detail = data('world-detail')
const sheet = data('us-composite')
for (const place of [...detail,...Object.values(sheet.geometry)]) delete place.geometry
const destinations = data('world-cities').filter(place=>place.parentId!=='world:US')
writeFileSync('public/data/world-index.json', JSON.stringify({destinations,detail,sheet}))
