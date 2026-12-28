// The Back button of the hangar with a mouse: on screen, over nothing else and still working,
// in narrow windows too, in every language, on both fields. SHOTS=folder keeps pictures.
import { chromium } from 'playwright-core'
import { once } from 'node:events'
import assert from 'node:assert/strict'
import { serve } from '../server.mjs'
import { stepped, undrawn, picture } from './stepped.mjs'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'

const sizes = [[320, 568], [360, 740], [390, 844], [480, 800], [600, 900], [700, 900], [701, 900], [760, 600], [900, 700], [768, 1024], [500, 480], [640, 360], [844, 390], [1024, 768], [1280, 720], [1440, 900]]
const server = serve(0)
await once(server, 'listening')
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-background-networking', '--disable-component-update', '--disable-sync'],
})
const wrong = []
try {
  for (const code of codes) {
    const context = await browser.newContext({ locale: readCatalog(code).ui.locale, serviceWorkers: 'block', viewport: { width: 1280, height: 720 } })
    const page = await context.newPage()
    page.on('pageerror', (e) => wrong.push(code + ' ' + e.message))
    await page.addInitScript(undrawn)
    await page.addInitScript(stepped)
    await page.addInitScript(() => localStorage.setItem('volrc.settings', JSON.stringify({ modeAsked: 1, fullscreen: 0, detail: 0 })))
    await page.goto('http://localhost:' + server.address().port + '/#fly')
    await page.waitForSelector('body:not(.boot)', { state: 'attached' })
    const tick = () => page.evaluate(() => window.advance(2))
    const press = async (...keys) => {
      for (const key of keys) {
        await page.keyboard.press(key)
        await tick()
      }
    }
    await tick()
    await press('KeyO')
    // A real mouse shows the button.
    await page.mouse.move(5, 5)
    await page.mouse.move(9, 9)
    await tick()
    assert(await page.isVisible('#navBack'))
    for (const place of ['home', 'vinon', 'square']) {
      if (place === 'vinon') await press('ArrowDown', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowUp')
      if (place === 'square') for (let i = 0; i < 20 && !(await page.locator('.plane.add.on').count()); i++) await press('ArrowRight')
      for (const plane of place === 'square' ? [0] : [0, 1]) {
        if (plane) await press('ArrowLeft')
        for (const [width, height] of sizes) {
          await page.setViewportSize({ width, height })
          await tick()
          const found = await page.evaluate(() => {
            const back = document.querySelector('#navBack').getBoundingClientRect(), issues = []
            if (!back.width || back.left < 0 || back.top < 0 || back.right > innerWidth || back.bottom > innerHeight) issues.push('off screen')
            for (const e of document.querySelectorAll('#title,#footer,.who > *,.card,.line,.filters,[data-chips=place],.turn')) {
              const b = e.getBoundingClientRect()
              if (b.width && b.height && getComputedStyle(e).visibility === 'visible' && back.left < b.right - 1 && back.right > b.left + 1 && back.top < b.bottom - 1 && back.bottom > b.top + 1)
                issues.push('over ' + (e.id || e.dataset.chips || e.className || e.tagName))
            }
            return issues
          })
          if (found.length) wrong.push([code, place, plane, width + 'x' + height, ...found].join(' '))
          if (process.env.SHOTS && code === 'fr') await picture(page, `${process.env.SHOTS}/retour-${place}-${plane}-${width}x${height}.jpg`)
        }
        if (plane) await press('ArrowRight')
      }
    }
    await page.setViewportSize({ width: 390, height: 844 })
    await tick()
    await page.click('#navBack')
    await tick()
    if (await page.evaluate(() => { const b = document.querySelector('.hangar')?.getBoundingClientRect(); return !!b?.width })) wrong.push(code + ' does not close the hangar')
    await context.close()
  }
  assert.deepEqual(wrong, [])
  console.log('Back button of the hangar with a mouse,', sizes.length, 'windows,', codes.length, 'languages OK')
} finally {
  await browser.close()
  server.close()
}
