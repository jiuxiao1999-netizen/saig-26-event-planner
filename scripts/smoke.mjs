import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { unzipSync, strFromU8 } from 'fflate'
import * as X from 'xlsx'
import { readFileSync } from 'node:fs'

const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  })
  await context.setOffline(true)
  const page = await context.newPage()
  const errors = []
  const requests = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.error(err)
  })
  context.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith('file:') && !u.startsWith('data:') && !u.startsWith('blob:')) {
      requests.push(u.slice(0, 100))
    }
  })
  await page.goto(new URL('../dist/index.html', import.meta.url).href)
  page.setDefaultTimeout(8000)
  const click = (t) => page.getByRole('button', { name: t, exact: true }).click()
  const wait = () =>
    page.waitForFunction(() => !document.body.inert && document.querySelectorAll('.done').length === 4)

  async function snap(name) {
    await page.evaluate(async () => {
      await Promise.all([...document.images].map((img) => img.decode().catch(() => {})))
      window.scrollTo(0, 0)
      document.querySelector('aside').scrollTop = 0
    })
    assert(
      await page.evaluate(
        () =>
          document.documentElement.scrollWidth <= 1440 &&
          document.documentElement.scrollHeight <= 900 &&
          ['aside', '#chatLog', '#composer'].every((sel) => {
            const el = document.querySelector(sel)
            return el.scrollWidth <= el.clientWidth
          }) &&
          document.querySelector('.page').scrollWidth <= document.querySelector('.page').clientWidth,
      ),
      'horizontal overflow on ' + name,
    )
    const buf = await page.screenshot({ path: 'deliverables/screenshots/' + name + '.png' })
    assert.equal(buf.readUInt32BE(16), 2880)
    assert.equal(buf.readUInt32BE(20), 1800)
    console.log(name)
  }

  async function generate() {
    const start = Date.now()
    await click('生成方案')
    await wait()
    assert(Date.now() - start < 10000)
    console.log('generated', Date.now() - start)
  }

  // 1. 户外默认生成 + 2D 140 席校验
  await generate()
  assert.equal(await page.locator('svg [data-seat]').count(), 140)
  await snap('01_策展智能体4步生成流')

  // 2. 实时 3D 空间预览（140 席与 2D 精确一致）
  await click('实时 3D')
  await page.waitForFunction(() =>
    /140 席/.test(document.querySelector('#sceneInfo')?.textContent || ''),
  )
  await page.waitForTimeout(350)
  await snap('02_实时3D空间预览与点位联动')

  // 3. 效果图与水印红线 + 自定义上传不展示预置效果图
  await click('效果图')
  await page.waitForSelector('#snapshot img')
  await page.waitForFunction(() =>
    [...document.images].every((img) => img.complete && img.naturalWidth > 0),
  )
  await snap('03_商业效果图与示意水印红线')

  await page.locator('[data-photo="0"]').setInputFiles('assets/raw/venue1_before.jpg')
  await page.waitForFunction(() => {
    const imgs = [...document.images]
    const warn = document.querySelector('.photos .warning')?.textContent || ''
    return (
      imgs.length === 2 &&
      warn === '客户提供场地图 · 仅作场地示意' &&
      imgs.every((i) => i.naturalWidth > 0)
    )
  })
  await click('撤销修改')

  // 4. 策展方案书 + 三档对比 + 报价单
  await click('策展方案书')
  assert((await page.locator('article h3, article h4, article section').count()) >= 10)
  await click('三档对比')
  assert.equal(await page.locator('.tiers > div').count(), 3)

  await click('报价单')
  await snap('04_按价格表自动核算报价与大写')

  // 5. ZIP 成品包与 VERSION.txt 一致性
  const download = page.waitForEvent('download')
  await click('一键导出成品包')
  const zip = unzipSync(readFileSync(await (await download).path()))
  assert(zip['VERSION.txt'], 'missing VERSION.txt')
  assert(zip['plan.json'], 'missing plan.json')
  assert(zip['quote.xlsx'], 'missing quote.xlsx')
  assert(zip['proposal.html'], 'missing proposal.html')
  assert(zip['floorplan.svg'], 'missing floorplan.svg')
  const verTxt = strFromU8(zip['VERSION.txt'])
  const planJson = JSON.parse(strFromU8(zip['plan.json']))
  assert(verTxt.includes(planJson.planVersion), 'VERSION.txt mismatch')

  // 6. 室内会场 110 席 + 加宽 12 米 + 16 米安全拦截 + 调价联动
  await page.selectOption('#switch', '2')
  await generate()
  assert.equal(await page.locator('svg [data-seat]').count(), 110)
  await click('把主舞台加宽到12米')
  assert.equal(await page.inputValue('[data-field=w]'), '12')
  await snap('05_SAIG室内会场微调加宽12米联动')

  await page.fill('[data-field=w]', '16')
  await page.locator('[data-field=w]').press('Tab')
  assert.match(await page.innerText('#note'), /未应用|上限|越界|重叠|通道/)
  assert.equal(await page.inputValue('[data-field=w]'), '12')

  await click('物料清单')
  assert.match(await page.locator('tbody tr').first().innerText(), /36/)
  await click('报价单')
  assert(await page.isEnabled('[data-cmd=xlsx]'))
  const price = page.locator('[data-field=price]').first()
  await price.fill('145')
  await price.press('Tab')
  assert.match(await page.locator('.total').innerText(), /29,973\.20/)
  await click('重置价格表')
  assert.equal(await price.inputValue(), '135.00')
  await click('换6%含税报价')
  assert.equal(await page.locator('#tax').evaluate((a) => a.selectedIndex), 1)
  await page.locator('#fee').uncheck()
  await click('方案与点位图')
  await page.fill('[data-field=material]', '实木拼板')
  await page.locator('[data-field=material]').press('Tab')
  await click('物料清单')
  assert.equal(await page.locator('[data-field=material]').first().inputValue(), '实木拼板')

  // 7. 户外增棚 + 预算硬约束（不静默减座，弹出待确认授权卡）
  await page.selectOption('#switch', '1')
  await click('增加2个市集展棚')
  assert.equal(await page.locator('.points button').count(), 12)
  await click('撤销修改')
  await click('预算压到20000以内')
  assert.doesNotMatch(await page.innerText('#note'), /已在预算内/)
  assert.match(await page.innerText('#pending'), /待确认授权/)
  assert.equal(await page.locator('svg [data-seat]').count(), 140)

  // 8. 客户演示模式切换
  await click('客户演示模式')
  assert(await page.evaluate(() => document.body.classList.contains('client')))
  await click('设计师工作模式')
  assert(await page.evaluate(() => !document.body.classList.contains('client')))

  // 9. 自定义场地经表单缩放、异地生成与失败回滚。
  await page.fill('#brief', '武昌江滩草坪新品发布会，80人，舞台宽8米，4个展棚')
  await generate()
  const edit = async (field, value) => {
    const input = page.locator('[data-field=' + field + ']')
    await input.fill(String(value))
    await input.press('Tab')
  }
  for (const [w, h] of [
    [20, 14],
    [26, 18],
  ]) {
    await edit('W', w)
    await edit('H', h)
    assert.equal(await page.inputValue('[data-field=W]'), String(w))
    assert.equal(await page.inputValue('[data-field=H]'), String(h))
    assert.equal(await page.inputValue('[data-field=x]'), String((w - 8) / 2))
    assert.match(await page.innerText('.good'), /无越界碰撞/)
    assert.match(await page.innerText('.total'), /19,406\.90/)
    assert.equal(await page.locator('svg [data-seat]').count(), 80)
  }
  await edit('W', 10)
  assert.match(await page.innerText('#note'), /最小建议尺寸/)
  assert.equal(await page.inputValue('[data-field=W]'), '26')
  await page.click('.points [data-point=P08]')
  await edit('qty', 3)
  assert.equal(await page.inputValue('[data-field=w]'), '6')
  await edit('qty', 4)
  assert.equal(await page.inputValue('[data-field=qty]'), '3')
  await click('策展方案书')
  assert.doesNotMatch(await page.innerText('article'), /巴公房子/)
  await click('效果图')
  assert.equal(await page.locator('.photos h3').first().innerText(), '客户上传场地图（仅作场地示意）')

  // 10. 直接从成品包解码横竖图，核查像素、版本、底图比例。
  const versions = new Set()
  for (const [key, w, h, color] of [
    [0, 1600, 900, 'navy'],
    [0, 600, 1000, 'navy'],
    [2, 1000, 600, 'navy'],
    [2, 1000, 600, 'teal'],
  ]) {
    const data = await page.evaluate(
      ([w, h, color]) => {
        const c = document.createElement('canvas'),
          ctx = c.getContext('2d')
        c.width = w
        c.height = h
        ctx.fillStyle = color
        ctx.fillRect(0, 0, w, h)
        return c.toDataURL().split(',')[1]
      },
      [w, h, color],
    )
    await page.locator('[data-photo="' + key + '"]').setInputFiles({
      name: 'site.png',
      mimeType: 'image/png',
      buffer: Buffer.from(data, 'base64'),
    })
    await wait()
    assert.equal(await page.innerText('.warning'), '客户提供场地图 · 仅作场地示意')
    const downloading = page.waitForEvent('download')
    await click('一键导出成品包')
    const files = unzipSync(readFileSync(await (await downloading).path()))
    const id = strFromU8(files['VERSION.txt'])
    versions.add(id)
    assert.equal(JSON.parse(strFromU8(files['plan.json'])).planVersion, id)
    assert(
      strFromU8(files['proposal.html'])
        .match(/<footer>.*?<\/footer>/)[0]
        .includes(id),
    )
    assert(X.read(files['quote.xlsx'], { type: 'array' }).Sheets['报价单'].A1.v.includes(id))
    assert(!files['render-marked.jpg'])
    if (key === 2) {
      assert(strFromU8(files['floorplan.svg']).includes('preserveAspectRatio="xMidYMid meet"'))
      continue
    }
    const jpeg = Buffer.from(files['site-marked.jpg']).toString('base64')
    const mark = await page.evaluate(async (data) => {
      const img = new Image()
      img.src = 'data:image/jpeg;base64,' + data
      await img.decode()
      const c = document.createElement('canvas'),
        ctx = c.getContext('2d')
      const w = (c.width = img.width),
        h = (c.height = img.height)
      ctx.drawImage(img, 0, 0)
      const pixels = ctx.getImageData(0, 0, w, h).data
      let left = w,
        right = 0,
        top = h,
        bottom = 0,
        count = 0
      for (let i = 0; i < pixels.length; i += 4)
        if (pixels[i] > 200) {
          const x = (i / 4) % w,
            y = Math.floor(i / 4 / w)
          left = Math.min(left, x)
          right = Math.max(right, x)
          top = Math.min(top, y)
          bottom = Math.max(bottom, y)
          count++
        }
      return count > 1000 && left > 0 && right < w - 1 && top > h * 0.85 && bottom < h - 1
    }, jpeg)
    assert(mark, '上传图的像素水印缺失或触边')
  }
  assert.equal(versions.size, 4)
  console.log('20×14 / 26×18 reflow, rollback, landscape + portrait pixels, ZIP versions PASS')

  // 对话、粘贴/拖入、交换用途、移除和附件整轮撤销。
  await page.reload()
  const chat = page.locator('#chat')
  const latest = page.locator('#chatLog .assistant').last()
  await page.fill('#brief', '武昌江滩草坪新品发布会，20×14米，80人')
  await page.locator('#brief').press('Shift+Enter')
  assert.equal(await page.locator('.turn').count(), 0)
  await page.keyboard.insertText('舞台宽8米，4个展棚')
  await page.keyboard.press('Enter')
  await wait()
  assert.equal(await latest.locator('.module').count(), 5)
  assert.match(await latest.innerText(), /本地确定性语义引擎/)
  assert.match(await latest.innerText(), /已同步 80 席/)
  assert.match(await latest.innerText(), /19,406\.90/)
  assert.equal(await page.inputValue('[data-field=W]'), '20')
  assert.equal(await page.inputValue('[data-field=H]'), '14')
  const transfer = async (type) => {
    await page.evaluate(async (type) => {
      const dt = new DataTransfer()
      const canvas = document.createElement('canvas')
      canvas.width = 360
      canvas.height = 240
      const blob = await new Promise((resolve) => canvas.toBlob(resolve))
      dt.items.add(new File([blob], 'venue.png', { type: 'image/png' }))
      const el = document.querySelector('#chat')
      const init = { bubbles: true, cancelable: true }
      if (type === 'drop') {
        el.dispatchEvent(new DragEvent('dragover', { ...init, dataTransfer: dt }))
        el.dispatchEvent(new DragEvent(type, { ...init, dataTransfer: dt }))
      } else el.dispatchEvent(new ClipboardEvent(type, { ...init, clipboardData: dt }))
    }, type)
    await wait()
  }
  await transfer('paste')
  await click('作底图')
  assert.match(await page.innerText('#attachments'), /底图/)
  await click('移除')
  assert.equal(await page.locator('#attachments img').count(), 0)
  await transfer('drop')
  await click('作底图')
  await transfer('paste')
  assert.equal(await page.locator('#attachments img').count(), 2)
  await chat.fill('帮我把P01换成实木拼板')
  await chat.press('Enter')
  await wait()
  assert.equal(await page.inputValue('[data-field=material]'), '实木拼板')
  assert.match(await page.innerText('.good'), /待人工校准/)
  assert.match(await latest.innerText(), /挂载实拍图.*挂载底图/)
  assert.equal(await page.locator('#attachments img').count(), 0)
  await chat.fill('重画一张商业效果图')
  await chat.press('Enter')
  await wait()
  assert.match(await latest.innerText(), /离线 · 未调用生图/)
  await click('撤销修改')
  assert.doesNotMatch(await page.innerText('.good'), /待人工校准/)
  assert.notEqual(await page.inputValue('[data-field=material]'), '实木拼板')
  console.log('unified composer, Enter, Shift+Enter, attachment lifecycle, 5 modules and undo PASS')

  // 11. 全拦截本地桥，模拟服务端超时及恢复，不访问真实服务。
  const mock = await browser.newPage()
  mock.on('pageerror', (err) => errors.push(err.message))
  let attempts = 0,
    planBody,
    renderBody,
    release
  const fakeImage = await page.evaluate(() => {
    const c = document.createElement('canvas')
    c.width = 960
    c.height = 540
    const ctx = c.getContext('2d')
    ctx.fillStyle = 'navy'
    ctx.fillRect(0, 0, c.width, c.height)
    return c.toDataURL()
  })
  await mock.route('**/*', (route) => {
    const url = new URL(route.request().url())
    if (url.origin === 'http://127.0.0.1:8726') {
      if (url.pathname === '/')
        return route.fulfill({ path: 'dist/index.html', contentType: 'text/html' })
      if (url.pathname === '/api/health') return route.fulfill({ json: { ok: true } })
      if (url.pathname === '/api/ai-render') {
        renderBody = route.request().postDataJSON()
        return new Promise((resolve) => {
          release = () =>
            resolve(
              route.fulfill({ json: { ok: true, imageDataUrl: fakeImage, model: 'Nano Banana (agy)' } }),
            )
        })
      }
      if (url.pathname === '/api/ai-plan') {
        planBody = route.request().postDataJSON()
        if (attempts >= 2)
          return route.fulfill({
            json: {
              mode: 'modify',
              venue: 1,
              commands: ['舞台宽12米', '预算压到22000以内'],
              advice: '模拟多模态拆单',
              renderPrompt: '蓝色舞台全景',
            },
          })
        return route.fulfill(
          ++attempts === 1
            ? { status: 504, json: { reason: 'timeout' } }
            : { json: { mode: 'new', venue: 1, commands: [], advice: '模拟建议' } },
        )
      }
    }
    requests.push(url.href)
    return route.abort()
  })
  await mock.goto('http://127.0.0.1:8726/')
  await mock.waitForFunction(() => document.querySelector('#status').textContent.includes('已连线'))
  await mock.fill('#brief', '户外100人，舞台宽8米')
  await mock.click('[data-cmd=generate]')
  await mock.waitForFunction(() =>
    document.querySelector('#note').textContent.includes('已回退本地规划'),
  )
  assert.equal(await mock.innerText('#status'), '🟡 已回退本地离线引擎（AI 响应超时）')
  await mock.click('[data-cmd=generate]')
  await mock.waitForFunction(() => document.querySelector('#note').textContent.includes('模拟建议'))
  assert.match(await mock.innerText('#status'), /已连线/)
  assert.equal(attempts, 2)
  const fixture = {
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(fakeImage.split(',')[1], 'base64'),
  }
  for (const i of [0, 2]) {
    await mock.locator('[data-photo="' + i + '"]').setInputFiles(fixture)
    await mock.waitForFunction(() => !document.body.inert)
  }
  const packed = async () => {
    const download = mock.waitForEvent('download')
    await mock.click('[data-cmd=zip]')
    return unzipSync(readFileSync(await (await download).path()))
  }
  await mock.check('#autoRender')
  await mock.fill('#chat', '舞台稍微宽点，预算两万二')
  await mock.press('#chat', 'Enter')
  await mock.waitForFunction(() => !document.body.inert && !!document.querySelector('.drawingState'))
  const assistant = mock.locator('.assistant').last()
  assert.match(await assistant.innerText(), /Gemini 4 Hydrogen（实时多模态）/)
  assert.match(await assistant.innerText(), /已同步 100 席/)
  assert.equal(await mock.inputValue('[data-field=w]'), '12')
  assert(planBody.hasPhoto && planBody.photoDataUrl && planBody.floorplanDataUrl)
  assert.equal(planBody.currentStateSummary.points[0].width, 8)
  const beforeRender = await packed()
  assert(!beforeRender['render-marked.jpg'])
  assert.match(renderBody.layout3dDataUrl, /^data:image\/png;base64,/)
  const blueprint = Buffer.from(renderBody.layout3dDataUrl.split(',')[1], 'base64')
  assert.deepEqual([blueprint.readUInt32BE(16), blueprint.readUInt32BE(20)], [1280, 720])
  assert.equal(renderBody.sitePhotoDataUrl, planBody.photoDataUrl)
  assert.equal(renderBody.prompt, '蓝色舞台全景')
  release()
  await mock.waitForSelector('.art img')
  await mock.click('[data-cmd=tab2]')
  assert.equal(await mock.innerText('.warning'), '方案示意 · 非实景（AI生成）')
  assert.equal(await mock.getAttribute('.art img', 'src'), await mock.getAttribute('.photos img', 'src'))
  const afterRender = await packed()
  const version = strFromU8(afterRender['VERSION.txt'])
  assert.notEqual(version, strFromU8(beforeRender['VERSION.txt']))
  assert.equal(JSON.parse(strFromU8(afterRender['plan.json'])).planVersion, version)
  assert(strFromU8(afterRender['proposal.html']).includes('方案示意 · 非实景（AI生成）'))
  const marked = Buffer.from(afterRender['render-marked.jpg']).toString('base64')
  assert(
    await mock.evaluate(async (data) => {
      const img = new Image()
      img.src = 'data:image/jpeg;base64,' + data
      await img.decode()
      const c = document.createElement('canvas')
      const w = (c.width = img.width),
        h = (c.height = img.height)
      const ctx = c.getContext('2d')
      ctx.drawImage(img, 0, 0)
      function count(x, y, width, height, gold) {
        const a = ctx.getImageData(x, y, width, height).data
        let n = 0
        for (let i = 0; i < a.length; i += 4)
          if (a[i] > 190 && a[i + 1] > 150 && (gold ? a[i + 2] < 175 : a[i + 2] > 190)) n++
        return n
      }
      return (
        count(w / 2, 0, w / 2, h * 0.13, true) > 1000 && count(0, h * 0.95, w, h * 0.05, false) > 500
      )
    }, marked),
    'AI image missing gold or white pixel marks',
  )
  release = null
  const requested = mock.waitForRequest('**/api/ai-render')
  await mock.click('.photos [data-cmd=ai-render]')
  await requested
  await mock.click('[data-cmd="换6%含税报价"]')
  release()
  await mock.getByText(/旧版效果图未应用/).waitFor()
  assert(!(await packed())['render-marked.jpg'])
  console.log(
    'mock multimodal plan, nonblocking image, watermarked ZIP version, stale image rejection PASS',
  )
  await mock.close()
  console.log('mock AI 504 fallback and recovery PASS')

  assert.deepEqual(errors, [])
  assert.deepEqual(requests, [])
  console.log('offline 1440x900, 0 external requests, 0 errors, no overflow, all v3 smoke checks PASS')
} finally {
  await browser.close()
}
