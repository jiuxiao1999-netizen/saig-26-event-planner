import * as X from 'xlsx'
import Style from 'xlsx-js-style'
function add(book, name, rows, red = () => false, headers = [0]) {
  const w = X.utils.aoa_to_sheet(rows)
  w['!cols'] = Array.from({ length: Math.max(...rows.map((r) => r.length)) }, (_, j) => ({
    wch: Math.min(65, Math.max(14, ...rows.map((r) => String(r[j] ?? '').length * 1.8 + 3))),
  }))
  w['!rows'] = rows.map(() => ({ hpt: 29 }))
  rows.forEach((r, i) =>
    r.forEach((v, j) => {
      const cell = w[X.utils.encode_cell({ r: i, c: j })]
      if (!cell) return
      const head = headers.includes(i),
        bad = red(i, j)
      cell.s = {
        font: {
          name: 'Microsoft YaHei',
          sz: 11,
          bold: head || !!bad,
          color: { rgb: head ? 'FFFFFF' : bad ? 'BC243C' : '1B3842' },
        },
        fill: {
          patternType: 'solid',
          fgColor: { rgb: head ? '09584F' : bad ? 'FFE1E1' : i % 2 ? 'F0F7F6' : 'FFFFFF' },
        },
        alignment: { vertical: 'center', wrapText: true },
        numFmt: typeof v === 'number' ? '#,##0.00####' : 'General',
      }
      if (typeof bad === 'string') cell.c = [{ a: '蜂鸟核价卫士', t: bad }]
    }),
  )
  X.utils.book_append_sheet(book, w, name)
}
const write = (book) => Style.write(book, { type: 'array', bookType: 'xlsx', compression: true })
import { quote, planVersion } from './plan.js'
import { errors } from './geometry.js'
export function workbook(s) {
  if (errors(s).length) throw Error('点位未通过核验')
  const b = X.utils.book_new(),
    q = quote(s),
    a = q.items
  add(b, '报价单', [
    [s.title + ' · v' + planVersion(s), '项目', '数量', '单位', '单价（元）', '金额（元）'],
    ...a.map((p) => [p.id, p.name, p.qty, p.unit, +p.price, p.subtotal / 100]),
    ['搭建运输费', s.fee ? '10%' : '关闭', '', '', '', q.fee / 100],
    ['未税小计', '', '', '', '', q.net / 100],
    ['税额', s.rate + '%', s.inclusive ? '含税单价' : '不含税单价', '', '', q.tax / 100],
    ['含税合计', q.upper, '', '', '', q.total / 100],
  ])
  add(b, '物料清单', [
    ['编号', '名称', '宽 × 深 × 高 (m)', '材质', '数量', '单位', '单件规格', '人工校对', '校对备注'],
    ...a.map((p) => [p.id, p.name, p.spec || '—', p.material, p.qty, p.unit, p.unitSpec || p.unit,
      p.checked ? '已校对' : '待校对', p.checkNote]),
  ])
  add(b, '点位坐标', [
    ['编号', '名称', 'x (m)', 'y (m)', '宽 (m)', '深 (m)', '高 (m)', '校验结果'],
    ...s.points.map((p) => [p.id, p.name, p.x / 10, p.y / 10, p.w / 10, p.d / 10, p.h / 10, '通过']),
  ])
  add(b, '价格表', [
    ['代码', '名称', '规格 (m)', '材质', '单位', '单价（元）', '计价方式', '面积（㎡）'],
    ...a.map((p) => [p.priceCode, p.name, p.kind === 'checkin' ? p.unitSpec : p.spec || '—', p.material, p.unit,
      +p.price, p.pricingMode === 'area' ? '按面积' : '按件', p.area ?? '—']),
  ])
  return new Uint8Array(write(b))
}

const normName = (v) => String(v ?? '').replace(/[\s·\-_()（）【】]/g, '').toLowerCase()
const parseYuan = (v) => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN
  const cleaned = String(v ?? '').replace(/[¥￥,\s元/㎡个把张套组项]/g, '')
  return cleaned ? Number(cleaned) : NaN
}

export function parsePricebook(bytes, s) {
  const book = X.read(bytes, { type: 'array' })
  const sheetName =
    book.SheetNames.find((n) => /价格/.test(n)) ||
    book.SheetNames.find((n) => /报价/.test(n)) ||
    book.SheetNames[0]
  if (!sheetName) throw Error('Excel 中未找到工作表')
  const rows = X.utils.sheet_to_json(book.Sheets[sheetName], { header: 1, defval: '' })
  let headIdx = -1,
    codeCol = -1,
    nameCol = -1,
    priceCol = -1
  for (let i = 0; i < Math.min(8, rows.length); i++) {
    const row = rows[i].map((c) => String(c ?? '').trim())
    const pIdx = row.findIndex((c) => /单价|标准价|价格|price/i.test(c) && !/总价|合计|金额|小计/.test(c))
    if (pIdx < 0) continue
    headIdx = i
    priceCol = pIdx
    codeCol = row.findIndex((c) => /^(代码|编码|编号|点位|id|code|pricecode)$/i.test(c))
    nameCol = row.findIndex((c) => /名称|项目|物料|品名|name/i.test(c))
    if (codeCol < 0 && i === 0 && /· v[0-9a-f]{8}/i.test(row[0])) codeCol = 0
    break
  }
  if (headIdx < 0 || priceCol < 0) throw Error('未识别到「单价」列，请检查价格表表头')
  const byCode = new Map(),
    byId = new Map(),
    byName = new Map()
  for (const p of s.points) {
    byCode.set(String(p.priceCode).toLowerCase(), p)
    byId.set(String(p.id).toLowerCase(), p)
    byName.set(normName(p.name), p)
  }
  const updates = new Map()
  const matched = []
  let skipped = 0
  for (let i = headIdx + 1; i < rows.length; i++) {
    const row = rows[i]
    if (!row || row.every((c) => String(c ?? '').trim() === '')) continue
    const rawCode = codeCol >= 0 ? String(row[codeCol] ?? '').trim() : ''
    const rawName = nameCol >= 0 ? String(row[nameCol] ?? '').trim() : ''
    if (/^(搭建运输费|未税小计|税额|含税合计|合计|总计)$/.test(rawCode || rawName)) continue
    const yuan = parseYuan(row[priceCol])
    if (!Number.isFinite(yuan) || yuan < 0 || yuan > 1e6) continue
    let target =
      (rawCode && (byCode.get(rawCode.toLowerCase()) || byId.get(rawCode.toLowerCase()))) ||
      (rawName && byName.get(normName(rawName)))
    if (!target && rawName) {
      const q = normName(rawName)
      if (q.length >= 2)
        target = s.points.find((p) => {
          const pn = normName(p.name)
          return pn.includes(q) || q.includes(pn)
        })
    }
    if (!target) {
      skipped++
      continue
    }
    const cents = Math.round(yuan * 100)
    updates.set(target.priceCode, cents)
    matched.push({ id: target.id, name: target.name, priceCode: target.priceCode, cents })
  }
  if (!updates.size) throw Error(`在「${sheetName}」中未匹配到当前场地的物料单价`)
  return { sheetName, updates: Object.fromEntries(updates), matched, skipped }
}
