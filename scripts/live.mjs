import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage()
  await page.goto('http://127.0.0.1:8726')
  await page.getByText(/真 AI 实时引擎已连线/).waitFor({ timeout: 4000 })
  async function run() {
    await page.fill('#brief', 'SAIG 室内开发者交流会，80人，舞台宽10米')
    await page.click('[data-cmd=generate]')
    await page.waitForFunction(
      () => !document.body.inert && document.querySelectorAll('.done').length === 4,
    )
    assert.equal(await page.inputValue('[data-field=w]'), '10')
    assert.equal(await page.inputValue('#switch'), '2')
    return page.innerText('#note')
  }
  page.on('response', (r) => {
    if (r.url().includes('/api/')) console.log('plan response', r.status())
  })
  const note = await run()
  console.log(note.startsWith('AI 建议') ? 'AI returned a structured plan' : 'fallback active')
  await page.route('**/api/ai-plan', (route) => route.abort())
  assert.match(await run(), /已回退本地规划/)
  console.log('forced fallback passed')
} finally {
  await browser.close()
}
