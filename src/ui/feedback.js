import { GENERATED_LABEL, UPLOAD_LABEL } from '../core/files.js'

export function aiStatus(connected) {
  return connected
    ? '🟢 真 AI 实时引擎已连线（本地 agy · Gemini 4）'
    : '🟡 已回退本地离线引擎（AI 响应超时）'
}

export function watermarkPhoto(ctx, w, h) {
  const short = Math.min(w, h)
  const size = Math.round(short * 0.055)
  const pad = Math.ceil(short * 0.035)
  const available = w - 2 * pad
  ctx.font = 'bold ' + size + 'px sans-serif'
  const fit = Math.floor(size * Math.min(1, available / ctx.measureText(UPLOAD_LABEL).width))
  const bar = Math.ceil(fit * 1.9)
  ctx.font = 'bold ' + fit + 'px sans-serif'
  ctx.fillStyle = '#082e33df'
  ctx.fillRect(0, h - bar, w, bar)
  ctx.fillStyle = 'white'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(UPLOAD_LABEL, w / 2, h - bar / 2, available)
}

export async function markedRender(data) {
  if (!/^data:image\/(png|jpeg);base64,/.test(data)) throw Error()
  const img = new Image()
  img.src = data
  await img.decode()
  const canvas = document.createElement('canvas')
  const scale = 2000 / Math.max(img.width, img.height)
  const w = (canvas.width = Math.round(img.width * scale))
  const h = (canvas.height = Math.round(img.height * scale))
  if (Math.min(w, h) < 250) throw Error()
  const ctx = canvas.getContext('2d')
  ctx.drawImage(img, 0, 0, w, h)
  const font = Math.round(Math.min(w, h) / 27)
  const pad = Math.round(font * 0.6)
  ctx.font = 'bold ' + font + 'px sans-serif'
  ctx.textBaseline = 'middle'
  const box = Math.ceil(ctx.measureText(GENERATED_LABEL).width) + pad * 2
  ctx.fillStyle = '#121415'
  ctx.fillRect(w - box - pad, pad, box, font * 2)
  ctx.fillRect(0, h - font * 1.75, w, font * 1.75)
  ctx.strokeStyle = '#efc462'
  ctx.lineWidth = Math.max(2, font / 12)
  ctx.strokeRect(w - box - pad, pad, box, font * 2)
  ctx.fillStyle = '#ffdc8a'
  ctx.fillText(GENERATED_LABEL, w - box, pad + font)
  ctx.textAlign = 'center'
  ctx.fillStyle = '#fff'
  ctx.font = 'bold ' + Math.round(font * 0.76) + 'px sans-serif'
  ctx.fillText(GENERATED_LABEL + '　·　布置尺寸以点位图为准', w / 2, h - font * 0.875, w - 2 * pad)
  return canvas.toDataURL('image/jpeg', 0.94)
}
