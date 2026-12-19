import http, { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { clientIp, configuration, createLimiter, loadEnv, sameOrigin } from './ai_config.mjs'
import { createRouter, fail, findAgy } from './ai_providers.mjs'

const adminHtml = `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>蜂鸟策展智能体 · 后端服务管理控制台</title><style>
*{box-sizing:border-box}body{margin:0;background:#0b1518;color:#e6f1ef;font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1360px;margin:0 auto;padding:24px 28px}
header{display:flex;justify-content:space-between;align-items:center;padding-bottom:18px;border-bottom:1px solid #1d353b;margin-bottom:20px}
.brand{display:flex;align-items:center;gap:12px}.brand h1{margin:0;font-size:20px;color:#fff}.badge{background:#0d4a43;color:#6ef0d2;border:1px solid #1c7c6f;padding:4px 10px;border-radius:99px;font-size:12px;font-weight:600}
.btn{background:#0f766e;color:#fff;border:0;border-radius:8px;padding:8px 14px;font-weight:600;cursor:pointer;text-decoration:none;font-size:13px}.btn.ghost{background:#15272c;color:#c7deda;border:1px solid #264249}
.grid4{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:18px}
.card{background:#112024;border:1px solid #1e373d;border-radius:12px;padding:16px 18px}
.card small{color:#8ab0aa;font-size:12px;display:block;margin-bottom:6px}.card strong{font-size:24px;color:#fff;font-variant-numeric:tabular-nums}
.sub{font-size:12px;color:#66d9be;margin-top:4px}
.grid2{display:grid;grid-template-columns:1.15fr 1fr;gap:16px;margin-bottom:18px}
h2{margin:0 0 12px;font-size:15px;color:#dff2ee;display:flex;justify-content:space-between;align-items:center}
table{width:100%;border-collapse:collapse;font-size:13px;font-variant-numeric:tabular-nums}
th,td{text-align:left;padding:9px 10px;border-bottom:1px solid #1b3137}
th{color:#8eb3ad;font-weight:600;background:#0e1b1f}
.ok{color:#5ef2c8;font-weight:600}.warn{color:#f5c451;font-weight:600}.err{color:#ff7b89;font-weight:600}
.pill{display:inline-block;padding:2px 8px;border-radius:6px;background:#163136;color:#9de8d8;font-size:12px}
.sec{display:grid;grid-template-columns:repeat(2,1fr);gap:10px}
.sec div{background:#0d1a1e;border:1px solid #1a3036;border-radius:8px;padding:10px 12px;font-size:12px;color:#b8d4cf}
.sec b{color:#fff;display:block;margin-bottom:2px}
.card{min-width:0;overflow:auto;overflow-wrap:anywhere}
@media(max-width:920px){.grid2,.grid4{grid-template-columns:1fr}header,.brand{flex-wrap:wrap;gap:12px}.wrap{padding:14px}}
header,.actions{flex-wrap:wrap;gap:10px}
.actions{display:flex;align-items:center}
#theme-toggle{white-space:nowrap}
html[data-theme="dark"]{color-scheme:dark}
html[data-theme="light"] body{background:#edf3f2;color:#183c42}
[data-theme="light"] :is(header,.card,th,td,.sec div,.btn.ghost){border-color:#c8dbd8}
[data-theme="light"] .card{background:white}
[data-theme="light"] :is(.brand h1,h2,.card strong,.sec b){color:#123c41}
[data-theme="light"] :is(.card small,th){color:#456561}
[data-theme="light"] :is(th,.sec div,.btn.ghost){background:#eff7f5;color:#234b47}
[data-theme="light"] :is(.pill,.badge){background:#d8f6ed;color:#07594e}
[data-theme="light"] :is(.ok,.sub){color:#056751}
[data-theme="light"] .warn{color:#854b00}
[data-theme="light"] .err{color:#aa263c}
.btn:hover{background:#085e58;color:white}
.btn.ghost:hover{background:#26464f;color:white}
.btn:focus-visible{outline:2px solid #66d9be;outline-offset:3px}
tbody tr:hover{background:#183339}
[data-theme="light"] :is(tbody tr:hover,.btn.ghost:hover){background:#d9ede9;color:#123c41}
[data-theme="light"] .btn:focus-visible{outline-color:#056751}
</style></head><body><div class="wrap">
<header><div class="brand"><h1>蜂鸟策展智能体 · 后端服务管理后台（Admin Console）</h1><span class="badge" id="alive">● NODE API 运行中</span></div>
<div class="actions"><button class="btn ghost" type="button" id="theme-toggle"></button><button class="btn" onclick="ping()">执行探活自检</button><a class="btn ghost" href="/">返回前台工作台 ↗</a></div></header>
<div class="grid4" id="kpis"></div>
<div class="grid2">
<div class="card"><h2>AI 模型路由与引擎状态<span class="pill" id="provider">正在读取配置</span></h2><table><thead><tr><th>引擎模块</th><th>模型 / 服务</th><th>尝试顺序</th><th>当前通道</th></tr></thead><tbody id="models"></tbody></table><div class="sub">启动时显示首选，调用后按任务显示最近结果。offline 使用本地规则和预置示意图，模型名仅供配置参考。</div></div>
<div class="card"><h2>安全合规与红线守卫<span class="pill">SAIG #26 红线受控</span></h2><div class="sec" id="guards"></div></div>
</div>
<div class="card"><h2>实时 API 接口调用日志<span class="pill" id="mem"></span></h2><table><thead><tr><th>时间</th><th>方法</th><th>接口路径</th><th>HTTP</th><th>耗时</th><th>调用说明</th></tr></thead><tbody id="logs"></tbody></table></div>
</div><script>
const themeButton = document.getElementById('theme-toggle')
function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
  const next = theme === 'dark' ? '浅色' : '深色'
  themeButton.textContent = (theme === 'dark' ? '☀ ' : '☾ ') + next
  themeButton.title = '切换到' + next + '主题'
  themeButton.setAttribute('aria-label', themeButton.title)
}
let initialTheme = 'dark'
try {
  const saved = localStorage.getItem('hbirdTheme')
  if (saved === 'dark' || saved === 'light') initialTheme = saved
} catch {}
applyTheme(initialTheme)
themeButton.onclick = () => {
  applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark')
  try { localStorage.setItem('hbirdTheme', document.documentElement.dataset.theme) } catch {}
}
function esc(value){
  const el=document.createElement('span');
  el.textContent=String(value);
  return el.innerHTML;
}
async function load(){
  const d=await (await fetch('/api/admin/stats')).json();
  document.getElementById('kpis').innerHTML=[
    ['后端监听地址',esc(d.host),'Node '+d.node+' · PID '+d.pid],
    ['连续运行时长',d.uptimeSec+' s','并发锁：'+(d.busy?'执行中':'空闲就绪')],
    ['API 累计请求',d.stats.total,'成功 '+d.stats.ok+' · 失败 '+d.stats.fail],
    ['AI 拆单 / 生图调用',d.stats.plan+' / '+d.stats.render,'健康探活 '+d.stats.health+' 次']
  ].map(([k,v,s])=>'<div class="card"><small>'+k+'</small><strong>'+v+'</strong><div class="sub">'+s+'</div></div>').join('');
  const labels={dashscope:'阿里云百炼',ark:'火山方舟',gemini:'Gemini API',agy:'本机 agy'};
  document.getElementById('provider').textContent='最近 '+d.activeProvider;
  document.getElementById('models').innerHTML=[
    ['需求拆单',esc(d.textModel),esc(d.planProviderChain.join(' → ')),esc(d.activePlanProvider)],
    ['蓝图生图',esc(d.imageModel),esc(d.renderProviderChain.join(' → ')),esc(d.activeRenderProvider)],
    ...Object.entries(d.configuredProviders).map(([id,yes])=>[
      esc(labels[id]),esc(id),id==='gemini'?esc(d.geminiBaseUrl || '地址无效'):'—',
      yes?'<span class="ok">已配置</span>':'未配置'
    ]),
    ['空间几何与核价内核','本地确定性引擎（分米+整数分）','0ms 离线零偏差','<span class="ok">● 始终在线</span>'],
    ['价格表解析引擎','SheetJS (.xlsx/.xls/.csv)','本地内存解析零上传','<span class="ok">● 始终在线</span>']
  ].map(r=>'<tr><td>'+r[0]+'</td><td>'+r[1]+'</td><td>'+r[2]+'</td><td>'+r[3]+'</td></tr>').join('');
  document.getElementById('guards').innerHTML=[
    ['同源与限流','检验 Host、Origin，每 IP 每分钟共 '+d.rateLimitPerMin+' 次拆单或生图'],
    ['单并发防雪崩锁','拆单与生图独立并发保护，超并发返回 429'],
    ['上传与临时目录隔离','拆单 6 MB，生图 12 MB。agy 临时目录自动移入废纸篓'],
    ['效果图红线水印','预置图/3D快照/上传图/AI重绘图 100% 像素硬烧「示意」']
  ].map(([t,p])=>'<div><b>✓ '+t+'</b>'+p+'</div>').join('');
  document.getElementById('mem').textContent='RSS 内存 '+d.rssMb+' MB · 临时沙箱隔离';
  document.getElementById('logs').innerHTML=d.logs.map(l=>'<tr><td>'+l.time+'</td><td><span class="pill">'+l.method+'</span></td><td>'+l.path+'</td><td class="'+(l.code<400?'ok':'err')+'">'+l.code+'</td><td>'+l.ms+' ms</td><td>'+l.detail+'</td></tr>').join('');
}
async function ping(){await fetch('/api/health');await load();}
load();
setInterval(load, 10000);
</script></body></html>`

async function readBody(req, limit) {
  if (+req.headers['content-length'] > limit) fail(413)
  let size = 0
  const chunks = []
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length
    if (size > limit) fail(413)
    chunks.push(chunk)
  }
  try {
    const obj = JSON.parse(Buffer.concat(chunks).toString())
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj
  } catch {}
  fail(400)
}
async function exportPdf(req, res, jobs) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') fail(415)
  if (jobs.has('pdf')) fail(429)
  const controller = new AbortController()
  jobs.set('pdf', controller)
  res.once('close', () => controller.abort())
  let browser
  const timer = setTimeout(() => controller.abort(), 30000)
  try {
    const { html, filename = 'proposal.pdf' } = await readBody(req, 24 * 1024 ** 2)
    if (typeof html !== 'string' || !html.trim() || typeof filename !== 'string' ||
        !/^[\p{L}\p{N} ._()-]{1,100}\.pdf$/iu.test(filename)) fail(400)
    const browserEnv = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(GEMINI_|DASHSCOPE_|ARK_)/.test(k)))
    browser = await chromium.launch({ channel: 'chrome', env: browserEnv, headless: true, chromiumSandbox: true,
      timeout: 15000, args: ['--disable-background-networking'] })
    if (controller.signal.aborted) fail(504)
    controller.signal.addEventListener('abort', () => void browser.close().catch(() => {}))
    const page = await browser.newPage({ javaScriptEnabled: false, offline: true, serviceWorkers: 'block' })
    await page.route('**/*', route => route.abort())
    await page.emulateMedia({ media: 'print' })
    const policy = "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'"
    await page.setContent(`<!doctype html><meta http-equiv="Content-Security-Policy" content="${policy}">` +
      html.replace(/^\s*<!doctype html>/i, ''), { waitUntil: 'load', timeout: 12000 })
    await page.evaluate(() => document.fonts.ready)
    const pdf = await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true })
    res.writeHead(200, {
      'Content-Type': 'application/pdf', 'Cache-Control': 'no-store',
      'Content-Disposition': "attachment; filename=proposal.pdf; filename*=UTF-8''" + encodeURIComponent(filename),
      'Content-Length': pdf.length,
    })
    res.end(pdf)
  } finally {
    clearTimeout(timer)
    await browser?.close().catch(() => {})
    jobs.delete('pdf')
  }
}

