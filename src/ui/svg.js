import { lanes } from '../core/venues.js'
import { errors, computeSeatingLayout } from '../core/geometry.js'
export const esc = (x) =>
  String(x)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
export const badge = '✓ 全部点位在场地边界内 · 与平面图 100% 对齐'
export function tentUnits(p) {
  return Array.from({ length: p.qty }, (_, i) => ({
    x: p.x + (p.w > 30 ? 30 * i : 0),
    y: p.y + (p.w > 30 ? 0 : 30 * i),
    w: 30,
    d: 30,
  }))
}
export function entrance(s) {
  const { W, H } = s
  return {
    south: [W / 2, H - (s.v === 1 ? 15 : 7), 0],
    north: [W / 2, 7, 180],
    west: [7, H / 2, 90],
    east: [W - 7, H / 2, -90],
  }[s.venue.entrance]
}
export function svg(s, selected) {
  const W = s.W * 10,
    H = s.H * 10,
    e = errors(s).join()
  const rect = (p) =>
    `x="${p.x * 10}" y="${p.y * 10}" width="${Math.max(0, p.w * 10)}" height="${Math.max(0, p.d * 10)}"`
  const label = (x, y, t, size = 34, color = 'white') =>
    `<text x="${x}" y="${y}" font-size="${size}" fill="${color}" text-anchor="middle" dominant-baseline="central" font-weight="600">${esc(t)}</text>`
  let body = ''
  for (let i = 0; i <= W; i += 100)
    body += `<path d="M${i} 0v${H}" stroke-width="${i % 500 ? 1.5 : 3}"/>`
  for (let i = 0; i <= H; i += 100)
    body += `<path d="M0 ${i}h${W}" stroke-width="${i % 500 ? 1.5 : 3}"/>`
  body = `<g stroke="#c6d8d9">${body}</g>`
  const { customFloorplanDataUrl: url, floorplanOverlay: o } = s.venue
  if (url)
    body =
      `<defs><clipPath id="floor"><rect width="${W}" height="${H}"/></clipPath></defs><g clip-path="url(#floor)"><image data-layer="floorplan" href="${esc(url)}" opacity="${o.opacity}" transform="translate(${o.offsetX * 10},${o.offsetY * 10}) scale(${o.scale}) rotate(${o.rotation})" width="${W}" height="${H}" preserveAspectRatio="xMidYMid meet"/></g>` +
      body
  for (const p of lanes(s))
    body += `<rect ${rect(p)} fill="#d8f3e9" fill-opacity=".7" stroke="#329c80" stroke-width="4" stroke-dasharray="16 10"/>`
  body += label(
    W / 2,
    (lanes(s)[0].y + lanes(s)[0].d / 2) * 10,
    '←　安全通道　' + (s.v === 1 ? '2' : '1') + ' m　→',
    36,
    '#157362',
  )
  const r = s.reserve
  body +=
    `<rect ${rect(r)} fill="#fff4cf" stroke="#c39948" stroke-width="4" stroke-dasharray="14 10"/>` +
    label((r.x + r.w / 2) * 10, (r.y + r.d / 2) * 10, r.id + ' 预留', 35, '#946728')
  for (const [i, p] of s.points.entries()) {
    const x = p.x * 10,
      y = p.y * 10,
      w = p.w * 10,
      h = p.d * 10,
      c = x + w / 2,
      b = y + h / 2
    const color = e.includes(p.id)
      ? '#ca4343'
      : i === 0
        ? '#075459'
        : p.unit === '把'
          ? '#337a97'
          : p.unit === '个'
            ? '#bc6b3c'
            : p.name.includes('签到')
              ? '#8465a9'
              : '#487074'
    body += `<g data-point="${p.id}" style="cursor:pointer"><title>${p.id} ${esc(p.name + ' · ' + p.material)}</title><rect ${rect(p)} fill="${color}" stroke="${selected === p.id ? '#ffb43c' : 'white'}" stroke-width="${selected === p.id ? 10 : 4}" rx="9"/>`
    if (p.kind === 'seating') {
      const layout = computeSeatingLayout(p)
      for (const seat of layout.seats)
        body += `<rect data-seat="1" x="${seat.x * 10}" y="${seat.y * 10}" width="50" height="50" rx="7" fill="#cae8f3"/>`
      body += label(c, y - 32, p.id + ' · ' + (layout.ok ? p.qty + ' 席' : '容量不足'), 34, color)
    } else if (i === 0) {
      body +=
        label(c, b - 31, p.id + '　主舞台', Math.min(56, w / 8)) +
        label(c, b + 45, p.w / 10 + ' × ' + p.d / 10 + ' m', 40, '#a6e7d9')
    } else if (p.kind === 'tent') {
      for (const [i, t] of tentUnits(p).entries()) {
        const a = t.x * 10,
          b = t.y * 10
        body += `<rect data-tent="1" ${rect(t)} fill="none" stroke="#fff7df" stroke-width="6"/><path d="M${a} ${b}l300 300m0 -300l-300 300" stroke="#e69e6e" stroke-width="5"/>`
        body +=
          label(a + 150, b + 83, p.id + ' · ' + (i + 1), 34) + label(a + 150, b + 153, '3×3 m', 37)
        if (!i) body += label(a + 150, b + 231, '整排 ' + p.w / 10 + '×' + p.d / 10 + ' m', 30)
      }
    } else
      body += label(
        c,
        b,
        p.id + (w > 380 ? ' ' + p.name.split('（')[0] : ''),
        Math.min(36, h * 0.72, w / 2.5),
      )
    body += '</g>'
  }
  const [ax, ay, angle] = entrance(s)
  body += `<g pointer-events="none" transform="translate(${ax * 10} ${ay * 10}) rotate(${angle})"><path d="M0 -55L-45 -4H-16V49H16V-4H45Z" stroke="white" stroke-width="6" fill="#01866e"/></g>`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" style="background:#f6fafa;font-family:PingFang SC,sans-serif">${body}</svg>`
}
