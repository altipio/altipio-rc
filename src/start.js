import { showGuide } from './guide.js'
import { kinds, showContribution } from './contribute.js'
import { notes, releaseText, update, watchUpdate } from './news.js'
import { supportPages } from './support.js'
import { address, copyDrawing, copyLink, downward, shareLinks, systemSheet } from './share.js'
import { languages, codes, preferences, resolveLanguage } from './i18n/languages.js'
const $ = id => document.getElementById(id)
const display = preferences(localStorage, navigator.languages)
// An explicit language link applies to this visit only.
const params = new URLSearchParams(location.search)
const requested = params.get('lang')
if (codes.includes(requested)) {
  display.code = requested
  if (!params.has('guide') && !params.has('contribute')) {
    params.delete('lang')
    history.replaceState(history.state, '', location.pathname + (params.size ? '?' + params : '') + location.hash)
  }
}
const version = document.querySelector('meta[name=version]').content
const asset = file => './' + file + '?v=' + version
const welcome = $('welcome')
const select = $('language')
const preset = $('preset')
const load = (file, done, failed) => {
  const script = document.createElement('script')
  script.onload = done
  script.onerror = failed
  script.src = asset(file)
  document.head.append(script)
}
let started = false, polling, tip
// The page may be asked for again from the hangar, by its address.
const again = location.hash === '#welcome'
const choices = ['fly', 'choose', 'watch', 'version']
// The arrows go through the choices, then to the share and support buttons, with the links of the
// one that is unfolded.
const folds = ['share', 'support']
const links = (id) => [...$(id + 'Links').querySelectorAll('a,button')].map(({ id }) => id)
const stops = (down) => [...choices, ...folds.flatMap((id) => {
  const [first, ...rest] = unfolded() === id ? links(id) : []
  return [id, ...(first ? [first, ...(down && id === 'share' ? downward(rest) : rest)] : [])]
})]
const beside = () => $('corner')?.contains(document.activeElement) && document.activeElement.id !== 'guide'
const modes = { choose: 'hangar', watch: 'demo' }
function start(mode, sticks = false) {
  if (started) return
  started = true
  if (again) history.replaceState(null, '', location.pathname + location.search)
  clearInterval(polling)
  window.removeEventListener('keydown', keys)
  window.firstSchool = mode !== 'demo' && mode !== 'resume' && preset.value === 'school'
  welcome.remove()
  window.startMode = mode
  window.startSticks = sticks
  load('volrc.js', null, () => $('loading').textContent = flightLocale.page.unavailable)
}
// The notes of the releases, read without loading the game.
// The welcome page, with its notes, is gone once the game starts.
const reading = () => $('news')?.hidden === false
function openNews() {
  const {ui, news} = window.flightLocale
  $('newsTitle').textContent = ui.news
  $('newsClose').textContent = ui.closeMenu
  $('newsText').replaceChildren(notes(ui, news, version))
  $('news').hidden = false
  $('newsText').scrollTop = 0
  $('newsClose').focus()
  // The Back of a telephone closes the notes instead of leaving the site.
  history.pushState({ news: true }, '')
}
function hideNews() {
  if (!reading()) return
  $('news').hidden = true
  $('version').focus({preventScroll:true})
}
function closeNews() {
  hideNews()
  if (history.state?.news) history.back()
}
// Ways to share the game and to support it, unfolded and folded by the player only, one at a time.
const unfolded = () => folds.find((id) => $(id)?.getAttribute('aria-expanded') === 'true')
function unfold(open) {
  for (const id of folds) {
    $(id).setAttribute('aria-expanded', id === open)
    $(id + 'Links').hidden = id !== open
  }
}
function fold(back) {
  const id = unfolded()
  unfold()
  if (back) $(id).focus({preventScroll:true})
}
function item(kind, id, name, detail, props) {
  const line = Object.assign(document.createElement(kind), id && { id }, props),
    title = document.createElement('b')
  title.textContent = name
  line.append(title)
  if (detail) line.append(Object.assign(document.createElement('small'), { textContent: detail }))
  return line
}
const away = { target: '_blank', rel: 'noopener noreferrer' }
// On a television the address is only text, to be typed on a phone.
function fillShare(plain) {
  const { ui } = window.flightLocale,
    list = $('shareLinks')
  if (plain) list.append(item('p', '', address))
  else {
    const copy = item('button', 'share-copy', ui.shareCopy, address)
    copy.insertAdjacentHTML('afterbegin', copyDrawing)
    copy.onclick = async () => (copy.querySelector('b').textContent = (await copyLink()) ? ui.shareCopied + ' ✓' : ui.shareCopy)
    list.append(copy, ...shareLinks(window.flightLocale).map(({ name, mail, url, icon }) => {
      // Only the logo is drawn, its name shows under the mouse or with the keyboard.
      const link = document.createElement('a')
      link.setAttribute('aria-label', name)
      return Object.assign(link, { id: 'share-' + (mail ? 'mail' : name), href: url, innerHTML: icon, ...(!mail && away) })
    }))
  }
  $('share').onclick = async () => {
    if (unfolded() === 'share') return unfold()
    if (plain || !(await systemSheet(window.flightLocale))) unfold('share')
  }
}
// On a television the addresses are only text. Elsewhere they are links to a new tab.
function fillSupport(plain) {
  for (const { url, name, address } of supportPages) {
    $('supportLinks').append(plain
      ? item('p', '', name, address)
      : item('a', 'support-' + name.split(' ')[0], name + ' ↗', address, { href: url, ...away }))
  }
  $('support').onclick = () => unfold(unfolded() !== 'support' && 'support')
  welcome.addEventListener('pointerdown', (e) => {
    if (unfolded() && !$(unfolded() + 'Box').contains(e.target)) unfold()
  })
}
let registration
const reload = () => update(registration)
function press(id) {
  if (id === 'version') openNews()
  else if (id === 'update') reload()
  else if (folds.some((box) => $(box + 'Box').contains($(id)))) $(id).click()
  else start(modes[id] || 'fly')
}
function keys(e) {
  if (reading()) {
    const k = e.key
    if (k === 'Tab') return
    e.preventDefault()
    if (k === 'ArrowUp' || k === 'ArrowDown') $('newsText').scrollBy(0, k === 'ArrowDown' ? 90 : -90)
    else if (!e.repeat && (['Enter', 'Select', 'Accept', ' ', 'Escape', 'GoBack', 'BrowserBack'].includes(k) || [461, 10009].includes(e.keyCode)))
      closeNews()
    return
  }
  if (unfolded() && (['Escape', 'GoBack', 'BrowserBack'].includes(e.key) || [461, 10009].includes(e.keyCode))) {
    e.preventDefault()
    return fold(true)
  }
  if (e.target === $('guide')) return
  if (e.target === select || e.target === preset) {
    if (e.key === 'Escape') $('fly').focus()
    return
  }
  const k = e.key
  if (k?.startsWith('Arrow')) {
    e.preventDefault()
    const list = stops(k === 'ArrowDown' || k === 'ArrowUp')
    const at = list.indexOf(document.activeElement.id)
    if (k === 'ArrowDown' && at === 2) select.focus()
    else {
      const next = at < 0 ? 0 : at + (k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1)
      $(list[(next + list.length) % list.length]).focus()
    }
  } else if (['Enter','Select','Accept'].includes(k) && !e.repeat) {
    e.preventDefault()
    press(document.activeElement.id)
  }
}
function ready(code) {
  const {ui, page, name} = window.flightLocale
  display.code = code
  flightLocale.display = display
  document.documentElement.lang = code
  document.documentElement.dir = languages[code].dir
  document.title = name + ' · ' + page.description
  document.querySelector('meta[name=description]').content = page.description
  const manifest = document.createElement('link')
  manifest.rel = 'manifest'
  manifest.href = asset(code + '.webmanifest')
  document.head.append(manifest)
  for (const el of document.querySelectorAll('[data-text]')) {
    const k = el.dataset.text
    el.textContent = page[k] ?? ui[k]
  }
  document.querySelector('.identity').title = page.choose + ' (O)'
  $('fleetSize').textContent = '· ' + JSON.parse($('fleet').textContent).length
  $('horizon').setAttribute('aria-label', page.horizon)
  $('loading').textContent = page.loading
  const units = [display.speed, display.distance, display.distance, display.distance + '/s']
  document.querySelectorAll('.telemetry em').forEach((el,i) => el.textContent = units[i])
  if (!window.VolRcNatif && navigator.serviceWorker && window.isSecureContext)
    window.flightRegistration = navigator.serviceWorker.register('./sw.js?lang=' + code, {scope: './', updateViaCache: 'none'}).catch(() => {})
  if (params.has('guide')) return showGuide(page, name, code)
  if (params.has('contribute')) {
    const kind = params.get('contribute')
    return showContribution(window.flightLocale, kinds.includes(kind) ? kind : kinds[0], code, supportPages)
  }
  $('guide').href = './?guide&lang=' + code
  const hash = location.hash
  if (hash === '#demo') return start('demo')
  if (hash === '#fly') return start('fly')
  if (hash !== '#welcome' && (hash || localStorage.getItem('volrc.settings') || window.VolRcNatif ||
      Object.keys(localStorage).some(k => k.startsWith('volrc.radio.')))) return start('resume')
  const touch = matchMedia('(pointer:coarse)').matches && navigator.maxTouchPoints
  if (touch) document.querySelector('[data-text="controls"]').textContent = ui.touchScreen
  tip = () => ($('firstTip').textContent = touch ? page.finger : /Android|TV/i.test(navigator.userAgent) ? page.tv : page.tip)
  tip()
  const { after } = flightLocale
  preset.setAttribute('aria-label', ui.preset)
  preset.add(new Option(after.easy + ' ★', 'school'))
  preset.add(new Option(after.real, 'real'))
  preset.parentElement.hidden = !!localStorage.getItem('volrc.settings')
  const explain = () => {
    preset.title = (preset.value === 'school' ? after.easyText : after.realText) + ' ' + after.firstText
  }
  preset.onchange = explain
  explain()
  select.setAttribute('aria-label', page.language)
  for (const lang of ['',...codes]) select.add(new Option(lang ? languages[lang].label : page.browser, lang))
  select.value = code
  select.onchange = async () => {
    const language = select.value
    const next = resolveLanguage(language,navigator.languages)
    try {
      if (!(await fetch(asset(next + '.js'))).ok) throw Error()
      const { distance, speed } = JSON.parse(localStorage.getItem('volrc.display') || '{}') || {}
      localStorage.setItem('volrc.display', JSON.stringify({language, distance, speed}))
      location.reload()
    } catch {
      select.value = code
      $('firstTip').textContent = page.unavailable
    }
  }
  $('version').textContent = releaseText(ui)
  $('version').title = ui.news
  $('version').onclick = openNews
  $('newsClose').onclick = closeNews
  addEventListener('popstate', hideNews)
  $('update').textContent = ui.newVersion
  $('update').onclick = reload
  window.flightRegistration?.then(found => {
    if (!found || started) return
    registration = found
    watchUpdate(found, version, () => {
      // Once in the game, its menu tells.
      if (started || !$('update').hidden) return
      $('update').hidden = false
      choices.push('update')
    })
  })
  const tv = /Android|TV/i.test(navigator.userAgent) && !touch
  fillShare(tv || window.VolRcNatif)
  fillSupport(tv || window.VolRcNatif)
  welcome.hidden = false
  $('fly').onclick = e => start(e.pointerType === 'touch' || touch ? 'touch' : 'fly')
  $('choose').onclick = () => start('hangar')
  $('watch').onclick = () => start('demo')
  window.addEventListener('keydown', keys)
  $('fly').focus({preventScroll:true})
  // Before calibration any channel may be throttle. A wide movement of any stick goes to the
  // next choice, the first one only wakes the radio. Stillness or a button confirms.
  const rests = new Map()
  const WAIT = 5
  let awake = false, still = 0
  // Somebody choosing by hand is never hurried by a radio lying next to them.
  for (const type of ['keydown', 'pointerdown', 'wheel'])
    addEventListener(type, () => {
      if (!started && awake) tip()
      awake = false
    }, true)
  polling = setInterval(() => {
    for (const pad of navigator.getGamepads?.() || []) {
      if (!pad || pad.axes.length < 4) continue
      let r = rests.get(pad.index)
      if (r?.rest.length !== pad.axes.length) {
        const first = !r
        rests.set(pad.index, r = { rest: [...pad.axes], last: [...pad.axes], still: 0, out: false })
        // A radio shows itself with its first movement, already made. Back from the hangar it
        // is only lying there, its throttle down.
        if (first && !again && pad.axes.some(v => Math.abs(v) > 0.65)) {
          awake = true
          still = 0
        }
      }
      // Reading the notes, a button or a wide movement closes them, and nothing is hurried.
      const chosen = () => {
        awake = false
        still = 0
        const id = stops().find(id => $(id) === document.activeElement)
        if (reading()) closeNews()
        else if (id === 'version' || id === 'update' || beside()) press(id)
        else start(modes[id] || 'radio', true)
      }
      const held = r.held
      r.held = pad.buttons.some((b, i) => b.pressed && !(pad.mapping === 'standard' && i > 11 && i < 16))
      if (r.held && !held) return chosen()
      if (pad.axes.some((v, i) => Math.abs(v - r.last[i]) > 0.05)) {
        r.last = [...pad.axes]
        r.still = still = 0
      } else r.still += 0.1
      const away = limit => pad.axes.some((v, i) => Math.abs(v - r.rest[i]) > limit)
      if (!r.out && away(0.65)) {
        r.out = true
        if (reading()) return chosen()
        if (awake) {
          const list = stops()
          $(list[(list.indexOf(document.activeElement.id) + 1) % list.length]).focus()
        }
        awake = true
      } else if (r.out && (!away(0.3) || r.still > 1)) {
        // A throttle stays where it is put, and that is its new rest.
        r.rest = [...pad.axes]
        r.out = false
      }
      if (awake && still > WAIT) return chosen()
    }
    // Stillness never opens these buttons nor a link.
    if (awake && beside()) {
      still = 0
      tip()
    } else if (awake) {
      still += 0.1
      $('firstTip').textContent = page.sticks.replace('{s}', Math.max(1, Math.ceil(WAIT - still)))
    }
  }, 100)
}
// The active worker knows the last installed language even if browser preferences change.
const workerURL = navigator.serviceWorker?.controller?.scriptURL
const installed = workerURL && new URL(workerURL).searchParams.get('lang')
const candidates = [...new Set([display.code, installed, 'en'])].filter(c=>codes.includes(c))
function next() {
  const code = candidates.shift()
  if (!code) {
    $('loading').textContent = '↻'
    return
  }
  load(code + '.js', () => ready(code), next)
}
next()
