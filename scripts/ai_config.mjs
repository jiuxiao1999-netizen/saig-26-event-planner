import { readFileSync } from 'node:fs'
import { isIP, SocketAddress } from 'node:net'

// Only parse this application's settings. Never expand shell or replace an existing value.
export function loadEnv(file = new URL('../.env', import.meta.url), env = process.env) {
  let source
  try { source = readFileSync(file, 'utf8') }
  catch (e) { if (e.code === 'ENOENT') return env; throw Error('无法读取本地配置') }
  return parseEnv(source, env)
}

export function parseEnv(source, env) {
  for (const line of source.split(/\r?\n/)) {
    const m = /^(?:export\s+)?([A-Z][A-Z_0-9]*)\s*=\s*(.*)$/.exec(line.trim())
    if (!m || Object.hasOwn(env, m[1]) || !/^(?:AI_|GEMINI_|DASHSCOPE_|ARK_|HTTPS?_PROXY$|NO_PROXY$|HOST$|PORT$|PUBLIC_HOST$|TRUST_PROXY_IP$|DEMO_FALLBACK$)/.test(m[1])) continue
    const quoted = /^(["'])(.*?)\1\s*(?:#.*)?$/.exec(m[2])
    if (!quoted && /^["']/.test(m[2])) continue
    env[m[1]] = quoted ? quoted[2] : m[2].split('#')[0].trim()
  }
  return env
}

function positive(value, fallback, maximum) {
  const n = Number(value)
  return Number.isInteger(n) && n > 0 && n <= maximum ? n : fallback
}

function serviceBase(value) {
  try {
    const url = new URL(value)
    if (url.username || url.password || url.search || url.hash) return null
    if (url.protocol === 'https:' || (url.protocol === 'http:' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))) return url
  } catch {}
  return null
}

// Do not display a credential or a partial credential echoed by a relay.
export function containsCredential(value, key) {
  if (!key) return false
  const text = value.toLowerCase(), secret = key.toLowerCase()
  if (text.includes(secret)) return true
  // Treat an echoed middle fragment just like a masked prefix/suffix.
  if (secret.length >= 16) {
    for (let i = 0; i <= secret.length - 8; i++)
      if (text.includes(secret.slice(i, i + 8))) return true
  }
  return false
}

const defaultText = ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-flash-latest']
const defaultImages = ['gemini-nano-banana-3', 'gemini-nano-banana-2.1', 'gemini-3-pro-image', 'gemini-3.1-flash-image']

function providerOrder(override, mode, allowLocal) {
  const choice = override?.trim().toLowerCase() || mode
  if (mode === 'offline' || choice === 'offline') return ['offline']
  if (['agy', 'local-agy'].includes(choice)) return ['agy', 'offline']
  const order = ['gemini', 'dashscope', 'ark']
  if (choice !== 'auto' && !order.includes(choice)) return ['offline']
  // A task preference reorders auto routing. A legacy global pin restricts cloud access.
  const cloud = choice === 'auto' ? order :
    override?.trim() ? [choice, ...order.filter(id => id !== choice)] : [choice]
  return [...cloud, ...(allowLocal ? ['agy'] : []), 'offline']
}

export function configuration(env) {
  function credential(raw) {
    const value = raw?.trim()
    return value && !/^your_\w+_api_key_here$/i.test(value) ? value : ''
  }
  const key = credential(env.GEMINI_API_KEY)
  const dashKey = credential(env.DASHSCOPE_API_KEY)
  const arkKey = credential(env.ARK_API_KEY)
  const clean = value => ![key, dashKey, arkKey].some(k => containsCredential(value, k))
  function endpoint(value, fallback) {
    const url = serviceBase(value?.trim() || fallback)
    return url && clean(url.href) ? url : null
  }
  const model = name => /^[\w.-]{1,128}$/.test(name) && clean(name)
  function textModel(value, fallback) {
    const name = value?.trim() || ''
    return model(name) ? name : fallback
  }
  function models(value, fallback) {
    const names = (value || '').split(',').map(s => s.trim()).filter(model)
    return names.length ? [...new Set(names)] : fallback
  }
  const textModels = models(env.GEMINI_TEXT_MODEL, defaultText)
  if (textModels.length === 1 && textModels[0] === defaultText[0]) textModels.push(...defaultText.slice(1))
  const strength = Number(env.DASHSCOPE_IMAGE_EDIT_STRENGTH?.trim() || '0.9')
  const mode = env.DEMO_FALLBACK === '1' ? 'offline' : env.AI_PROVIDER?.trim().toLowerCase() || 'auto'
  const allowLocal = !/^(?:0|false|no)$/i.test(env.AI_ALLOW_AGY_FALLBACK?.trim() || '')
  const planOrder = providerOrder(env.AI_PLAN_PROVIDER, mode, allowLocal)
  const renderOrder = providerOrder(env.AI_RENDER_PROVIDER, mode, allowLocal)
  const host = env.HOST?.trim() || '127.0.0.1'
  const publicHost = env.PUBLIC_HOST?.trim().toLowerCase() || ''
  if (!/^[\w.:-]+$/.test(host) || !clean(host) || !clean(publicHost)) throw Error('监听地址无效')
  return {
    host, port: positive(env.PORT, 8726, 65535), publicHost,
    proxy: env.TRUST_PROXY_IP?.trim() ?? '127.0.0.1',
    rateLimitPerMin: positive(env.AI_RATE_LIMIT_PER_MIN, 12, 10000),
    mode, key, clean, planOrder, renderOrder,
    base: endpoint(env.GEMINI_BASE_URL, 'https://generativelanguage.googleapis.com'),
    textModel: textModels[0], textModels,
    imageModels: models(env.GEMINI_IMAGE_MODEL, defaultImages),
    dashscope: {
      key: dashKey,
      base: endpoint(env.DASHSCOPE_BASE_URL, 'https://dashscope.aliyuncs.com/compatible-mode/v1'),
      imageBase: endpoint(env.DASHSCOPE_IMAGE_BASE_URL, 'https://dashscope.aliyuncs.com'),
      textModel: textModel(env.DASHSCOPE_TEXT_MODEL, 'qwen-vl-max'),
      imageModels: models(env.DASHSCOPE_IMAGE_MODEL, ['qwen-image-edit']),
      strength: strength >= 0 && strength <= 1 ? strength : 0.9,
    },
    ark: {
      key: arkKey,
      base: endpoint(env.ARK_BASE_URL, 'https://ark.cn-beijing.volces.com/api/v3'),
      textModel: textModel(env.ARK_TEXT_MODEL, 'doubao-seed-1-6-vision-250815'),
      imageModels: models(env.ARK_IMAGE_MODEL, ['doubao-seedream-4-5-251128']),
    },
    agy: planOrder.includes('agy') || renderOrder.includes('agy'),
  }
}

function normalizeIp(value) {
  if (isIP(value) === 4) return value
  if (isIP(value) !== 6) return ''
  return new SocketAddress({ address: value, family: 'ipv6' }).address.replace(/^::ffff:/, '')
}

export function clientIp(req, proxy) {
  const peer = normalizeIp(req.socket.remoteAddress)
  // The proxy must overwrite XFF or append the immediate client's address on the right.
  if (peer && peer === normalizeIp(proxy)) {
    const forwarded = req.headers['x-forwarded-for']?.split(',').at(-1).trim()
    return normalizeIp(forwarded) || peer
  }
  return peer
}

export function createLimiter(limit, now = Date.now) {
  const clients = new Map()
  let sweep = 0
  return ip => {
    const t = now(), cutoff = t - 60000
    if (t >= sweep) {
      for (const [key, times] of clients) if (times.at(-1) <= cutoff) clients.delete(key)
      sweep = t + 10000
    }
    const times = clients.get(ip) || []
    while (times.length && times[0] <= cutoff) times.shift()
    if (times.length >= limit) return Math.ceil((times[0] - cutoff) / 1000)
    if (!times.length && !clients.has(ip) && clients.size >= 10000) return 10
    times.push(t)
    clients.set(ip, times)
    return 0
  }
}

export function sameOrigin(req, config, port) {
  const host = req.headers.host?.toLowerCase()
  if (!host || !/^(?:[\w.-]+|\[[\da-f:]+\])(?::\d{1,5})?$/.test(host)) return false
  const bind = config.host.toLowerCase()
  const wildcard = bind === '0.0.0.0' || bind === '::'
  if (config.publicHost) {
    if (host !== config.publicHost) return false
  } else if (!wildcard) {
    const name = isIP(bind) === 6 ? '[' + bind + ']' : bind
    const suffix = port === 80 ? '' : ':' + port
    if (host !== name + suffix && !(bind === '127.0.0.1' && host === 'localhost' + suffix)) return false
  }
  const origin = req.headers.origin
  return (req.method === 'GET' || req.headers['sec-fetch-site'] !== 'cross-site') &&
    (!origin || origin === 'http://' + host || origin === 'https://' + host)
}
