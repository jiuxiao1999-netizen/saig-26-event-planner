import { venue } from '../src/core/venues.js'
import { files } from '../src/core/files.js'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'

// Read the already marked JPEGs without running the asset builder as a side effect.
const names = ['quote.xlsx', 'proposal.html', 'floorplan.svg', 'plan.json', 'before-marked.jpg', 'render-marked.jpg']
for (const v of [1, 2]) {
  const path = 'deliverables/venues/venue-' + (v === 1 ? '1-outdoor' : '2-indoor') + '/'
  const images = ['before', 'after'].map(side =>
    'data:image/jpeg;base64,' + readFileSync(`assets/marked/venue${v}_${side}.jpg`, 'base64'))
  const pack = files(venue(v), images)
  mkdirSync(path, { recursive: true })
  for (const name of names) writeFileSync(path + name, pack[name])
}
