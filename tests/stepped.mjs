// Shared page setup. Runs in the browser before the simulator.
// The software renderer is slow, so draw only when a picture is needed.
export function undrawn() {
  window.drawing = false
  for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
    const original = WebGL2RenderingContext.prototype[name]
    WebGL2RenderingContext.prototype[name] = function (...args) {
      if (window.drawing) original.apply(this, args)
    }
  }
}
// Step the page loop by hand, with replaceable controllers.
export function stepped() {
  const frame = window.requestAnimationFrame.bind(window)
  // Finger movements are delivered with the next real image.
  window.delivered = () => new Promise((done) => frame(() => frame(done)))
  let next, clock
  window.requestAnimationFrame = (cb) => {
    next = cb
  }
  window.advance = (n = 1, ms = 50) => {
    clock ??= performance.now()
    for (let i = 0; i < n; i++) next((clock += ms))
  }
  window.pads = []
  navigator.getGamepads = () => window.pads
}
// Redraw the current state without advancing it.
export async function picture(page, path) {
  await page.evaluate(() => {
    window.drawing = true
    window.dispatchEvent(new Event('resize'))
    window.advance(1, 0)
  })
  await page.screenshot({ path, quality: 88, timeout: 60000 })
  await page.evaluate(() => {
    window.drawing = false
  })
}
