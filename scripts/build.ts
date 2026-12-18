import { readFileSync } from 'node:fs'
const pictures = [1, 2].map((v) =>
  ['before', 'after'].map(
    (side) =>
      'data:image/jpeg;base64,' +
      readFileSync(`assets/marked/venue${v}_${side}.jpg`).toString('base64'),
  ),
)
const b = await Bun.build({
  entrypoints: ['src/ui/app.js'],
  minify: true,
  packages: 'bundle',
  splitting: false,
  target: 'browser',
  format: 'iife',
})
if (!b.success) throw Error(b.logs.join())
if (b.outputs.length !== 1) throw Error('预期单文件打包')
const js = (await b.outputs[0].text())
  .replaceAll(/(https?):\/\//g, '$1:\\x2f\\x2f')
  .replaceAll(/<\/script/gi, '<\\/script')
new Function(js)
await Bun.write(
  'dist/index.html',
  `<!doctype html><html lang="zh"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>蜂鸟策展智能体</title><style>${await Bun.file('src/ui/styles.css').text()}</style><body><script>const pictures=${JSON.stringify(pictures)};${js}</script></body></html>`,
)
