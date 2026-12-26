// The same advice is available before loading the renderer and in a paused flight.
export function firstFlight(page, television = false) {
  const box = document.createElement('div')
  box.className = 'firstFlight'
  const line = (tag, text) => {
    const node = document.createElement(tag)
    node.textContent = text
    box.append(node)
  }
  line('p', page.guideIntro)
  const sections = page.guideSections.slice()
  // Put the TV controls first when reading from the sofa.
  if (television) sections.unshift(...sections.splice(3, 1))
  for (const [heading, text] of sections) {
    line('h2', heading)
    line('p', text)
  }
  line('small', page.privacy)
  return box
}

export function showGuide(page, name, code) {
  document.title = page.guide + ' · ' + name
  document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1'
  document.body.className = 'guidePage'
  const main = document.createElement('main')
  const back = document.createElement('a')
  back.href = './?lang=' + code + '#welcome'
  back.textContent = '← ' + page.guideBack
  const heading = document.createElement('h1')
  heading.textContent = page.guide
  const demo = document.createElement('a')
  demo.href = './?lang=' + code + '#demo'
  demo.textContent = page.watch + ' ▷'
  const brand = document.createElement('b')
  brand.textContent = name
  main.append(brand, back, heading, firstFlight(page), back.cloneNode(true), demo)
  document.body.replaceChildren(main)
  addEventListener('keydown', e => {
    if (e.key === 'Escape' || e.key === 'GoBack') back.click()
  })
}
