import { chromium } from 'playwright-core'
import { readFileSync } from 'node:fs'
const b = await chromium.launch({ channel: 'chrome' })
try {
  const page = await b.newPage()
  console.log(
    JSON.stringify(
      await page.evaluate(
        async (urls) => {
          const canvas = document.createElement('canvas')
          canvas.width = 1280
          canvas.height = 720
          const c = canvas.getContext('2d', { willReadFrequently: true }),
            img = new Image()
          async function pixels(url) {
            img.src = url
            await img.decode()
            c.drawImage(img, 0, 0, 1280, 720)
            return c.getImageData(940, 691, 335, 26).data
          }
          const a = await pixels(urls[0]),
            m = await pixels(urls[1])
          return {
            dim: [img.width, img.height],
            delta: a.reduce((n, v, i) => n + Math.abs(v - m[i]), 0) / a.length,
          }
        },
        ['raw', 'marked'].map(
          (d) =>
            'data:image/jpeg;base64,' +
            readFileSync('assets/' + d + '/' + process.argv[2]).toString('base64'),
        ),
      ),
    ),
  )
} finally {
  await b.close()
}
