import { spatialAnchors, orientation } from '../../scripts/spatial_lock.mjs'
import { svg, esc } from './svg.js'
import { blueprintProjection } from './scene3d.js'

// Retain the exact sent frame in memory only. Never include an unmarked reference in plan.json.
const frames = new WeakMap()
export function rememberFrame(plan, blueprint, strength) {
  frames.set(plan, { blueprint, strength })
}
export function inheritFrame(from, to) {
  if (frames.has(from) && to.aiRenderDataUrl === from.aiRenderDataUrl) frames.set(to, frames.get(from))
}

const modes = { pure: '纯效果图', overlay: '3D 蓝图叠层透视', wipe: '左右卷帘对比' }

export function alignmentHtml(plan, { url, title, label, action, redraw, download }) {
  const frame = frames.get(plan)
  const anchors = spatialAnchors(plan).filter((_, i) =>
    ['stage', 'tent', 'arch', 'screen', 'signwall', 'seating'].includes(plan.points[i].kind))
  const note = frame ? (frame.strength === 'max' ? '极强锁定' : '标准锁定') + ' · 请逐点核对' :
    '预置氛围图未按本版生成，位置以平面图和蓝图为准'
  return `<section class="alignment" data-view="wipe">
    <div class="align-heading"><h3>三图方位对齐校验器</h3><span>${esc(orientation(plan))}</span></div>
    <div class="align-tools" role="group" aria-label="效果图比对模式">
      ${Object.entries(modes).map(([mode, text]) => `<button data-view-mode="${mode}" aria-pressed="${mode === 'wipe'}">${text}</button>`).join('')}
      <span>${note}</span>
    </div>
    <div class="align-grid">
      <div class="compare">
        <div class="photos">
          <img class="result-image" draggable="false" alt="${esc(title)}" src="${esc(url)}">
          <div class="align-legend"><p class="warning">${label}</p><span class="aspect-warning" role="status"></span></div>
          <div class="align-actions">${action}${redraw}</div>
        </div>
        <div id="snapshot" aria-label="本版正南机位 3D 蓝图">正在读取蓝图</div>
        <div class="compare-marks"><span>3D 蓝图 · 方案示意</span><i></i><b hidden></b></div>
        <label class="align-control"><span>卷帘位置</span><input type="range" value="50" min="0" max="100" step="1"><output>50%</output></label>
      </div>
      <div class="align-plan">
        <h3>2D 平面图 <span>↑ 北</span><button type="button" class="zoom-plan" aria-haspopup="dialog">放大</button></h3>
        <dialog aria-label="2D 平面图"><form method="dialog"><strong>2D 平面图 · ↑ 北</strong><button>关闭</button></form></dialog>
        ${svg(plan)}
        <small>选点查看 3D 投影位置</small>
        <div class="anchor-list">${anchors.map(p => `<button data-anchor="${esc(p.id)}"><b>${esc(p.id)}</b><span>${esc(p.name.split('（')[0])}</span><em>${p.position}</em></button>`).join('')}</div>
        ${download}
      </div>
    </div>
  </section>`
}

export async function mountAlignment(root, plan, scene) {
  const get = selector => root.querySelector(selector)
  const image = get('.result-image')
  const range = get('input[type=range]')
  const marker = get('.compare-marks b')
  const control = get('.align-control')
  const layers = get('#snapshot')
  const projections = blueprintProjection(plan)
  const update = () => {
    root.style.setProperty('--split', range.value + '%')
    root.style.setProperty('--alpha', range.value / 100)
    get('output').value = range.value + '%'
  }
  range.oninput = update
  for (const btn of root.querySelectorAll('[data-view-mode]')) {
    btn.onclick = () => {
      const mode = btn.dataset.viewMode
      root.dataset.view = mode
      for (const opt of root.querySelectorAll('[data-view-mode]')) opt.setAttribute('aria-pressed', String(btn === opt))
      control.hidden = mode === 'pure'
      marker.hidden = true
      for (const item of root.querySelectorAll('.located')) item.classList.remove('located')
      get('.align-control span').textContent = mode === 'wipe' ? '卷帘位置' : '蓝图不透明度'
    }
  }
  const marks = get('.compare-marks')
  function drag(e) {
    const rect = marks.getBoundingClientRect()
    range.value = Math.round(100 * (e.clientX - rect.left) / rect.width)
    update()
  }
  marks.onpointerdown = e => {
    if (root.dataset.view !== 'wipe') return
    marks.setPointerCapture(e.pointerId)
    drag(e)
  }
  marks.onpointermove = e => { if (marks.hasPointerCapture(e.pointerId)) drag(e) }
  const dialog = get('.align-plan dialog')
  const drawing = get('.align-plan svg')
  get('.zoom-plan').onclick = () => {
    dialog.append(drawing)
    dialog.showModal()
  }
  dialog.onclose = () => dialog.after(drawing)
  get('.align-plan').onclick = e => {
    const el = e.target.closest('[data-point],[data-anchor]')
    if (!el) return
    e.stopPropagation()
    if (dialog.open) dialog.close()
    const id = el.dataset.point || el.dataset.anchor
    const p = projections.find(p => p.id === id)
    marker.hidden = !marker.hidden && marker.textContent === id
    marker.textContent = id
    marker.style.left = (p.left * 100) + '%'
    marker.style.top = (p.top * 100) + '%'
    for (const item of root.querySelectorAll('[data-point],[data-anchor]'))
      item.classList.toggle('located', !marker.hidden && [item.dataset.point, item.dataset.anchor].includes(id))
  }
  image.decode().then(() => {
    if (Math.abs(image.naturalWidth / image.naturalHeight - 16 / 9) > 0.02)
      get('.aspect-warning').textContent = '画幅有差异，已保留全图，请复核'
  }).catch(() => { get('.aspect-warning').textContent = '图片读取失败' })
  try {
    const reference = new Image()
    reference.alt = '正南朝北 3D 蓝图'
    reference.draggable = false
    reference.src = frames.get(plan)?.blueprint || await scene.captureBlueprintPng()
    await reference.decode()
    layers.replaceChildren(reference)
    // Preserve the exact sent frame and its geometry. Only the display copy
    // drops the renderer's flat backdrop so the dark canvas shows through.
    const preview = document.createElement('canvas')
    preview.width = reference.naturalWidth
    preview.height = reference.naturalHeight
    preview.setAttribute('aria-hidden', 'true')
    const context = preview.getContext('2d')
    if (context) {
      context.drawImage(reference, 0, 0)
      const frame = context.getImageData(0, 0, preview.width, preview.height)
      const pixels = frame.data
      for (let i = 0; i < pixels.length; i += 4) {
        if (pixels[i] === 237 && pixels[i + 1] === 243 && pixels[i + 2] === 241) pixels[i + 3] = 0
      }
      context.putImageData(frame, 0, 0)
      layers.append(preview)
    }
  } catch {
    get('[data-view-mode=pure]').click()
    get('.aspect-warning').textContent = '本版蓝图不可用，暂无法比对'
    for (const btn of root.querySelectorAll('[data-view-mode]')) btn.disabled = true
  }
}