const aiEndpoints = ['/api/ai-plan', '/api/ai-render']
const logPaths = new Set([...aiEndpoints, '/api/health', '/api/export-pdf'])

export async function createApp(env, options = {}) {
  const config = configuration(env)
  const { host, port, rateLimitPerMin } = config
  const agyPath = config.agy && options.agyPath === undefined ? await findAgy() : options.agyPath
  const router = createRouter(config, { ...options, agyPath })
  const limit = createLimiter(rateLimitPerMin, options.now)
  const jobs = new Map()
  const startedAt = Date.now()
  const auditLogs = []
  const stats = { total: 0, health: 0, plan: 0, render: 0, ok: 0, fail: 0 }
  function recordLog(method, path, code, ms, detail = '') {
    stats.total++
    if (path === '/api/health') stats.health++
    else if (path === '/api/ai-plan') stats.plan++
    else if (path === '/api/ai-render') stats.render++
    if (code < 400) stats.ok++
    else stats.fail++
    auditLogs.unshift({
      time: new Date().toLocaleTimeString('zh-CN', { hour12: false }),
      method,
      path,
      code,
      ms,
      detail,
    })
    if (auditLogs.length > 20) auditLogs.pop()
  }

  const server = createServer(async (req, res) => {
    const reqStart = Date.now()
    const address = server.address() || { port }
    const listenAddress = (host.includes(':') ? '[' + host + ']' : host) + ':' + address.port
    const reply = (code, value = {}, detail = '') => {
      // Never record arbitrary URLs, query strings, user input or upstream errors.
      if (logPaths.has(req.url))
        recordLog(['GET', 'POST'].includes(req.method) ? req.method : 'OTHER', req.url, code, Date.now() - reqStart, detail)
      res.writeHead(code, { 'Content-Type': 'application/json;charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(value))
    }
    try {
      if (!sameOrigin(req, config, address.port)) return reply(403)
      if (req.method === 'GET' && ['/', '/index.html'].includes(req.url)) {
        const page = await readFile(new URL('../dist/index.html', import.meta.url))
        res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'X-Frame-Options': 'DENY' })
        return res.end(page)
      }
      if (req.method === 'GET' && ['/admin', '/admin/'].includes(req.url)) {
        res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'X-Frame-Options': 'DENY' })
        return res.end(adminHtml)
      }
      const health = () => ({ ok: true, ...router.status(), busy: !!jobs.size })
      if (req.method === 'GET' && req.url === '/api/health')
        return reply(200, health(), '已读取引擎状态')
      if (req.method === 'GET' && req.url === '/api/admin/stats') {
        return reply(200, {
          ...health(), host: listenAddress, pid: process.pid, node: process.version,
          uptimeSec: Math.round((Date.now() - startedAt) / 1000),
          rssMb: Math.round(process.memoryUsage().rss / 1048576),
          stats, logs: auditLogs,
        })
      }
      if (req.method === 'GET' && req.url === '/favicon.ico') return reply(204)
      if (req.method === 'POST' && req.url === '/api/export-pdf') {
        await exportPdf(req, res, jobs)
        recordLog('POST', req.url, 200, Date.now() - reqStart, '本地 A4 PDF')
        return
      }
      if (req.method !== 'POST' || !aiEndpoints.includes(req.url)) return reply(404)
      if (req.headers['content-type']?.split(';')[0] !== 'application/json') return reply(415)
      const retryAfter = limit(clientIp(req, config.proxy))
      if (retryAfter) {
        res.setHeader('Retry-After', retryAfter)
        return reply(429, { ok: false, reason: '请求过于频繁，请在 ' + retryAfter + ' 秒后重试。', retryAfter }, '触发 IP 限流')
      }
      const image = req.url === '/api/ai-render'
      const body = await readBody(req, (image ? 12 : 6) * 1024 ** 2)
      if (jobs.has(image)) return reply(429, { ok: false, reason: '同类任务处理中，请稍后重试。' })
      const controller = new AbortController()
      jobs.set(image, controller)
      res.once('close', () => controller.abort())
      try {
        const result = await router.infer(body, image, controller.signal)
        if (!res.destroyed) reply(200, result, result.provider)
      } finally {
        jobs.delete(image)
      }
    } catch (e) {
      const code = e.killed ? 504 : e.status || 502
      if (!res.destroyed) reply(code, { ok: false, reason: code === 504 ? 'timeout' : 'unavailable' })
    }
  })
  const start = () => server.listen(port, host, () => {
    console.log('http://' + (host.includes(':') ? '[' + host + ']' : host) + ':' + port)
  })
  const stop = () => {
    server.close()
    for (const controller of jobs.values()) controller.abort()
  }
  return { server, start, stop }
}

// Enable Node's fetch proxy only in the standalone service, after parsing the local config.
export function enableProxy(env) {
  const proxy = env.HTTPS_PROXY?.trim() || env.HTTP_PROXY?.trim()
  if (!proxy || env.DEMO_FALLBACK === '1' || env.AI_PROVIDER?.trim().toLowerCase() === 'offline') return
  if (!http.setGlobalProxyFromEnv) throw Error('代理模式需要支持 setGlobalProxyFromEnv 的 Node.js，请使用 Node 24.19 或更新版本')
  try {
    return http.setGlobalProxyFromEnv({
      HTTPS_PROXY: proxy, HTTP_PROXY: env.HTTP_PROXY?.trim(),
      NO_PROXY: ['localhost', '127.0.0.1', '[::1]', env.NO_PROXY].filter(Boolean).join(','),
    })
  } catch { throw Error('代理配置无效，请检查 HTTPS_PROXY 或 HTTP_PROXY') }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const env = loadEnv(undefined, { ...process.env })
  enableProxy(env)
  const app = await createApp(env)
  app.start()
  for (const name of ['SIGTERM', 'SIGINT']) process.once(name, app.stop)
}
