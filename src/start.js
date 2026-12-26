import { showGuide } from './guide.js'
import { languages, codes, preferences, resolveLanguage } from './i18n/languages.js'
const $ = id => document.getElementById(id)
const display = preferences(localStorage, navigator.languages)
// An explicit language link applies to this visit only.
const params = new URLSearchParams(location.search)
const requested = params.get('lang')
if (codes.includes(requested)) {
  display.code = requested
  if (!params.has('guide')) {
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
const choices = ['fly', 'choose', 'watch']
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
function keys(e) {
  if (e.target === $('guide')) return
  if (e.target === select || e.target === preset) {
    if (e.key === 'Escape') $('fly').focus()
    return
  }
  const k = e.key
  if (k?.startsWith('Arrow')) {
    e.preventDefault()
    const at = choices.indexOf(document.activeElement.id)
    if (k === 'ArrowDown' && at === 2) select.focus()
    else {
      const next = at < 0 ? 0 : at + (k === 'ArrowDown' || k === 'ArrowRight' ? 1 : -1)
      $(choices[(next + 3) % 3]).focus()
    }
  } else if (['Enter','Select','Accept'].includes(k) && !e.repeat) {
    e.preventDefault()
    start(modes[document.activeElement.id] || 'fly')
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
      const chosen = () => start(modes[choices.find(id => $(id) === document.activeElement)] || 'radio', true)
      if (pad.buttons.some((b, i) => b.pressed && !(pad.mapping === 'standard' && i > 11 && i < 16))) return chosen()
      if (pad.axes.some((v, i) => Math.abs(v - r.last[i]) > 0.05)) {
        r.last = [...pad.axes]
        r.still = still = 0
      } else r.still += 0.1
      const away = limit => pad.axes.some((v, i) => Math.abs(v - r.rest[i]) > limit)
      if (!r.out && away(0.65)) {
        r.out = true
        if (awake) {
          const at = choices.indexOf(document.activeElement.id)
          $(choices[(at + 1) % 3]).focus()
        }
        awake = true
      } else if (r.out && (!away(0.3) || r.still > 1)) {
        // A throttle stays where it is put, and that is its new rest.
        r.rest = [...pad.axes]
        r.out = false
      }
      if (awake && still > WAIT) return chosen()
    }
    if (awake) {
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
