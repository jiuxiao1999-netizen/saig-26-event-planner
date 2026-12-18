import { esc } from '../ui/svg.js'
import { quote, planVersion } from './plan.js'
import { computeSeatingLayout, geometryBadge } from './geometry.js'
import { compareTiers, currency } from './tiers.js'
import { money } from './engine.js'

export const AI_RENDER_LABEL = '设计氛围示意 · AI 生成 · 非实景'
const yen = n => '¥' + money(n)
const size = p => `${p.w / 10} × ${p.d / 10} m`
const section = (key, title, paragraphs, table) => ({ key, title, paragraphs, ...(table && { table }) })

export function buildCuratorialBrief(s) {
  const v = s.venue, q = quote(s), outdoor = v.type === 'outdoor'
  const find = kind => s.points.filter(p => p.kind === kind)
  const names = (...kinds) => s.points.filter(p => kinds.includes(p.kind)).map(p => p.id + ' ' + p.name).join('、')
  const seats = find('seating'), tents = find('tent').reduce((n,p) => n + p.qty, 0)
  const door = { south:'南', north:'北', east:'东', west:'西' }[v.entrance]
  const calibration = v.customFloorplanDataUrl && !v.floorplanOverlay?.calibrated
    ? '客户底图尚未人工校准，尺寸以点位表为准' : ''
  const { tiers, baseline } = compareTiers(s)
  const standard = tiers.find(t => t.tier === baseline)
  const groups = new Map()
  for (const p of q.items) {
    const category = ['stage','screen','audio','tv','control'].includes(p.kind) ? '舞台与视听'
      : p.kind === 'seating' ? '观众席' : ['tent','booth'].includes(p.kind) ? '展陈'
      : p.kind === 'extra' ? '增配' : '接待与氛围'
    groups.set(category, (groups.get(category) || 0) + p.subtotal)
  }
  const pending = s.pendingConfirm
  const unresolved = new Set([s.unrecognized, s.unrecognizedHistory,
    ...(s.history || []).flat().map(h => h.unrecognized ?? (h.path === 'unrecognized' ? h.after : null))
  ].flat(Infinity).filter(Boolean))
  return { planVersion: planVersion(s), title: s.title, tiers, sections: [
    section('concept','活动主题与设计概念', [
      outdoor ? `以「${v.name}」为背景，用舞台聚集观众，${tents ? '让展棚成为散场后继续交流的停留点' : '让入口与舞台形成连续的视觉引导'}。`
        : `「${v.name}」以演讲为主线，${find('booth').length ? '让来宾在场边体验展品，再带着问题参与讨论' : '用屏幕延伸舞台信息，让后排也能跟上内容'}。`
    ]),
    section('needs','需求理解', [
      `按 ${s.points.length} 个点位组织现场，安排 ${seats.reduce((n,p) => n+p.qty,0)} 把座椅${tents ? `、${tents} 个展棚` : ''}。先保证入座与通行，再按预算调整设备和饰面。`
    ]),
    section('site','场地条件与限制', [
      `${v.W/10} × ${v.H/10} m，面积 ${(v.W*v.H/100).toFixed(2)} ㎡。入口朝${door}，${v.channels.length} 条通道及预留区 ${v.reserve.id} 须保持净空。`,
      geometryBadge(s).text, calibration
    ].filter(Boolean)),
    section('zoning','空间分区与布置理由', [
      `${names('checkin','signwall')} 负责登记与合影，排队区与观众席分开，减少入场干扰。`,
      ...find('checkin').map(p => `${p.id} ${p.unitSpec}，${p.qty} 张并排，整组占地 ${size(p)}。`),
      ...seats.map(p => {
        const l = computeSeatingLayout(p)
        return `${p.id} 占地 ${size(p)}，最多 ${l.cols} 列 × ${l.rows} 排，容量 ${l.capacity} 把。${l.ok ? `实际布置 ${l.drawn} 把，末排居中。` : l.warning}`
      }),
      ...find('tent').map(p => `${p.id} ${p.name} 共 ${p.qty} 个，占地 ${size(p)}，摊前留出浏览空间。`)
    ]),
    section('flow','入场·签到·参观·离场动线', [
      `从${door}侧入场，在 ${names('checkin')} 签到。${names('tent','booth') ? `沿通道参观 ${names('tent','booth')}，开场前按排入座。` : '参观签到展示区后按排入座。'}散场时分排放行，沿现场核定的出口标识离场，避免与停留拍照的人流交叉。`
    ]),
    section('stage','舞台与视觉设计', [
      ...find('stage').map(p => `${p.name} 台面 ${size(p)}，高 ${p.h/10} m。主标识沿台面中轴布置，彩排时从末排核对视线。`),
      ...find('screen').map(p => `${p.name} 画面 ${p.w/10} × ${p.h/10} m，按屏幕比例制作主视觉，文字避开演讲者站位。`)
    ]),
    section('materials','物料选择说明', [
      ...q.items.filter(p => ['stage','screen','tent','seating','extra'].includes(p.kind)).map(p =>
        `${p.id} ${p.name} 选用${p.material}，${p.pricingMode === 'area' ? `按${p.areaAxis === 'h' ? '立面' : '台面'} ${p.area} ㎡核价` : `按 ${p.qty} ${p.unit}备货`}。`),
      outdoor ? '进场前请供应商确认篷布防雨、结构固定和地面保护方案。' : '请场方确认饰面阻燃要求、设备入场尺寸与供电条件。'
    ]),
    section('budget','预算分配与优化建议', [
      `当前含税 ${yen(q.total)}。按物料小计 ${yen(q.base)} 计算，` +
        Array.from(groups, ([k,n]) => `${k} ${q.base ? (100*n/q.base).toFixed(1)+'%' : '—'}`).join('、') + '。',
      `三档对比保持席位和点位不变。${standard.label}作为比较基准，单独调整后的成交范围请以本版报价单为准。`,
      pending ? `仍超预算 ${yen(pending.gapCents)}，待授权项目尚未扣减。` : '如需压缩开支，建议先比较饰面和视听设备的差价，保留已安排的席位。'
    ], [['档位','含税合计','较标准版','差价说明'], ...tiers.map(t => [
      t.label, yen(t.totalCents), (t.totalCents > standard.totalCents ? '+' : '') + money(t.totalCents-standard.totalCents)+' 元', t.deltaSummary
    ])]),
    section('build','搭建顺序与现场复核', [
      `从${door}侧入口核对图纸方向，放线标出通道和预留区。先定位 ${names('stage','screen')}，再布置 ${names('seating')} 与接待设施。`,
      `按点位编号清点物料，${outdoor ? '检查防风固定及用电防护' : '联调音视频并复核疏散标识'}，沿来宾路线走场后交由场方验收。`
    ]),
    section('confirm','待客户确认事项', [
      '请确认到场人数、入口方向、品牌画面、搭建时段及本版含税报价。',
      pending?.reason, ...(pending?.options || []).map(o =>
        `待授权 · ${o.reason}。${o.impact}，预计节省 ${yen(o.savingsCents)}，调整后 ${yen(o.resultTotalCents)}。`),
      ...Array.from(unresolved, text => `未理解的需求，待核对 · ${text}`),
      calibration, v.mode === 'custom' ? '请核实本次活动名称与场地边界，实际布置请核对本版点位图。' : `${AI_RENDER_LABEL}。氛围图仅作风格参考，实际布置请核对本版点位图。`
    ].filter(Boolean))
  ] }
}

