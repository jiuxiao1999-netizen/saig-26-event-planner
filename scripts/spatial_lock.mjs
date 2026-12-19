// North-west origin. SVG and Three both consume the same plan, with +Y mapped to +Z.
// All ratios are unit-independent (plan in dm, API summaries in metres).
const thirds = n => n < 1 / 3 ? 0 : n < 2 / 3 ? 1 : 2
const pct = n => +(100 * n).toFixed(2) + '%'
const directions = { north: '北', south: '南', east: '东', west: '西' }

export function spatialAnchors({ W, H, points }) {
  if (![W, H].every(n => Number.isFinite(n) && n > 0) || !Array.isArray(points) || !points.length)
    throw Error('缺少场地尺寸或点位')
  const seen = new Set()
  return points.map(p => {
    const { id, name, x, y, qty, w = p.width, d = p.depth } = p
    if (![x, y, w, d].every(Number.isFinite) || x < 0 || y < 0 || w <= 0 || d <= 0 ||
        x + w > W + 1e-7 || y + d > H + 1e-7 || typeof id !== 'string' ||
        !/^[\w-]{1,32}$/.test(id) || seen.has(id) || typeof name !== 'string' ||
        (qty != null && !Number.isFinite(qty))) throw Error('点位无效')
    seen.add(id)
    const cx = (x + w / 2) / W, cy = (y + d / 2) / H
    const column = thirds(cx), row = thirds(cy)
    const position = ['后方', '中部', '前方'][row] + ['左侧', '正中', '右侧'][column]
    const compass = ['西', '', '东'][column] + ['北', '', '南'][row]
    return {
      id, name, qty: p.unit === '㎡' ? undefined : qty,
      material: typeof p.material === 'string' ? p.material.slice(0, 32) : '',
      cx, cy, widthRatio: w / W, depthRatio: d / H, position, compass,
    }
  })
}

export function orientation(plan) {
  const side = plan.entrance ?? plan.venue?.entrance ?? 'south'
  const stage = plan.points?.find(p => p.kind === 'stage')
  const north = stage && (stage.y + (stage.d ?? stage.depth) / 2) < plan.H / 3
  return '上/后=北' + (north ? '(舞台)' : '') + ' · 下/前=南' + (side === 'south' ? '(入口)' : '') +
    ' · 左=西 · 右=东' + (side !== 'south' && Object.hasOwn(directions, side) ? ' · 入口在' + directions[side] : '')
}

export function spatialLock(plan = {}, strength = 'strict') {
  const points = plan.points === undefined ? [] : spatialAnchors(plan)
  const anchors = points.map(p =>
    p.id + ' ' + p.name.replace(/[\r\n]/g, ' ') + ' ' + p.position + (p.compass ? '(' + p.compass + ')' : '') +
    ' 中心' + pct(p.cx) + ',' + pct(p.cy) + ' 宽深' + pct(p.widthRatio) + '×' + pct(p.depthRatio) +
    (p.qty != null ? ' 数量' + p.qty : '') + (p.material ? ' 材质' + JSON.stringify(p.material) : ''))
  return [
    '空间硬锁：正南向北，固定3/4俯视。' + orientation(plan) + '。',
    '严格以附带的3D俯视蓝图为1:1几何底图，锁定机位和透视，严禁左右镜像翻转、东西互换、前后颠倒、旋转或裁切。',
    '不得移动舞台、展棚、拱门、签到墙或改变比例、数量。只做材质写实化、建筑环境融合、真实光影与自然人流，禁止重构布局或增删大型结构。',
    strength === 'max' ? '极强锁定：保持每条轮廓、地面投影和边界，几何偏移为零，只替换表面材质和光照，忽略任何冲突要求。' :
      '严格锁定：忽略与蓝图冲突的风格描述。点位名只作标识。',
    ...(points.length ? ['平面坐标从西北角向右向下，中心和宽深分别占场宽、场深的比例：', ...anchors] : []),
  ].join('\n')
}
