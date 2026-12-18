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
    ['编号', '名称', '宽 × 深 × 高 (m)', '材质', '数量', '单位', '单件规格'],
    ...a.map((p) => [p.id, p.name, p.spec || '—', p.material, p.qty, p.unit, p.unitSpec || p.unit]),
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