export function renderBriefHtml(brief) {
  const row = (cells, header) => '<tr>' + cells.map(c => header ? `<th>${esc(c)}</th>` : `<td>${esc(c)}</td>`).join('') + '</tr>'
  return brief.sections.map(({key,title,paragraphs,table}) =>
    `<section data-section="${esc(key)}"><h3>${esc(title)}</h3>${paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}${table ? `<table><thead>${row(table[0],true)}</thead><tbody>${table.slice(1).map(c => row(c,false)).join('')}</tbody></table>` : ''}</section>`
  ).join('')
}

export function deltaBadge(n) {
  const sign = n < 0 ? '-' : n > 0 ? '+' : ''
  return `<span class="delta ${n < 0 ? 'saving' : n > 0 ? 'increase' : ''}">${sign}${currency(n)}</span>`
}

export function renderTierDetails(tiers) {
  return tiers.map(t => {
    const materials = t.breakdown.reduce((sum, p) => sum + p.deltaCents, 0)
    const explanation = `<h4>${esc(t.label)} · 含税 ${currency(t.totalCents)}　${deltaBadge(t.deltaTotalCents)}</h4>
      <p>${esc(t.deltaSummary)}</p>`
    const rows = t.breakdown.map(p => `<tr><td>${esc(p.id)} · ${esc(p.name)}</td>
      <td>${esc(p.changeDesc)}</td><td>${currency(p.baseCents)}</td>
      <td>${currency(p.tierCents)}</td><td>${deltaBadge(p.deltaCents)}</td></tr>`).join('')
    return `<div class="tier-detail">${explanation}${rows ? `<div class="scroll"><table><thead><tr><th>物料</th><th>变更说明</th><th>标准未税</th><th>本档未税</th><th>未税差价</th></tr></thead><tbody>${rows}</tbody></table></div>` : ''}
      <div class="delta-sum">物料差额 ${deltaBadge(materials)} + 10% 搭运费差额 ${deltaBadge(t.feeDeltaCents)} + 税额差额 ${deltaBadge(t.taxDeltaCents)} = 总差价 ${deltaBadge(t.deltaTotalCents)}</div></div>`
  }).join('')
}
