import { readFileSync, writeFileSync } from 'node:fs'
export const pictures = [1, 2].map((v) =>
  ['before', 'after'].map((side) => {
    const file = 'venue' + v + '_' + side + '.jpg'
    const src = readFileSync('assets/watermarked/' + file)
    const marked = Buffer.concat([
      src.subarray(0, 2),
      Buffer.from([255, 254, 0, 11]),
      Buffer.from('AIGC=true'),
      src.subarray(2),
    ])
    writeFileSync('assets/marked/' + file, marked)
    return 'data:image/jpeg;base64,' + marked.toString('base64')
  }),
)
