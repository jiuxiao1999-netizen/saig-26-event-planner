import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

// The existing, pinned Playwright package exports both codecs. No Chrome or CJK fonts
// needed on the server. assets/ai-label.png contains the rendered text 方案示意 · AI生成.
function stamp(url) {
  const { PNG, jpegjs } = createRequire(import.meta.url)('playwright-core/lib/utilsBundle')
  const bytes = Buffer.from(url.split(',')[1], 'base64')
  let frame
  if (url.startsWith('data:image/png;')) {
    if (bytes.readUInt32BE(16) * bytes.readUInt32BE(20) > 16e6) throw Error()
    frame = PNG.sync.read(bytes)
  } else {
    frame = jpegjs.decode(bytes, { maxResolutionInMP: 16, maxMemoryUsageInMB: 384, useTArray: true })
  }
  const { width, height, data } = frame
  const side = Math.min(width, height)
  if (side < 128 || side * 8 < Math.max(width, height)) throw Error()
  const label = PNG.sync.read(readFileSync(new URL('../assets/ai-label.png', import.meta.url)))
  const h = Math.max(22, Math.floor(side * 0.06))
  const w = Math.round(h * label.width / label.height)
  const x0 = Math.floor((width - w) / 2)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < width; x++) {
      const i = ((height - h + y) * width + x) * 4
      const sx = Math.max(0, Math.min(label.width - 1, Math.floor((x - x0) * label.width / w)))
      const j = (Math.floor(y * label.height / h) * label.width + sx) * 4
      for (let c = 0; c < 4; c++) data[i + c] = label.data[j + c]
    }
  }
  return 'data:image/jpeg;base64,' + jpegjs.encode(frame, 94).data.toString('base64')
}

if (!isMainThread && workerData?.stamp) parentPort.postMessage(stamp(workerData.stamp))

// Do not block planning or health checks while decoding an image. Fail closed on bad images.
export function watermark(url, signal) {
  return new Promise((resolve, reject) => {
    signal.throwIfAborted()
    const worker = new Worker(new URL(import.meta.url), {
      workerData: { stamp: url }, env: {}, execArgv: [],
    })
    const stop = () => { void worker.terminate(); reject(Error('图片处理失败')) }
    const timer = setTimeout(stop, 12000)
    signal.addEventListener('abort', stop, { once: true })
    worker.once('message', resolve)
    worker.once('error', reject)
    worker.once('exit', () => {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
      reject(Error('图片处理已停止'))
    })
  })
}
