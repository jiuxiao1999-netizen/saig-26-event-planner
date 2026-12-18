import { svg, esc } from '../ui/svg.js'
import { quote, planVersion } from './plan.js'
import { computeSeatingLayout, geometryBadge } from './geometry.js'
import { money } from './engine.js'
import { workbook } from './excel.js'
import { buildCuratorialBrief, renderBriefHtml, renderTierDetails, AI_RENDER_LABEL } from './curate.js'

export { AI_RENDER_LABEL }
export const GENERATED_LABEL = '方案示意 · 非实景（AI生成）'
export const warning = AI_RENDER_LABEL
export const LIVE3D_LABEL = '实时 3D 方案示意 · 由当前点位坐标实时渲染'
export const UPLOAD_LABEL = '客户提供场地图 · 仅作场地示意'

function photos(s, images) {
  const { siteBefore, siteRender, sitePhoto, floorplan } = Array.isArray(images)
    ? { siteBefore: images[0], siteRender: images[1], floorplan: images[2] } : images || {}
  const v = s.venue, photo = v.customPhotoDataUrl || sitePhoto
  const custom = v.mode === 'custom' || !!photo || !!v.customFloorplanDataUrl
  const list = custom ? [['site', photo, UPLOAD_LABEL]] : [
    ['before', siteBefore, '布置前 · ' + AI_RENDER_LABEL],
    ['render', s.aiRenderDataUrl ? null : siteRender, '布置后 · ' + AI_RENDER_LABEL],
  ]
  if (s.aiRenderDataUrl) list.push(['render', s.aiRenderDataUrl, GENERATED_LABEL])
  if (!v.customFloorplanDataUrl && floorplan) list.push(['upload', floorplan, UPLOAD_LABEL])
  return list.filter(([,url]) => url)
}
const figure = (url,label) => `<figure><img alt="${esc(label)}" src="${esc(url)}"><figcaption>${esc(label)}</figcaption></figure>`
const table = (headers, rows) => `<div class="scroll"><table><thead><tr>${headers.map(x => `<th>${esc(x)}</th>`).join('')}</tr></thead><tbody>${rows.map(r =>
  `<tr>${r.map(x => `<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`

export function proposal(s, images, extras = {}) {
  const badge = geometryBadge(s)
  if (badge.level === 'error') throw Error(badge.text)
  const brief = buildCuratorialBrief(s), q = quote(s), gallery = photos(s, images)
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(brief.title)} · 策展方案书</title>
<style>
*{box-sizing:border-box}body{font:16px/1.75 "PingFang SC","Microsoft YaHei",sans-serif;color:#183c3c;background:#f5f4ee;margin:0;font-variant-numeric:tabular-nums}
main{max-width:1060px;margin:auto;background:white;padding:clamp(16px,5vw,62px);overflow-wrap:anywhere}
header,footer,.sum{background:#103c3b;color:white;padding:4%}header small,footer{color:#f3dca3;letter-spacing:.13em}
h1{font:600 clamp(25px,4vw,43px)/1.35 serif}h2{margin-top:2em;border-top:2px solid #103c3b;padding-top:1em}
article{counter-reset:chapter}section{counter-increment:chapter;border-bottom:1px solid #dae3df;padding:12px 0}
h3:before{content:counter(chapter,decimal-leading-zero);color:#916328;margin-right:1em}p,h3{margin:.5em 0}
svg,img{width:100%;display:block}svg{max-height:660px}figure{margin:1em 0;position:relative}
figcaption{position:absolute;bottom:0;right:0;background:#103c3be6;color:white;padding:.45em 1em;font-size:13px}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{border-bottom:1px solid #dae3df;text-align:left;padding:.65em}th{background:#eaf2ef}tr:nth-child(even){background:#f8faf9}
.scroll{overflow:auto}.scroll table{min-width:590px}.sum{margin-top:1em;font-size:1.15em}
tr,figure,svg,section,.sum{break-inside:avoid}h2,h3{break-after:avoid}
.tier-detail{margin:1em 0;border-top:1px solid #dae3df;break-inside:avoid}
.delta{display:inline-block;white-space:nowrap;border-radius:5px;background:#edf2f1;color:#365452;padding:1px 6px;font-weight:600}
.saving{background:#dcf5e7;color:#056142}.increase{background:#fff0d7;color:#944000}
.delta-sum{margin-top:8px;break-inside:avoid;font-size:13px}
@page { size: A4; margin: 12mm }
@media print{
 body{font-size:10pt;line-height:1.55;print-color-adjust:exact;background:white}
 main{padding:0}.scroll{overflow:visible}.scroll table{min-width:0}
 h1{font-size:22pt}h2{margin:1em 0 .5em;padding-top:.6em}h4{margin:.6em 0;break-after:avoid}
 section{padding:6px 0}table,.delta-sum{font-size:8.5pt}th,td{padding:5px}
 .tier-detail td:nth-child(n+3){white-space:nowrap}.delta{padding:1px 3px}
 figure,img,svg{max-height:170mm;object-fit:contain}thead{display:table-header-group}
 header,footer,figure,tr,.sum,.print-group{break-inside: avoid}
 .print-group h2{margin-top:.6em}
 .print-group svg{max-height:111mm}
 .print-group figure img{max-height:106mm}
 figcaption{position:static;padding:.2em .7em;font-size:8pt}
 th,.materials td:nth-child(6){white-space:nowrap}
 .materials td:first-child{white-space:nowrap}
 .materials td:last-child{min-width:15%}
 .closing{break-inside:avoid}.sum{padding:12px 20px}footer{padding:8px 20px;font-size:8pt}
 main>.scroll td,.materials td{padding:4px 5px}
}
</style><main><header><small>蜂鸟策展　 /　 活动布置方案书</small>
<h1>${esc(brief.title)}</h1>${esc(s.points.length)} 个点位　 ·　 含税合计 ¥${money(q.total)}</header>
<article>${renderBriefHtml(brief)}</article>
<h2>三档差价明细 · 以标准版为基准</h2>${renderTierDetails(brief.tiers)}
<div class="print-group"><h2>平面点位图</h2><p>${esc(badge.text)}</p>${svg(s)}
<h2>实时 3D 空间预览</h2>${extras.snapshot3dPng ? figure(extras.snapshot3dPng,LIVE3D_LABEL) : '<p>实时 3D 截图请在浏览器端导出</p>'}
</div><h2>场地与视觉参考</h2>${gallery.map(([,url,label]) => figure(url,label)).join('') || '<p>尚未提供场地图，请参照本版布局图。</p>'}
<div class="print-group materials"><h2>物料清单</h2><p>人工校对进度：已核对 ${q.items.filter(p => p.checked).length} / ${q.items.length} 项</p>
${table(['编号','名称','单件规格','材质','数量','人工校对','校对备注'], q.items.map(p =>
  [p.id,p.name,p.unitSpec || p.unit,p.material,p.qty+p.unit,p.checked ? '已校对' : '待校对',p.checkNote]))}
</div><h2>报价单 · 人民币元</h2>${table(['编号','项目','计价方式','数量','单价','金额'], q.items.map(p =>
  [p.id,p.name,p.mode,p.qty+p.unit,p.price,money(p.subtotal)]))}
<div class="closing"><p>${s.inclusive ? '含税' : '不含税'}单价　物料小计 ¥${money(q.base)}　搭建运输费 ¥${money(q.fee)}</p>
<p>未税小计 ¥${money(q.net)}　税额（${esc(s.rate)}%） ¥${money(q.tax)}</p>
<div class="sum">含税合计 <strong>¥${money(q.total)}</strong><br>人民币大写　${esc(q.upper)}</div>
<footer>蜂鸟策展　 /　 方案版本 · v${esc(brief.planVersion)}</footer></div></main></html>`
}

export function files(s, images, extras = {}) {
  const q = quote(s), version = planVersion(s), seating = {}
  for (const p of s.points.filter(p => p.kind === 'seating')) {
    const { cols, rows, capacity, drawn, ok, warning } = computeSeatingLayout(p)
    if (!ok) throw Error(warning)
    seating[p.id] = { cols, rows, capacity, drawn }
  }
  const plan = { ...s, planVersion: version, points: q.items, coordinateUnit: 'dm', quote: q, seating }
  const pack = {
    'quote.xlsx': workbook(s),
    'proposal.html': proposal(s, images, extras),
    'floorplan.svg': svg(s),
    'plan.json': JSON.stringify(plan, (k,v) =>
      /dataurl/i.test(k) || (typeof v === 'string' && /^data:image\//i.test(v)) ? undefined : v, 2),
    'VERSION.txt': version,
  }
  for (const [key,url] of photos(s, images)) {
    const match = /^data:image\/(jpeg|png|webp);base64,(.+)$/i.exec(url)
    if (!match) continue
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1]
    pack[`${key}-marked.${ext}`] = Uint8Array.from(atob(match[2]), ch => ch.charCodeAt(0))
  }
  return pack
}
