import { firstFlight } from './guide.js'
import './older.js'
import { notes, releases, releaseText } from './news.js'
import { clubPages, thanked } from './supporters.js'
import { supportPages } from './support.js'
import { address as gameAddress, copyDrawing, copyLink, downward, shareLinks, systemSheet } from './share.js'
import { Workshop, savedModel } from './workshop.js'
import { clamp, ready } from '../physics/flight.mjs'
import { direction, opposite } from './runway.js'
import { begin, actions, Session } from './session.js'
import { Remote } from './remote.js'
import { BACK } from './rewind.js'
import { Hangar } from './hangar.js'
import { copySheet, dossier, formLink, mailLink, otherKind } from './contribute.js'
import { cards } from './cards.js'
import { clubAt, placeAt, placeSheet } from './places.js'
import { Challenge, list, mapOf, available, picture as starsOf, written as score } from './challenges.js'
import * as home from '../physics/fields/home.mjs'
import { pilotY } from './framing.js'
import { view } from './view.js'
import { diagram, layoutPicture, cornerPicture, cornerArrows } from './assistant.js'
import { trialPose } from './trial.js'
import { report } from './diagnostic.js'
import { LEVELS } from './decor/levels.js'
import { Auto, Pace, Rhythm } from './quality.js'
import { Tuning, advise, table, verdict, FLIGHT } from './tuning.js'
import { graphics, software, oldWebgl } from './graphics.js'
import { functions, names, throttleStep, Radio, neutral, modes, load, save, shaped, GESTURE, HOLD } from './radio.js'
import { medianSheet, conditions } from '../physics/recorder.mjs'
import { prepareApproach } from '../physics/approach.mjs'
import {
  ui,
  page as labels, display, languages, codes, resolveLanguage, distances, speeds,
  lengthValue, speedValue, lengthIn, speedIn, number,
  workshopText,
  hangar as hangarText,
  contribute as contributeText,
  challenges as challengeText,
  slope as slopeText,
  categories,
  sheet,
  sheetParts,
  after as afterText,
  criteria,
  failures,
  crashName,
  phaseNames,
} from './i18n/index.js'
import { Engine } from './audio.js'
import { TouchSticks, touchInput } from './touch.js'
import * as backup from './backup.js'
import {
  asset,
  backGuard,
  enterFullscreen,
  handheld,
  keepAwake,
  keyCode,
  leaveFullscreen,
  offline,
  onLeaveFullscreen,
  registerOffline,
  lookForUpdate,
  newer,
  reloadNewer,
  settling,
  physicsCost,
  SLOW,
  HEAVY,
  version,
} from './device.js'

const deviceType = (t) => (t === 'game' ? ui.gamepad : ui.transmitter)
const $ = (id) => document.getElementById(id)
const originals = JSON.parse($('fleet').textContent)
const approaches = JSON.parse($('approaches').textContent)
// What the demonstration pilot knows about each aircraft, measured when the game is built.
const habits = JSON.parse($('habits').textContent)
const stock = new Map(originals.map((model, i) => [JSON.stringify(model), approaches[i]]))
const solutions = new WeakMap()
let pendingFinal = null
// Stock models use build-time polars. Compute edited ones while the pilot
// flies. Never enter an approach for an aircraft that has since changed.
function warmApproach(model) {
  if (solutions.has(model)) return solutions.get(model)
  const cached = stock.get(JSON.stringify(model))
  if (cached) {
    solutions.set(model, cached)
    return cached
  }
  solutions.set(model, null)
  let worker
  const finish = (data) => {
    worker?.terminate()
    // A browser blocking workers can still fly the modified aircraft.
    const result = data || prepareApproach(model)
    solutions.set(model, result)
    prepareApproach(model, result)
    if (pendingFinal === model) reset(false, true)
  }
  try {
    worker = new Worker(asset('analysis.js'))
    worker.onmessage = ({ data }) => finish(data.approach)
    worker.onerror = () => finish()
    worker.postMessage({ final: true, model })
  } catch {
    finish()
  }
  return solutions.get(model)
}
const planes = originals.map(savedModel)
let workshop,
  hangar = null
// The challenge being flown, and the aircraft whose challenges are listed.
let challenge = null,
  challenged = 0,
  fromMain = false,
  celebrated = 0
const set = (id, value) => {
  if ($(id).textContent !== value) $(id).textContent = value
}
const pct = (x) => Math.round(x * 100) + ' %'
const fmt = (x) => number(x, x < 100 ? 1 : 0)
const hourFormat = new Intl.DateTimeFormat(ui.locale, { hour: 'numeric', timeZone: 'UTC' })
const times = Array.from({ length: 24 }, (_, h) => ui.locale.startsWith('en')
  ? hourFormat.format(new Date(h * 3600000))
  : String(h).padStart(2, '0') + ui.hours)
const hours = () => times[settings.hour % 24]
const defaults = {
  plane: 0,
  hour: 15,
  fieldAngle: 49,
  setback: 7,
  schoolDamage: 1,
  wind: 2.5,
  school: 0,
  stroke: 0.5,
  brake: 0,
  direction: 0,
  gust: 0.15,
  // 0 the original field, 1 the slope with its own wind, 2 Vinon.
  site: 0,
  slopeWind: 6,
  volume: 0.55,
  map: 1,
  // One of the four picture levels, or 4 to let the game choose.
  detail: 4,
  zoom: 1,
  // 0 never, 1 when the picture level includes it, 2 always.
  loupe: 1,
  engine: 0,
  rate: 1,
  keyboard: 0.36,
  // Stick mode for fingers, gamepads, pictures and help. A transmitter keeps the mode it
  // was measured with.
  touchMode: 1,
  modeAsked: 0,
  touchSize: 75,
  touchExpo: 0.3,
  fullscreen: 1,
}
const previous = load('settings', {})
if (previous.school == null && [0, 1.5].includes(previous.wind) && !previous.gust && !previous.direction) {
  delete previous.wind
  delete previous.gust
}
// Settings saved before the picture levels existed.
if (previous.detail == null && previous.quality != null) previous.detail = [1, 2, 3, 4][previous.quality] ?? 4
if (previous.slowLoupe) previous.loupe = 2
delete previous.quality
delete previous.slowLoupe
const settings = { ...defaults, ...previous, camera: 0, pilotZoom: 0, clean: false }
// The lightweight welcome page already offered the training preset.
if (!localStorage.getItem('volrc.settings') && window.firstSchool)
  Object.assign(settings, {school:1, wind:0, direction:0, gust:0, rate:0.7})
if (!planes[settings.plane]) settings.plane = 0
if (previous.gust != null && !previous.windRatio) {
  settings.gust = settings.wind ? Math.min(0.6, settings.gust / settings.wind) : 0
}
settings.windRatio = true
if (![1, 2, 3, 4].includes(settings.touchMode)) settings.touchMode = 1
const radio = new Radio(),
  audio = new Engine(),
  sticks = new TouchSticks()
// Phones and televisions only. Computers keep their behaviour and texts.
const portable = handheld(),
  touchable = portable && navigator.maxTouchPoints > 0 && matchMedia('(any-pointer: coarse)').matches,
  television = portable && !touchable,
  // The television application offers its own way out.
  shell = window.VolRcNatif?.quitter && window.VolRcNatif
const cost = portable ? physicsCost(originals[0]) : 0
const slow = cost > SLOW
// The automatic level starts low on a television or a slow device, and is kept for this
// screen and this graphics chip. It never leaves the device with a backup file.
const place = [screen.width, screen.height, devicePixelRatio].join(' × ')
const firstLevel = television || slow ? 0 : portable ? 1 : 2
let picture = load('picture', {})
if (picture?.place !== place || !LEVELS[picture.level]) picture = { place }
let auto = new Auto(picture.level ?? firstLevel, picture.ceiling ?? 3),
  tuning = null
const automatic = () => !LEVELS[settings.detail]
const level = () => tuning?.level ?? (automatic() ? auto.level : settings.detail)
let draw
try {
  draw = view($('world'), level())
} catch (e) {
  // Without WebGL 2 there is no picture at all. Say it instead of staying dark.
  $('loading').textContent = oldWebgl() ? ui.oldGraphics : ui.noGraphics
  throw e
}
const card = graphics(draw.context())
if (picture.chip !== card.chip) {
  auto = new Auto(software(card.chip) ? 0 : firstLevel)
  picture = { place, chip: card.chip }
}
function rememberLevel() {
  Object.assign(picture, { level: auto.level, ceiling: auto.ceiling })
  save('picture', picture)
}
draw.restored = () => (dirty = true)
const loupeOn = () => settings.loupe === 2 || (settings.loupe === 1 && LEVELS[level()].loupe)
const say = (key) => (sticks.on && ui.touch[key]) || (television && ui.television[key]) || ui[key]
const keys = new Set()
// Regularity of the pictures. The average hides a stop of half a second.
const pace = new Pace(),
  rhythm = new Rhythm(),
  spent = { time: 0, flown: 0 },
  look = {}
let work = 0,
  drew = false,
  flew = false,
  skipped = 3,
  probedAt = 0
let session,
  remote = null,
  state,
  pilot,
  menu = '',
  index = 0,
  // The page and the row on the screen.
  shown = '',
  keyboard = neutral(),
  cmd = neutral(),
  prevDevice = '',
  paused = false
let centerRadio = false,
  flaps = 0
let info = '',
  messageTime = 0,
  showHud = true,
  frames = 0,
  fps = 0,
  lastFps = 0,
  flightFps = 0,
  stats = false

// The slope needs an aircraft thrown by hand. A challenge has its own place.
const away = () => (challenge ? challenge.away : settings.site === 1 && !!originals[settings.plane].launch)
const wind = () => challenge?.wind || ({
  speed: away() ? settings.slopeWind : settings.wind,
  // The conditions menu measures wind from the usual departure, not map north.
  fromDeg: away() ? 270 : !tuning && clubAt(settings.site)?.reverse ? opposite(settings.direction) : settings.direction,
  turbulence: settings.gust,
  seed: 271,
  referenceHeight: 2,
})
function notify(text, seconds = 2) {
  info = text
  messageTime = seconds
}
const history = load('flights', [])
// What comes after a crash: first a moment to see it, then the sheet.
const SEEN = 2
let aftermath = null
function endAftermath() {
  const { show } = aftermath
  aftermath = null
  show()
}
let climbing = 0,
  climbedAt = 0
let recorder,
  visible = [],
  selected = 0,
  sheetPage = 0
function storeFlight() {
  if (!recorder || recorder.result.saved || (!recorder.active && !recorder.result.crash)) return
  const d = recorder.result
  d.damage = { ...d.damage }
  d.saved = Date.now()
  history.unshift(d)
  history.splice(40)
  save('flights', history)
}
function showSheet(ended = false) {
  visible = recorder.active && !recorder.result.saved ? [recorder.result, ...history] : history
  selected = 0
  sheetPage = ending(visible[0]) ? 2 : 0
  // The next flight is one key away, whatever is in the hands.
  open('sheet', visible.length && (ended || state.broken) ? 3 : 0)
}
const ending = (d) => !!(d?.landing || d?.crash)
// The slowest phones and televisions calculate the flight on a second core. Others
// keep it in the page, where it adds no message to the control path.
let remoteFailed = false
function chooseEngine() {
  const engine = tuning?.current?.engine || settings.engine
  const wanted =
    !remoteFailed &&
    portable &&
    (engine === 2 || (engine === 0 && cost > HEAVY && navigator.hardwareConcurrency > 1))
  if (!wanted) {
    remote?.close()
    remote = null
  } else if (!remote)
    try {
      remote = new Remote(new Worker(asset('flight.js')), {
        update: follow,
        // The page only has a picture of the flight, so it starts a new one.
        failed() {
          remoteFailed = true
          remote = null
          reset(!!pilot)
          notify(ui.engineFailed, 4)
        },
      })
    } catch {
      remoteFailed = true
    }
}
// Copy the log and the pilot of a flight calculated elsewhere.
function follow(m) {
  for (const result of m.finished) {
    Object.assign(recorder.result, result, { ratings: recorder.result.ratings })
    recorder.done = true
    finished(result)
    if (result.goAround) session.renew()
    recorder = session.recorder
  }
  while (session.sheet < m.sheet) session.renew()
  recorder = session.recorder
  // Before the picture moves the aircraft a little further.
  challenge?.watch(state, m.result)
  recorder.active = m.active
  recorder.done = m.done
  if (m.result && !recorder.result.saved)
    Object.assign(recorder.result, m.result, { ratings: recorder.result.ratings })
  if (m.cmd) cmd = m.cmd
}
function finished(result) {
  recorder = session.recorder
  storeFlight()
  if (result.goAround) {
    notify(ui.goAround)
    return
  }
  challenge?.landed(result, state)
  const show = challenge ? () => open('result') : () => showSheet(true)
  if (result.crash) aftermath = { left: SEEN, show }
  else show()
  dirty = true
}
// « Rends-moi l'avion ». The page keeps the last positions it showed, to play them backwards.
// The flight itself goes back in the session, wherever it is calculated.
const FILM = 1.7,
  COUNT = 3
let trail = [],
  film = null,
  // The worker has been asked, and has not answered yet.
  asked = false
function keepTrail() {
  const last = trail.at(-1)
  if (state.broken || state.held || (last && state.time - last.time < 0.03)) return
  trail.push({ time: state.time, at: [state.x, state.y, state.z], quat: [...state.quat], phase: state.phase, cmd })
  while (state.time - trail[0].time > BACK + 1) trail.shift()
}
const canRewind = () => state.broken && !pilot && !tuning && trail.length > 20
function giveBack() {
  // A challenge ends here. What follows is a free flight, without any score.
  if (challenge) {
    challenge = null
    $('course').innerHTML = ''
    label()
  }
  open()
  if (remote) {
    asked = true
    remote.rewind(playBack)
  }
  else if (session.rewind()) playBack()
}
function playBack(sheets = session.sheet) {
  asked = false
  if (sheets == null) return showSheet(true)
  while (session.sheet < sheets) session.renew()
  recorder = session.recorder
  recorder.result.resumed = true
  const shown = trail.filter((p) => p.time >= state.time - 0.02)
  if (!shown.length) return
  trail = trail.filter((p) => p.time <= state.time)
  film = { time: 0, shown, exact: [state.x, state.y, state.z, state.quat.slice(), state.phase] }
  coach = 'done'
  // The motor as it was, and sticks that must be centered again.
  cmd = shown[0].cmd
  keyboard = { ...neutral(), throttle: cmd.throttle }
  audio.unlock()
}
function pose([x, y, z], quat, phase) {
  Object.assign(state, { x, y, z, phase })
  state.quat.set(quat)
  state.updateRot()
}
function endFilm() {
  const [x, y, z, quat, phase] = film.exact
  pose([x, y, z], quat, phase)
  film = null
  $('count').hidden = true
}
function runFilm(elapsed) {
  film.time += elapsed
  dirty = true
  const { time, shown } = film,
    left = FILM + COUNT - time
  if (left <= 0) {
    endFilm()
    notify(afterText.resumed, 4)
    return
  }
  // Slow at both ends, like a hand that turns the film.
  const k = clamp(1 - time / FILM, 0, 1),
    p = shown[Math.round((shown.length - 1) * k * k * (3 - 2 * k))]
  if (time < FILM) pose(p.at, p.quat, p.phase)
  else {
    const [x, y, z, quat, phase] = film.exact
    pose([x, y, z], quat, phase)
  }
  $('count').hidden = false
  set('count', time < FILM ? '◂◂' : String(Math.ceil(left)))
}
const act = (name, value) => {
  actions[name](state, value)
  remote?.act(name, value)
}
// The school setting and the realistic one, from the menu or from the first visit.
const presetOf = (school) => ({ wind: school ? 0 : 2.5, direction: 0, gust: school ? 0 : 0.15, rate: school ? 0.7 : 1 })
// The first visit ends with the choice between them.
let greet = false
// One instruction at a time until the trainer has climbed.
let coach = ''
function takeoffStep(s) {
  if (coach === 'done' || pilot || challenge || s.site || s.a.json.category !== 'alouette' || s.broken || paused || !recorder) return ''
  const height = -s.z - s.clearance
  if (!recorder.active && (s.ground || height < 0.15)) {
    if (cmd.throttle < 0.04) return ''
    // Pulling makes sense at speed and with power only.
    const fast = s.speed >= (coach === 'pull' ? 9.5 : 11) && cmd.throttle >= 0.6
    coach = fast ? 'pull' : s.steady ? 'steady' : 'roll'
  } else if (recorder.done || (s.ground && recorder.result.duration > 3) || recorder.result.duration > 25) coach = 'done'
  else if (height < 5) coach = coach === 'ease' ? 'ease' : 'climb'
  else coach = cmd.throttle > 0.6 ? 'ease' : 'done'
  return coach === 'done' ? '' : afterText.takeoff[sticks.on || television || configured() ? 'sticks' : 'keys'][coach]
}
function reset(auto = false, final = false) {
  pendingFinal = aftermath = film = null
  asked = false
  $('count').hidden = true
  trail = []
  // Placed again, the aircraft tries the same challenge again.
  if (auto || final || challenge?.plane !== settings.plane || challenge?.field !== clubAt(settings.site)) challenge = null
  challenge?.renew()
  celebrated = 0
  final ||= !!challenge?.final
  settle()
  // The demonstration flies the aircraft as it left the factory. Its pilot was tried with those.
  const shown = auto && !tuning ? settings.plane : 0
  const model = auto ? originals[shown] : (challenge ? originals : planes)[settings.plane]
  const solution = warmApproach(model)
  if (final && !solution) {
    pendingFinal = model
    return
  }
  storeFlight()
  const options = {
    model,
    solution,
    demo: auto,
    habits: auto ? habits[shown] : null,
    final,
    aside: challenge?.aside,
    aloft: challenge?.aloft,
    field: tuning ? null : clubAt(settings.site)?.id,
    contest: !!challenge,
    site: !tuning && away() ? 'slope' : null,
    unpowered: !!challenge?.rule.silent,
    advised: cards[originals[settings.plane].category]?.slope ?? 6,
    wind: wind(),
    brake: !!settings.brake,
    guarded: !auto && !challenge && !!settings.school && !settings.schoolDamage,
    steady: !auto && !challenge && !!settings.school,
  }
  state = begin(options)
  session = new Session(state, auto, options.habits)
  pilot = session.pilot
  recorder = session.recorder
  chooseEngine()
  remote?.start(options, state)
  keyboard = neutral()
  cmd = neutral()
  keys.clear()
  sticks.reset()
  radio.disarm()
  flaps = 0
  paused = false
  messageTime = 0
  if (final && !challenge) notify(ui.finalHint, 2)
  $('field').classList.toggle('slope', !!state.site)
  $('strips').innerHTML = runwayMap(state.field ?? home)
  document.querySelector('.telemetry').classList.toggle('slope', !!state.site)
  $('status').classList.toggle('slope', !!state.site)
  climbing = 0
  coach = final || state.held ? 'done' : ''
  $('course').innerHTML = challenge ? mapOf(challenge.kind, challenge.course) :
    state.field && final ? mapOf('precision', { mark: state.aim }) : ''
  set('model', state.a.name)
  label()
}
function runwayMap({ runway, strips }) {
  const { halfLength: l, halfWidth: w, aim } = runway
  const main = `<rect x="${-l}" y="${-w}" width="${2*l}" height="${2*w}" rx="1" vector-effect="non-scaling-stroke" opacity=".8" fill="#c6d4df88"/>`
  if (!strips) return main +
    `<path d="M${1-l} 0H${l-1}" stroke-dasharray="5 6" opacity=".65"/>` +
    `<path d="M${aim} ${-w}v${2*w}" stroke="#ffe292" stroke-width="2"/>`
  return main + strips.map(({ x, y, length, width, c, s }) =>
    `<rect transform="translate(${x} ${y}) rotate(${Math.atan2(s, c) * 180 / Math.PI})" x="${-length / 2}" y="${-width / 2}" width="${length}" height="${width}" opacity=".8" fill="#c6d4df88"/>`
  ).join('')
}
function label() {
  set(
    'type',
    challenge ? challengeText.names[challenge.kind] : (categories[state.a.json.category] || ui.rc) +
      ' · ' +
      lengthValue(state.a.wing.span, 2),
  )
}
reset()
const views = [ui.pilot, ui.follow, ui.chase, ui.cockpit]
function switchView() {
  settings.camera = (settings.camera + 1) % views.length
  notify(ui.viewPrefix + views[settings.camera])
}
let sequence = false
function bindNext(next, ignoreAxis) {
  const codes = series
  if (next >= codes.length) {
    if (codes.length < 3) open()
    else open('bindings', codes.length + 1)
    return
  }
  sequence = true
  index = next
  menu = 'bind'
  radio.nav = 'blocked'
  radio.bind(codes[index], ignoreAxis)
  renderMenu()
}
// Its keys come first in the texts once one of them has been pressed.
let remoteUsed = false
let newMode = null,
  trial = null
function keepChannels() {
  radio.confirm()
  settings.touchMode = radio.preferred = radio.config.mode
  settings.modeAsked ||= 1
  save('settings', settings)
}
// Between two flights: the definition comes back, and a level that was too heavy goes down.
function settle() {
  if (auto.landed()) rememberLevel()
  // Placing the aircraft or changing the level is not flying: the next pictures do not count.
  skipped = 3
}
// Every level shows the same demonstration flight, one after the other.
function startTuning() {
  const steps = LEVELS.map((_, level) => ({ level }))
  // Compare with the flight calculated on another core, on the best level found.
  if (portable && !remoteFailed && navigator.hardwareConcurrency > 1) steps.push({ engine: remote ? 1 : 2 })
  open()
  tuning = new Tuning(steps, pace.period)
  reset(true)
}
function stopTuning() {
  tuning = null
  reset()
}
function endStep() {
  // Pictures in the air complete those of the ground.
  for (let i = 0; i < 3; i++) tuning.probes.push(measure())
  const cost = remote ? remote.cost : spent.time / Math.max(0.1, spent.flown)
  tuning.record({ ...rhythm.summary(pace.period), beside: !!remote, cost }, lastResult, pace.period)
  if (tuning.done) {
    picture.trial = { period: pace.period, advice: advise(tuning.results, pace.period), results: tuning.results }
    save('picture', picture)
    open('tuning')
  } else reset(true)
}
// The hangar closes on the page it was opened from: the welcome page, the flight or the menu.
let hangarFrom = '',
  // The workshop opens from the hangar, from the menu or with its own key.
  workshopFrom = '',
  // Where it will open once the sticks are set up.
  hangarNext = '',
  // The first flight after it still has to ask about the sticks.
  askMode = false
function openHangar(from = menu) {
  hangarFrom = from
  open('hangar')
}
function closeHangar() {
  if (hangarFrom === 'main') openAt('main', labels.hangar)
  else if (hangarFrom === 'welcome') {
    // The welcome page belongs to the light first script, so the site starts again on it.
    storeFlight()
    guard.disable()
    window.history.replaceState(null, '', location.pathname + location.search + '#welcome')
    location.reload()
  } else open()
}
function open(page = '', cursor = 0, single) {
  if (!page && hangarNext) {
    const from = hangarNext
    hangarNext = ''
    if (radio.wizard?.done) keepChannels()
    openHangar(from)
    return
  }
  if (!page && askMode && !pilot) {
    askMode = false
    if (!settings.modeAsked) {
      openModes('open')
      // The aircraft is chosen, the answer leads to the flight.
      hangarNext = ''
      return
    }
  }
  if (tuning && !(page === 'tuning' && tuning.done)) stopTuning()
  if (!page && greet && settings.modeAsked && !pilot && !challenge) {
    greet = false
    page = 'first'
    cursor = 0
  }
  // A transmitter plugged in on that page is set up first, then the choice comes back.
  if (menu === 'first' && page && page !== 'first') greet = true
  if (page) pendingFinal = aftermath = null
  if (page && film) endFilm()
  if (workshop) {
    workshop.close()
    workshop = null
  }
  if (menu === 'hangar' && (page === 'modes' || page === 'calibration')) hangarNext = hangarFrom
  if (page === 'main') hangarNext = ''
  if (page === 'main') lookForUpdate()
  if (page === 'workshop' && menu !== page) workshopFrom = menu
  hangar = page === 'hangar' ? new Hangar(planes, originals, settings.plane, settings.site) : null
  if (page === 'workshop')
    workshop = new Workshop(originals[settings.plane], () => {
      if (menu === 'workshop') renderMenu()
    })
  // Leaving the last page keeps the measured channels. Only an unfinished setup is dropped.
  if (radio.wizard?.done && page !== 'try' && page !== 'calibration') keepChannels()
  if (radio.wizard && page !== 'try') radio.cancel()
  if (menu === 'bind') radio.learning = null
  sequence = false
  if (menu && !page && radio.id) centerRadio = true
  // A stick still held from the flight or the previous page must not answer here.
  radio.nav = 'blocked'
  radio.answer = null
  dirty = true
  if (page !== 'modes') rescued = false
  menu = page
  index = cursor
  shown = ''
  keys.clear()
  sticks.release()
  $('overlay').hidden = !menu
  document.body.classList.toggle('paged', !!menu)
  if (menu === 'calibration') {
    keyboard.throttle = 0
    radio.begin(single, single ? undefined : newMode ?? settings.touchMode)
    newMode = null
  }
  trial = menu === 'try' || menu === 'verify' ? ready(originals[settings.plane]) : null
  if (menu) renderMenu()
}
// The channels are known and tried. Offer a spare switch for pause and restart. A gamepad
// goes through every function, as it has many buttons.
function finishSetup() {
  const game = radio.wizard.type === 'game'
  const spare = radio.buttons.length || radio.axes.length > 4
  keepChannels()
  if (!spare) {
    open()
    notify(ui.radioReady, 4)
    return
  }
  series = game ? Object.keys(functions) : ['KeyP', 'KeyR']
  bindNext(0)
}
let series = Object.keys(functions)
function adjust(prop, min, max, inc = 1, fn = String, action = () => {}) {
  // A field may require more clearance than the saved pilot setback.
  const current = () => prop === 'setback' ? Math.max(min, settings[prop]) : settings[prop]
  return [
    () => fn(current()),
    (dir) => {
      let next = +(current() + dir * inc).toFixed(3)
      settings[prop] = next > max ? min : next < min ? max : next
      action()
      save('settings', settings)
    },
  ]
}
// Expo on roll and pitch that belongs to the aircraft in use, from its file or from the player.
// A key for each aircraft: backups accept only numbers among the settings.
const softness = () => {
  const { category, expo = 0 } = originals[settings.plane]
  return settings['expo.' + category] ?? expo
}
const planeExpo = () =>
  option(ui.planeExpo, [
    () => pct(softness()),
    (dir) => {
      const next = +(softness() + dir * 0.05).toFixed(2)
      settings['expo.' + originals[settings.plane].category] = next > 0.8 ? 0 : next < 0 ? 0.8 : next
      save('settings', settings)
    },
  ])
const row = (name, label, run) => ({ name, label, run })
// Actions of the hangar. Flying is one key away from the chosen aircraft.
function fromHangar(what) {
  if (settings.site !== hangar.place) {
    settings.site = hangar.place
    save('settings', settings)
  }
  if (!what) return renderMenu()
  if (what === 'aircraft' || what === 'field') return openContribution(what)
  if (what === 'challenge') return openChallenges(hangar.index)
  if (what === 'about') return openPlace(hangar.index)
  settings.plane = hangar.index
  const there = hangar.away(),
    advised = what === 'advised' && hangar.card()[there ? 'slope' : 'wind']
  if (what === 'advised' && there) Object.assign(settings, { slopeWind: advised, gust: 0.15, hour: 15 })
  else if (what === 'advised') Object.assign(settings, { wind: advised, direction: 0, gust: advised ? 0.15 : 0, hour: 15 })
  save('settings', settings)
  Hangar.used(originals[settings.plane].category)
  reset(what === 'demo')
  open(what === 'workshop' ? 'workshop' : '')
  if (what === 'advised') notify(hangarText.adviceUsed, 3)
  else if (what === 'fly' && there) notify(slopeText.welcome, 6)
}
// What to provide for an aircraft or a club field, between the square of the hangar and a form.
let offered = 'aircraft'
function openContribution(kind) {
  offered = kind
  copied = false
  unopened = ''
  open('contribute')
}
function closeContribution() {
  openHangar(hangarFrom)
  hangar.offer(offered)
  renderMenu()
}
// `part` is the section of the page above the row.
const contributionRows = () => {
  const { form, mail, copy, pages } = contributeText,
    form_ = formLink(offered),
    write = mailLink(contributeText, offered),
    other = otherKind(offered),
    inside = (part, list) => list.map((item) => ({ ...item, part }))
  return [
    ...inside(1, linked
      ? [
          row(form, '↗', () => visit(form_, form_.replace(/^https:\/\//, ''))),
          ...(write ? [row(mail, '›', () => (location.href = write))] : []),
          row(copy, copied ? '✓' : '', () =>
            copySheet(contributeText, offered).then((done) => {
              copied = done
              if (menu === 'contribute') renderMenu()
            })),
        ]
      : []),
    ...inside(2, linked ? supportRows() : []),
    ...inside(3, [row(pages[other].title, '›', () => openContribution(other)), row(ui.back, '←', closeContribution)]),
  ]
}
// The sheet of the club field chosen in the hangar.
let viewed = 0
function openPlace(plane) {
  viewed = plane
  unopened = ''
  open('place')
}
function closePlace() {
  openHangar(hangarFrom)
  hangar.show(viewed, 'about')
  renderMenu()
}
const bare = (url) => url.replace(/^https:\/\/(www\.)?/, '')
const placeClub = () => clubPages.filter(({ name }) => name === placeAt(settings.site).club)
const placeRows = () => {
  const { map } = placeAt(settings.site)
  return [
    ...(linked
      ? [row(hangarText.field.map, 'openstreetmap.org ↗', () => visit(map, bare(map))), ...clubRows(placeClub())]
      : []),
    row(ui.back, '←', closePlace),
  ]
}
// Pages read from their top, with rows among or after the text.
const reading = () => menu === 'contribute' || menu === 'place'
// The list shows the challenges of the chosen place.
const slopeListed = (plane) => settings.site === 1 && !!originals[plane].launch
const listed = (plane) => list(originals[plane].category, slopeListed(plane), clubAt(settings.site))
function openChallenges(plane, main = false) {
  challenged = plane
  fromMain = main
  const at = listed(plane).findIndex(({ kind }) => plane === challenge?.plane && kind === challenge.kind)
  open('challenges', Math.max(0, at))
}
function startChallenge(kind) {
  const { category } = originals[challenged]
  settings.plane = challenged
  save('settings', settings)
  Hangar.used(category)
  challenge = Object.assign(new Challenge(category, kind, clubAt(settings.site)), { plane: challenged })
  reset()
  open()
}
// The aircraft stays where it is, and flies on without a score.
function leaveChallenge(again) {
  challenge = null
  if (again) reset()
  open()
}
const option = (name, [label, change]) => ({ name, label: '‹  ' + label() + '  ›', change })
const configured = () => radio.id && radio.config.map
const stickMode = () => (configured() ? radio.config.mode : settings.touchMode)
// A stick page opens after this answer, or the page it came from.
let modeNext = '',
  moreModes = false,
  modeTouched = false,
  // A key or a finger has answered on this page: the sticks do not change it any more.
  modeByHand = false,
  modeAge = 0
function openModes(next) {
  // Asked once. An answer given by hand holds. Sticks alone have no other way to correct
  // theirs, so they are asked again.
  if (next === 'calibration' && settings.modeAsked === 2) {
    newMode = stickMode()
    open('calibration')
    return
  }
  modeNext = next
  const mode = stickMode()
  moreModes = mode > 2
  modeTouched = modeByHand = false
  modeAge = 0
  open('modes', mode - 1)
}
// `hand` when a key or a finger answered the question, not the sticks or the time.
function setMode(mode, hand = false) {
  settings.touchMode = radio.preferred = mode
  settings.modeAsked = hand ? 2 : settings.modeAsked || 1
  save('settings', settings)
  if (!configured()) radio.config.mode = mode
  else if (radio.config.type === 'game') {
    if (mode !== radio.config.mode) radio.remap(mode)
    radio.store()
  }
}
function chooseMode(mode, hand = true) {
  // The transmitter decides which stick moves which channel, so it is measured again.
  const measure = modeNext === 'calibration' || (configured() && radio.config.type === 'rc' && mode !== radio.config.mode)
  setMode(mode, hand)
  if (measure) open('calibration')
  else if (modeNext === 'controls') openAt('controls', ui.mode)
  else open()
}
// Sticks alone, before their channels are known. Any wide movement changes the choice,
// and stillness confirms it. With a key or a finger at hand, stillness needs a first move.
let hands = false
const answersAlone = () => menu === 'modes' && radio.id && modeNext === 'calibration' && (!configured() || rescued)
let rescued = false
const modeDelay = () => (modeTouched ? 5 : 9)
function modesByStick(elapsed) {
  if (!answersAlone()) return
  if (modeByHand) return
  modeAge += elapsed
  if (radio.motion.flick && modeAge > 0.5) {
    modeTouched = true
    index = (index + 1) % 4
    moreModes ||= index > 1
    renderMenu()
  } else if ((modeTouched || !hands) && Math.min(radio.motion.still, modeAge) > modeDelay()) chooseMode(index + 1, false)
}
const throttleSide = (mode) => (modes[mode - 1].indexOf('throttle') < 2 ? ui.throttleLeft : ui.throttleRight)
// Replacement data waiting for confirmation on the backup page.
let incoming = null,
  dataNote = ''
function chooseBackup() {
  // Browsers open a file only in response to a finger, a mouse or a key.
  if (navigator.userActivation && !navigator.userActivation.isActive) {
    dataNote = ui.needsGesture
    return
  }
  dataNote = ui.noFile
  backup.choose((text) => {
    try {
      incoming = backup.parse(text, (d) => {
        sheet(d, false)
        if (d.landing) sheet(d, true)
      })
      dataNote = ''
    } catch {
      incoming = null
      dataNote = ui.badFile
    }
    if (menu === 'data') {
      index = 0
      renderMenu()
    }
  })
}
function dataRows() {
  if (incoming)
    return [
      row(ui.replaceData, '↵', () => {
        try {
          // These two choices belong to the device, not to the pilot.
          const { detail, engine } = settings
          if (incoming.data.settings) Object.assign(incoming.data.settings, { detail, engine })
          backup.restore(localStorage, incoming.data)
          location.reload()
        } catch {
          incoming = null
          dataNote = ui.fullStorage
        }
      }),
      row(ui.cancel, '↶', () => {
        incoming = null
      }),
    ]
  return [
    row(ui.exportData, 'JSON', () => {
      const date = new Date()
      backup.download(
        backup.collect(localStorage, date),
        ui.backupName + date.toISOString().slice(0, 10) + '.json',
      )
      dataNote = ui.exported
    }),
    row(ui.importData, '›', chooseBackup),
    row(ui.back, '←', () => openAt('controls', ui.data)),
  ]
}
function touchRows() {
  return [
    option(ui.mode, [
      () => settings.touchMode + throttleSide(settings.touchMode),
      (dir) => setMode(1 + ((settings.touchMode + dir + 3) % 4), true),
    ]),
    option(ui.stickTravel, adjust('touchSize', 55, 120, 5, (x) => Math.round(x) + ui.pixels)),
    option(ui.stickExpo, adjust('touchExpo', 0, 0.8, 0.05, pct)),
    planeExpo(),
    option(
      ui.fullscreen,
      adjust(
        'fullscreen',
        0,
        1,
        1,
        (x) => (x ? ui.yes : ui.no),
        () => settings.fullscreen || leaveFullscreen(),
      ),
    ),
    row(ui.back, '←', () => openAt('extras', ui.touchScreen)),
  ]
}
function openAt(page, name) {
  open(page)
  index = Math.max(
    0,
    rows().findIndex((r) => r.name === name),
  )
  renderMenu()
}
let draft, languageError = ''
function displayRows() {
  const change = (title, key, values, show = x => x) => option(title, [
    () => show(draft[key]),
    dir => { draft[key] = values[(values.indexOf(draft[key]) + dir + values.length) % values.length] },
  ])
  return [
    change('◎ ' + labels.language, 'language', ['', ...codes], c => languages[c]?.label || labels.browser),
    change(labels.altitude, 'distance', distances),
    change(labels.velocity, 'speed', speeds),
    row(labels.save, '↵', async () => {
      const code = resolveLanguage(draft.language, navigator.languages)
      const pending = draft
      try {
        if (code !== display.code && !(await fetch(asset(code + '.js'))).ok) throw Error()
        if (menu !== 'language' || pending !== draft) return
        storeFlight()
        save('settings', settings)
        save('display', pending)
        window.history.replaceState(null, '', location.pathname + location.search)
        location.reload()
      } catch {
        languageError = labels.unavailable
        renderMenu()
      }
    }),
    row(ui.back, '←', () => openAt('extras', labels.language)),
  ]
}
// What is needed once in a while. The language stays recognizable for somebody who cannot read the rest.
const extras = () => '◎ ' + labels.extras
// How many aircraft the player has never tried.
const freshAircraft = () => {
  const n = Hangar.fresh(originals)
  return n ? '<small>' + n + ' ' + hangarText.freshCount[+(n > 1)] + '</small> ' : ''
}
function rows() {
  if (menu === 'contribute') return contributionRows()
  if (menu === 'place') return placeRows()
  if (menu === 'guide') return [row(ui.back, '←', () => openAt('extras', labels.guide))]
  if (menu === 'install') return [row(ui.back, '←', () => openAt('extras', labels.install))]
  if (menu === 'share') return [...shareRows(), row(ui.back, '←', () => openAt('extras', ui.share))]
  if (menu === 'news') return [row(ui.back, '←', () => openAt('main', releaseText(ui)))]
  if (menu === 'language') return displayRows()
  if (menu === 'data') return dataRows()
  if (menu === 'modes')
    return [
      ...(moreModes ? [1, 2, 3, 4] : [1, 2]).map((mode) =>
        row(ui.modeNames[mode - 1] + ' <small>' + ui.modeShort + mode + '</small>', layoutPicture(mode), () => chooseMode(mode)),
      ),
      ...(moreModes
        ? []
        : [
            row(ui.otherModes, '›', () => {
              moreModes = true
            }),
          ]),
    ]
  if (menu === 'challenges')
    return [
      ...listed(challenged).map(({ kind, best, stars }) =>
        row(challengeText.names[kind], (best == null ? '' : '<small>' + score(kind, best) + '</small> ') + starsOf(stars), () => startChallenge(kind)),
      ),
      ...(challenge ? [row(challengeText.leave, '×', () => leaveChallenge(true))] : []),
    ]
  if (menu === 'result')
    return [
      row(challengeText.again, 'R', () => {
        reset()
        open()
      }),
      row(challengeText.others, '›', () => openChallenges(settings.plane)),
      ...(canRewind() ? [row(afterText.rewind, afterText.rewindNote, giveBack)] : []),
      state.broken || state.ground ? row(challengeText.free, '↵', () => leaveChallenge(true)) : row(challengeText.goOn, '↵', () => leaveChallenge()),
    ]
  if (menu === 'credits') return [row(ui.diagnostic, '›', () => open('diag')), ...(linked ? [...supportRows(), ...clubRows()] : [])]
  if (menu === 'tuning') {
    const { level, engine } = picture.trial.advice
    return [
      row(ui.tuning.use + ui.levels[level] + (engine ? ui.engineNow[engine - 1] : ''), '✓', () => {
        settings.detail = level
        if (engine) settings.engine = engine
        save('settings', settings)
        open()
        notify(ui.tuning.used + ui.levels[level], 4)
      }),
      row(ui.again, '↻', startTuning),
      row(ui.tuning.keep, '←', () => openAt('conditions', ui.tuning.row)),
    ]
  }
  if (menu === 'try') {
    const w = radio.wizard
    if (!w) return []
    return [
      ...(w.other
        ? [
            row(ui.exchange + w.other, '↔', () => {
              radio.exchange()
              index = 0
            }),
          ]
        : []),
      row(ui.goodSticks, '✓', finishSetup),
      row(ui.again, '↻', () => {
        newMode = w.mode
        open('calibration')
      }),
    ]
  }
  if (menu === 'touch') return touchRows()
  if (menu === 'workshop')
    return workshop.rows((model) => {
      planes[settings.plane] = model
      reset()
      open()
    })
  const env = () => {
    if (!pilot) {
      // A new wind can move an aircraft waiting to depart, never one in flight.
      if (state.field?.reverse && !challenge && !recorder.active && !recorder.done && !state.broken &&
          (state.held || (state.ground && Math.hypot(state.vx, state.vy) < 0.3 && !state.climbed)) &&
          direction(state.field, wind()) !== state.runwaySign) {
        reset()
        return
      }
      act('conditions', {
        wind: wind(),
        guarded: !challenge && !!settings.school && !settings.schoolDamage,
        steady: !challenge && !!settings.school,
        brake: !!settings.brake,
      })
      if (recorder.active && !recorder.done && conditions(state) !== recorder.result.conditions)
        recorder.result.mixed = true
    }
  }
  if (menu === 'first')
    return [1, 0].map((school) =>
      row(school ? afterText.easy + ' <small>' + afterText.easyNote + '</small>' : afterText.real, '›', () => {
        Object.assign(settings, presetOf(school), { school })
        save('settings', settings)
        reset()
        open()
      }),
    )
  if (menu === 'ratings') {
    const d = visible[selected]
    return [
      ...criteria.map((label, i) =>
        option(label, [
          () => (d.ratings[i] ? d.ratings[i] + ' / 5' : '—'),
          (dir) => {
            d.ratings[i] = ((d.ratings[i] || 0) + dir + 6) % 6
            save('flights', history)
          },
        ]),
      ),
      row(ui.returnToSheet, '↵', () => open('sheet', 2)),
    ]
  }
  if (menu === 'sheet') {
    if (!visible.length) return [row(ui.back, '↵', () => open())]
    const d = visible[selected]
    const date = d.saved
      ? new Date(d.saved).toLocaleString(ui.locale, {
          day: '2-digit',
          month: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
        })
      : ui.ongoing
    return [
      option(ui.flight + (selected + 1) + ' / ' + visible.length, [
        () => date,
        (dir) => {
          selected = (selected + dir + visible.length) % visible.length
          sheetPage = ending(visible[selected]) ? 2 : 0
        },
      ]),
      option(ui.measurements, [
        () => [ui.thisFlight, ui.medians, d.crash ? afterText.crash : ui.landing][sheetPage],
        (dir) => {
          const count = ending(d) ? 3 : 2
          sheetPage = (sheetPage + dir + count) % count
        },
      ]),
      row(ui.rateFlight, d.ratings.filter(Boolean).length + ' / 6', () => open('ratings')),
      row(recorder.done ? ui.reposition : ui.resume, '↵', () => {
        if (recorder.done) reset()
        open()
      }),
      ...(canRewind() ? [row(afterText.rewind, afterText.rewindNote, giveBack)] : []),
    ]
  }
  if (menu === 'conditions')
    return [
      option(ui.time, adjust('hour', 6, 20, 1, hours)),
      option(
        away() ? slopeText.wind : ui.wind,
        adjust(away() ? 'slopeWind' : 'wind', 0, away() ? 12 : 10, 0.5, (x) => speedValue(x), env),
      ),
      ...(away() ? [] : [option(
        ui.direction,
        adjust(
          'direction',
          0,
          345,
          15,
          (x) => x + '°' + ({ 0: ui.facing, 90: ui.fromRight, 180: ui.fromBack, 270: ui.fromLeft }[x] || ''),
          env,
        ),
      )]),
      option(ui.turbulence, adjust('gust', 0, 0.6, 0.05, pct, env)),
      ...(state.a.prop.folding
        ? []
        : [
            option(
              ui.idleProp,
              adjust('brake', 0, 1, 1, (x) => (x ? ui.braked : ui.free), env),
            ),
          ]),
      option(ui.pilotZoom, adjust('pilotZoom', 0, 0.5, 0.05, pct)),
      option(
        ui.loupe,
        adjust('loupe', 0, 2, 1, (x) => ui.loupeChoices[x]),
      ),
      option(
        ui.follow,
        adjust('zoom', 0.6, 2, 0.1, (x) => ui.multiplier + fmt(x)),
      ),
      option(
        ui.map,
        adjust('map', 0, 1, 1, (x) => (x ? ui.inFlight : ui.hidden)),
      ),
      option(
        ui.resolution,
        adjust(
          'detail',
          0,
          4,
          1,
          (x) => ui.levels[x] || ui.automatic + ' · ' + ui.levels[auto.level],
          () => {
            // Choosing it again forgets the levels that failed.
            if (automatic()) auto = new Auto(auto.level)
          },
        ),
      ),
      row(ui.tuning.row, '›', startTuning),
      option(
        ui.verticalField,
        adjust('fieldAngle', 39, 69, 1, (x) => x + '°'),
      ),
      option(
        ui.setback,
        adjust('setback', state.field?.minSetback ?? 7, 15, 1, (x) => lengthValue(x, display.distance === 'm' ? 0 : 1)),
      ),
      option(
        ui.schoolDamage,
        adjust('schoolDamage', 0, 1, 1, (x) => (x ? ui.realisticDamage : ui.protected), env),
      ),
      option(ui.sound, adjust('volume', 0, 1, 0.05, pct)),
      ...(portable
        ? [
            option(
              ui.engine,
              adjust(
                'engine',
                0,
                2,
                1,
                (x) => ui.engines[x] + (x === 0 ? ui.engineNow[remote ? 1 : 0] : ''),
                () => {
                  remoteFailed = false
                  reset(!!pilot)
                },
              ),
            ),
          ]
        : []),
      row(ui.back, '←', () => open('main', 3)),
    ]
  if (menu === 'bindings') {
    return [
      ...Object.entries(functions).map(([code, name]) => {
        const bind = radio.config.bindings[code]
        const label = !bind
          ? ui.free
          : bind.axis !== undefined
            ? ui.axis + (bind.axis + 1) + (bind.both ? ui.bothWays : ui.oneWay)
            : ui.button + (bind.button + 1)
        return {
          ...row(name, label, () => {
            radio.bind(code)
            menu = 'bind'
          }),
          change: (dir) => {
            if (bind?.axis !== undefined && dir > 0) {
              bind.both = !bind.both
              radio.store()
            } else if (dir < 0) radio.assign(code, null)
          },
        }
      }),
      row(ui.guided, '›', () => {
        series = Object.keys(functions)
        bindNext(0)
      }),
      row(ui.finish, '↵', () => openAt('controls', ui.bindings)),
    ]
  }
  if (menu === 'correct') {
    return [
      ...Object.entries(names).map(([key, name]) =>
        row(name, ui.axis + (radio.config.map[key].index + 1), () => open('calibration', 0, key)),
      ),
      row(ui.back, '←', () => openAt('controls', ui.correctChannel)),
    ]
  }
  if (menu === 'controls') {
    const config = (name, key, min, max, inc, fn) =>
      option(name, [
        () => fn(radio.config[key]),
        (dir) => {
          const n = +(radio.config[key] + dir * inc).toFixed(2)
          radio.config[key] = n > max ? min : n < min ? max : n
          radio.store()
        },
      ])
    const configured = radio.id && radio.config.map
    const assistant = () => (radio.id ? openModes('calibration') : open('connect'))
    return [
      row(ui.mode, stickMode() + throttleSide(stickMode()) + '　›', () => openModes('controls')),
      option(ui.profile, [
        () => String(radio.profile) + ' / 3',
        (d) => {
          if (!radio.id) return
          const base = radio.config
          radio.select(((radio.profile + d + 2) % 3) + 1)
          if (!radio.config.map && base.map) {
            radio.config = structuredClone(base)
            radio.store()
          }
          keyboard.throttle = 0
        },
      ]),
      row(ui.wizard, configured ? ui.again : ui.configure, assistant),
      row(ui.bindings, '›', configured ? () => open('bindings') : assistant),
      row(ui.verifyInputs, '›', configured ? () => open('verify') : assistant),
      row(ui.correctChannel, '›', configured ? () => open('correct') : assistant),
      option(ui.device, [
        () => deviceType(radio.config.type),
        () => {
          radio.config.type = radio.config.type === 'rc' ? 'game' : 'rc'
          radio.disarm()
          keyboard.throttle = 0
          radio.store()
        },
      ]),
      config(ui.rate, 'speed', 0.16, 1.56, 0.1, (x) => pct(x) + ui.perSecond),
      config(ui.throttleDeadband, 'dead', 0.02, 0.32, 0.02, pct),
      config(ui.expo, 'expo', 0, 0.8, 0.05, pct),
      option(ui.keyboardExpo, adjust('keyboard', 0, 0.8, 0.05, pct)),
      planeExpo(),
      option(ui.throws, adjust('rate', 0.4, 1, 0.1, pct)),
      config(ui.deadband, 'centerDead', 0, 0.12, 0.01, pct),
      option(
        ui.keyboardTime,
        adjust('stroke', 0.1, 1, 0.1, (x) => fmt(x) + ui.seconds),
      ),
      row(ui.data, '›', () => {
        incoming = null
        dataNote = ''
        open('data')
      }),
      row(ui.back, '←', () => open('main', 4)),
    ]
  }
  if (menu === 'extras')
    return [
      row(labels.language, '◎ ' + languages[display.code].label, () => {
        draft = { language:display.language, distance:display.distance, speed:display.speed }
        languageError = ''
        open('language')
      }),
      row(workshopText.open, letter('K'), () => open('workshop')),
      ...(sticks.on ? [row(ui.touchScreen, '›', () => open('touch'))] : []),
      ...(portable ? [row(ui.tuning.row, '›', startTuning)] : []),
      ...(!shell ? [row(labels.install, '›', () => open('install'))] : []),
      row(labels.guide, '›', () => open('guide')),
      row(ui.share, '›', async () => {
        if (!linked || !(await systemSheet(flightLocale))) open('share')
      }),
      ...supportRows(),
      row(ui.credits, '›', () => open('credits')),
      row(ui.back, '←', () => openAt('main', extras())),
    ]
  if (menu !== 'main') return []
  return [
    row(state.held ? ui.launch : ui.resume, '↵', () => {
      if (state.held) act('release')
      paused = false
      open()
    }),
    {
      // A door, not a setting: the arrows still change the aircraft without going in.
      name: labels.hangar,
      label: freshAircraft() + planes[settings.plane].name + ' · ' + (categories[planes[settings.plane].category] || ui.rc) + ' ›',
      change: adjust('plane', 0, planes.length - 1, 1, String, () => reset())[1],
      door: true,
      run: () => openHangar(),
    },
    row(ui.reposition, letter('R'), () => {
      reset()
      open()
    }),
    row(ui.field, '›', () => open('conditions')),
    row(ui.controls, '›', () => open('controls')),
    row(ui.changeView, views[settings.camera], () => {
      switchView()
      open()
    }),
    row(pilot ? ui.stopDemo : away() ? slopeText.demo : ui.demo, pilot ? state.a.name : originals[settings.plane].name, () => {
      reset(!pilot)
      open()
    }),
    row(ui.help, letter('H'), () => open('help')),
    row(ui.sheet, letter('J'), () => showSheet()),
    row(ui.repeatFinal, letter('G'), () => {
      reset(false, true)
      open()
    }),
    ...(available(originals[settings.plane].category, slopeListed(settings.plane), clubAt(settings.site)).length ? [row(challengeText.title, '›', () => openChallenges(settings.plane, true))] : []),
    ...(state.a.controls.flaps && portable
      ? [
          option(ui.flapAction, [
            () => pct(flaps),
            (dir) => {
              flaps = (flaps + 1.5 + dir * 0.5) % 1.5
            },
          ]),
        ]
      : []),
    option(
      ui.preset,
      adjust(
        'school',
        0,
        1,
        1,
        (x) =>
          (settings.wind === (x ? 0 : 2.5) &&
          settings.direction === 0 &&
          settings.gust === (x ? 0 : 0.15) &&
          settings.rate === (x ? 0.7 : 1)
            ? ''
            : ui.modified) + (x ? ui.school : ui.realistic),
        () => {
          Object.assign(settings, presetOf(settings.school))
          env()
        },
      ),
    ),
    row(extras(), '›', () => open('extras')),
    ...(shell ? [row(ui.quit, '×', () => shell.quitter())] : []),
    ...releaseRows(),
  ]
}
// The last lines of the menu: which version this is, and whether a newer one waits. Reloading
// would lose a flight that is paused in the air, so it waits for the landing.
function releaseRows() {
  const flying = !pilot && !state.ground && !state.held && !state.broken
  return [
    { ...row(releaseText(ui), '›', () => open('news')), release: true },
    ...(newer
      ? [{ ...row(flying ? ui.newVersionLater : ui.newVersion, flying ? '' : '↻', flying ? () => {} : reload), release: true }]
      : []),
  ]
}
function reload() {
  storeFlight()
  save('settings', settings)
  guard.disable()
  reloadNewer()
}
// The pages of donations open beside the game. A television shows their addresses only, and never
// leaves the game.
const linked = !shell && !television
let unopened = '',
  copied = false
function visit(url, address) {
  // The sticks of a transmitter do not allow a page to open a tab.
  unopened = navigator.userActivation?.isActive === false ? address : ''
  if (!unopened) window.open(url, '_blank', 'noopener,noreferrer')
}
// Where the system has no sheet of its own: the link, then the networks, in new tabs.
const shareRows = () =>
  linked
    ? [
        row('<span class="labelled">' + copyDrawing + ui.shareCopy + '</span>', copied ? '✓' : gameAddress, () =>
          copyLink().then((done) => {
            copied = done
            unopened = done ? '' : gameAddress
            if (menu === 'share') renderMenu()
          })),
        ...shareLinks(flightLocale).map(({ name, mail, url, icon }) => ({
          name,
          icon,
          run: () => (mail ? (location.href = url) : visit(url, gameAddress)),
        })),
      ]
    : []
const supportRows = () =>
  linked
    ? supportPages.map(({ url, address }) =>
        row(ui.support, address + ' ↗', () => visit(url, address)))
    : [row(ui.support, supportPages.map(({ name }) => name).join(' · ') + ' ›', () => open('credits'))]
// The club of a designer, in the credits only.
const clubRows = (list = clubPages) => list.map(({ name, url, site, address }) => row(name, site + ' ↗', () => visit(url, address)))
// A remote control and a finger have no letters.
const letter = (key) => (television || sticks.on ? '›' : key)
const titles = {
  language: labels.language,
  install: labels.install,
  news: ui.news,
  share: ui.share,
  guide: labels.guide,
  extras: labels.extras,
  first: afterText.first,
  workshop: workshopText.title,
  main: ui.freeFlight,
  hangar: hangarText.title,
  challenges: challengeText.title,
  result: challengeText.title,
  sheet: ui.sheet,
  ratings: ui.ratings,
  conditions: ui.field,
  controls: ui.controls,
  calibration: ui.wizard,
  modes: ui.modesTitle,
  try: ui.tryTitle,
  diag: ui.diagnostic,
  tuning: ui.tuning.title,
  bindings: ui.bindings,
  bind: ui.assignment,
  correct: ui.correctChannel,
  verify: ui.verify,
  connect: ui.connection,
  help: ui.help,
  credits: ui.credits,
  data: ui.data,
  touch: ui.touchScreen,
}
function rowLabel(r) {
  if (!sticks.on || !r.change || r.door) return r.label
  const arrow = (dir, text) => '<span data-dir="' + dir + '">' + text + '</span>'
  return arrow(-1, '‹') + '<span>' + r.label.replace(/^‹ +| +›$/g, '') + '</span>' + arrow(1, '›')
}
function renderMenu() {
  set(
    'caption',
    ui.brand +
      (menu === 'main' ? ui.pauseTitle : menu === 'sheet' || menu === 'ratings' ? ui.book : menu === 'challenges' || menu === 'result' ? challengeText.caption : reading() ? labels.hangar : ui.settings),
  )
  set('title', menu === 'place' ? placeAt(settings.site).name : menu === 'contribute' ? contributeText.pages[offered].title : menu === 'challenges' ? titles[menu] + ' · ' + originals[challenged].name + (placeAt(settings.site) ? ' · ' + placeAt(settings.site).name : '') : menu === 'result' || (menu === 'main' && challenge) ? challengeText.names[challenge.kind] : titles[menu])
  $('overlay').classList.toggle('challenge', menu === 'challenges' || menu === 'result')
  $('overlay').classList.toggle('showroom', menu === 'main' || menu === 'conditions' || menu === 'workshop')
  $('overlay').classList.toggle('main', menu === 'main')
  $('overlay').classList.toggle('workbench', menu === 'workshop')
  $('overlay').classList.toggle('aircraft', menu === 'hangar')
  $('overlay').classList.toggle('adding', !!hangar?.adding)
  $('overlay').classList.toggle('trial', !!trial)
  $('overlay').classList.toggle('wide', menu === 'diag' || menu === 'tuning')
  const a = workshop?.preview.a ?? state.a
  set('nameplate', a.name)
  set(
    'specs',
    (categories[a.json.category] || ui.rc) +
      '   /   ' +
      lengthValue(a.wing.span, 2) + '   /   ' +
      number(1000 * a.mass) +
      ui.grams,
  )
  $('overlay').classList.toggle('logbook', menu === 'sheet')
  if (menu === 'hangar') {
    hangar.render($('content'))
    let foot = hangar.hint(sticks.on ? 'touch' : television || remoteUsed ? 'remote' : 'keyboard')
    if (configured() && !sticks.on && !remoteUsed) foot = stickKeys()
    set('footer', foot)
    for (const id of ['navPrevious', 'navModeDown', 'navModeUp', 'navSkip']) $(id).hidden = true
    set('navBack', ui.backButton)
    shown = 'hangar 0'
    $('more').hidden = true
    notice()
    guard.sync()
    return
  }
  // The number of the release, then the short code of this build.
  const build = releases[0].version + ' · ' + version
  let html = '',
    foot = configured() && !sticks.on && !remoteUsed ? '' : say('keys')
  if (menu === 'credits') {
    const shownRows = rows().map(
      (r, i) => '<div data-row="' + i + '" class="row ' + (i === index ? 'active' : '') + '">' + r.name + '<b>' + r.label + '</b></div>',
    )
    html =
      shownRows.join('') +
      (linked ? '' : supportPages.map(({ address }) => '<div class="row">' + ui.support + '<b>' + address + '</b></div>').join('')) +
      '<p>' + ui.supportText + '</p>' +
      thanked(ui, linked ? 1 : null).outerHTML +
      (linked ? '' : clubPages.map(({ address }) => '<p>' + address + '</p>').join('')) +
      ui.creditsText +
      (version ? '<p>' + ui.version + build + (offline ? ui.offlineReady : '') + '</p>' : '') +
      (portable
        ? '<p>' + ui.deviceCost + Math.round(cost) + ui.costUnit + (flightFps ? ' · ' + flightFps + ui.costImages : '') + '</p>'
        : '')
    foot = say('creditsKeys')
    document.querySelector('article').scrollTop = 0
  } else if (menu === 'help') {
    const mode = stickMode()
    const layout = modes[mode - 1].map((k) => names[k])
    const drawing = '<div class="corner">' + layoutPicture(mode) + '<span>' + ui.modeNames[mode - 1] + '</span></div>'
    const letters = { throttle: labels.throttlePair, elevator: '↓ / ↑', aileron: '← / →', rudder: labels.rudderPair }
    const helpRadio = [
      [ui.leftPad, layout[0] + ' · ' + layout[1]],
      [ui.rightPad, layout[2] + ' · ' + layout[3]],
      [ui.gestureText, cornerArrows(mode)],
      // The remote control does the same without waiting, so its page needs fewer lines.
      ...ui.radioHelpRows.slice(remoteUsed ? 2 : 0),
    ]
    const helpTouch = [
      [ui.leftPad, layout[0] + ' · ' + layout[1]],
      [ui.rightPad, layout[2] + ' · ' + layout[3]],
      ...ui.touch.help,
    ]
    const help = sticks.on
      ? helpTouch
      : configured() && portable
        ? [...(remoteUsed ? [ui.television.remoteHelp] : []), ...helpRadio]
      : television
        ? ui.television.help
        : [
      [ui.workshop, 'K'],
      [ui.throttleKeys, ui.throttleLetters],
      [ui.cut, ui.space],
      [ui.pitch, '↓ / ↑'],
      [ui.ailerons, '← / →'],
      [ui.yaw, ui.yawKeys],
      [ui.zoom, ui.zoomKeys],
      [ui.viewReset, ui.viewKeys],
      [ui.pauseStats, ui.pauseKeys],
      [ui.flapsRates, ui.flapKeys],
      [ui.menuDevices, ui.menuKeys],
    ]
    if (!portable)
      for (const side of [0, 2])
        help.unshift([
          (side ? ui.leftPad : ui.rightPad),
          modes[mode - 1].slice(2 - side, 4 - side).map((k) => names[k] + ' ' + letters[k]).join('　'),
        ])
    html = drawing + help.map(([k, v]) => '<div class="row">' + k + '<b>' + v + '</b></div>').join('')
    foot = say('tutorial')
  } else if (menu === 'connect') {
    html = ui.plugIn + (portable ? ui.plugInMobile : '')
    foot = say('escapeHint')
  } else if (menu === 'calibration') {
    if (!radio.wizard || radio.wizard.done) return
    const { action, title, step } = radio.describe()
    html =
      ui.modePrefix +
      radio.wizard.mode +
      throttleSide(radio.wizard.mode) +
      ui.channel +
      step +
      ui.of +
      radio.wizard.order.length +
      '</p><strong>' +
      title +
      '</strong><h2>' +
      action +
      '</h2>' +
      diagram(radio)
    foot = sticks.on ? ui.touch.hold : television ? ui.television.hold : ui.hold + ui.previous
    // Older Android browsers expose only four of the transmitter's channels.
    if (portable && radio.axes.length === 4 && radio.wizard.stage === 1 && radio.wizard.delay < -7)
      foot = ui.fourChannels
    const left = SETUP_WAIT - radio.motion.still
    if (!hands && left < 15) foot = ui.leaving + Math.ceil(Math.max(0, left)) + ui.seconds
  } else if (menu === 'diag') {
    html = report(diagnosis())
    foot = configured() ? ui.holdBack : say('escapeHint')
  } else if (menu === 'verify') {
    html =
      diagram(radio) +
      Object.entries(names)
        .map(
          ([k, n]) =>
            '<div class="row">' +
            n +
            ui.axisShort +
            (radio.config.map[k].index + 1) +
            '<b>' +
            pct(k === 'throttle' && radio.config.type === 'game' ? radio.stick : radio.sample[k]) +
            '</b></div>',
        )
        .join('')
    foot = ui.holdBack
  } else if (menu === 'bind') {
    html = '<strong>' + functions[radio.learning?.code] + ui.assignAction + diagram(radio)
    foot = sequence ? say('guidedHint') : say('duplicate')
  } else {
    const lines = rows().map(
      (r, i) =>
        '<div data-row="' +
        i +
        '" class="row ' +
        (r.release ? 'release ' : '') +
        (i === index ? 'active' : '') +
        '">' +
        r.name +
        (sticks.on && r.change && !r.door ? '<b class="steps">' : '<b>') +
        rowLabel(r) +
        '</b></div>',
    )
    // The version closes the page, below the text about the presets.
    const last = menu === 'main' ? rows().filter((r) => r.release).length : 0
    html = lines.slice(0, lines.length - last).join('')
    if (menu === 'workshop') {
      html = workshop.summary() + html
      foot = workshop.hint()
      if (foot === workshopText.cancel) foot = say('cancelWorkshop') || foot
    }
    if (menu === 'news') {
      html += notes(ui, flightLocale.news, version).outerHTML
      foot = say('escapeHint')
    }
    if (menu === 'share') {
      // The logos, three by three. Their names show for the selected one and under the mouse.
      const logo = ({ name, icon }, i) =>
        icon
          ? '<div data-row="' + i + '" class="row icon ' + (i === index ? 'active' : '') + '" role="link" aria-label="' + name + '">' + icon + '</div>'
          : ''
      if (linked) html = lines[0] + '<div class="icons">' + rows().map(logo).join('') + '</div>' + lines.at(-1)
      // A television shows the address, to be typed on a phone.
      if (!linked) html = '<p><strong>' + gameAddress + '</strong></p>' + html
      foot = say('escapeHint')
    }
    if (menu === 'contribute') {
      // The text, with the rows of each section under it.
      const items = rows()
      html = [...dossier(contributeText, offered, linked ? '' : gameAddress + '/?contribute=' + offered), '']
        .map((part, i) => (part && part.outerHTML) +
          (i === 2 && !linked ? supportPages.map(({ address }) => '<p>' + address + '</p>').join('') : '') +
          lines.filter((_, k) => items[k].part === i).join(''))
        .join('')
      foot = sticks.on ? '' : contributeText[television || remoteUsed ? 'pageRemoteKeys' : 'pageKeys']
    }
    if (menu === 'place') {
      const place = placeAt(settings.site)
      html = placeSheet(hangarText.field, place).outerHTML +
        // A television shows the addresses, to be opened on a phone.
        (linked ? '' : [bare(place.map), ...placeClub().map(({ address }) => address)].map((address) => '<p class="address">' + address.replaceAll('&', '&amp;') + '</p>').join('')) +
        html
      foot = sticks.on ? '' : contributeText[television || remoteUsed ? 'pageRemoteKeys' : 'pageKeys']
    }
    if (menu === 'guide') {
      html += firstFlight(labels, television).outerHTML
      foot = say('escapeHint')
    }
    if (menu === 'install') {
      html += '<p><strong>' + (offline ? ui.offlineReady.replace(/^.*?· /,'') : labels.pending) +
        '</strong></p><p>' + labels.installSteps + '</p><p>' + labels.offlineSteps + '</p>'
      foot = say('escapeHint')
    }
    if (menu === 'language' && languageError) foot = languageError
    if (menu === 'main') {
      html += away() ? '<p>' + slopeText.presets + '</p>' : afterText.presets
      html += '<div class="releaseLine">' + lines.slice(lines.length - last).join('') + '</div>'
      if (index === 1) foot = say('hangarHint')
    }
    if (menu === 'sheet') {
      const d = visible[selected]
      const median = sheetPage === 1
      // The result above, the next flight below, and only the measurements move between them.
      const [top, body] = sheetParts(median ? medianSheet(history, d) : d, sheetPage === 2)
      const lines = html.split('<div data-row=').slice(1).map((line) => '<div data-row=' + line)
      if (d)
        html =
          '<div class="top">' + top + '</div><div class="scroll">' + body + lines.slice(0, 3).join('') +
          '</div><div class="bottom">' + lines.slice(3).join('') + '</div>'
      else html = top + html
      foot = median ? ui.compareHint : say(sheetPage === 2 ? 'landingHint' : 'missingHint')
    }
    if (menu === 'challenges' && sticks.on) foot = challengeText.touchHint
    if (menu === 'challenges') html += challengeNote(listed(challenged)[index])
    if (menu === 'result') html = challengeResult() + html
    if (menu === 'ratings') foot = say('ratingsHint')
    if (menu === 'first') html += '<p>' + [afterText.easyText, afterText.realText][index] + '</p><p>' + afterText.firstText + '</p>'
    if (menu === 'modes') {
      html = '<p>' + ui.modesText + '</p>' + html + (radio.id ? '<p>' + ui.modesRadio + '</p>' : '') + (touchable && upright.matches ? '<p>' + afterText.landscape + '</p>' : '')
      foot = modeFoot()
    }
    if (menu === 'try') {
      const w = radio.wizard
      html =
        diagram(radio, true) +
        (w.other ? '<p class="warn">' + ui.otherSticks + w.other + '.</p>' : '<p>' + (w.type === 'rc' ? ui.tryText : ui.relative) + '</p>') +
        html
      foot = ui.holdAnswers + answerText()
    }
    if (menu === 'bindings') foot = say('bindingHint')
    if (menu === 'controls') {
      html += '<p id="device"></p>'
      if (index === 0) foot = ui.modesRadio
      if (index === 1) foot = ui.profileHint
      if (index === 7 || index === 8) foot = ui.springHint
      if (rows()[index]?.name === ui.planeExpo) foot = originals[settings.plane].name + ' · ' + ui.planeExpoHint
    }
    if (menu === 'conditions') html += away() ? '<p>' + slopeText.windHint + '</p>' : ui.terrainHint
    if (menu === 'tuning') {
      const { period, advice, results } = picture.trial
      html =
        '<p class="limit">' + verdict(advice, period) + '</p>' + table(results, period, advice) +
        '<p>' + [card.chip, ui.tuning.screen + number(1000 / period, 1) + ' Hz', ui.tuning.missed].join(' · ') + '</p>' +
        html
    }
    if (menu === 'touch' && rows()[index]?.name === ui.planeExpo) foot = originals[settings.plane].name + ' · ' + ui.planeExpoHint
    if (menu === 'touch') html += ui.touchHint
    if (menu === 'data') {
      const d = incoming
      const count = (n, [one, many]) => n + ' ' + (n > 1 ? many : one)
      html =
        '<p>' +
        (d
          ? ui.backupOf +
            (d.date && !isNaN(d.date) ? d.date.toLocaleDateString(ui.locale) : '—') +
            ' · ' +
            [count(d.radios, ui.radioCount), count(d.aircraft, ui.planeCount), count(d.flights, ui.flightCount)].join(
              ', ',
            ) +
            '.</p><p>' +
            ui.replaceWarning
          : ui.dataText) +
        '</p>' +
        html +
        '<p>' +
        dataNote +
        '</p>'
    }
  }
  const moved = $('content').querySelector('.scroll')?.scrollTop
  $('content').innerHTML = html
  if (moved && shown.split(' ')[0] === menu) $('content').querySelector('.scroll').scrollTop = moved
  // A finger may be scrolling. Move the page only when the selection moves.
  const place = menu + ' ' + index
  if (sticks.on && shown.split(' ')[0] !== menu) $('content').scrollTop = 0
  // The last row brings the text below it.
  if (!sticks.on && menu !== 'credits' && $('content').lastElementChild?.tagName === 'P' && index === rows().length - 1 && shown !== place) $('content').scrollTop = 1e5
  // This page is read from its top, its rows come after the text.
  if ((!sticks.on || shown !== place) && (!reading() || shown.split(' ')[0] === menu))
    document.querySelector('.row.active')?.scrollIntoView({ block: 'nearest' })
  shown = place
  showMore()
  if (sticks.on) {
    const steps = menu === 'calibration'
    $('navPrevious').hidden = !steps && menu !== 'try'
    $('navModeDown').hidden = $('navModeUp').hidden = !steps
    $('navSkip').hidden = !(menu === 'bind' && sequence)
    set('navBack', menu === 'main' ? ui.closeMenu : ui.backButton)
  }
  if (copied) foot = menu === 'contribute' ? contributeText.copied : ui.shareCopied
  if (unopened) foot = ui.supportOpen + unopened
  // Every page says which stick answers.
  if (configured() && !sticks.on && !trial && !['diag', 'calibration', 'modes'].includes(menu) && !foot.includes(ui.choose))
    foot += (foot && '\n') + stickKeys()
  set('footer', foot)
  notice()
  if ($('device')) set('device', radio.id || (radio.few ? ui.fewAxes[0] + radio.few + ui.fewAxes[1] : ui.connectHint))
  guard.sync()
}
// A sign at the bottom while a part of the list is still below.
function showMore() {
  const area = $('content').querySelector('.scroll') || $('content')
  $('more').hidden = !menu || menu === 'hangar' || area.scrollHeight - area.scrollTop - area.clientHeight < 12
  // On the sheet the list ends above the rows that stay.
  const below = $('content').querySelector('.bottom')
  $('more').style.top = below ? -below.offsetHeight + 'px' : ''
  set('moreText', afterText.more + ' ▾')
}
addEventListener('scroll', showMore, true)
// What the chosen challenge asks for, and the values of the stars.
function challengeNote(chosen) {
  if (!chosen) return ''
  const { kind, limits, best, former } = chosen
  const { speed } = new Challenge(originals[challenged].category, kind, clubAt(settings.site)).wind
  return (
    '<div class="goal"><img alt="" src="' + asset('avion-' + originals[challenged].category + '.webp') + '"><div><p>' +
    challengeText.goals[kind] + (clubAt(settings.site)?.course.area ? ' ' + challengeText.area : '') + '</p><p class="limits">' +
    limits.map((value, i) => '<span>' + starsOf(i + 1) + ' ' + score(kind, value).replace(/[.,]0+ /, ' ') + '</span>').join('') +
    '</p><p class="small">' + challengeText.conditions +
    (speed ? hangarText.windOf + speedValue(speed) : hangarText.calmAir) + '. ' +
    (best == null ? challengeText.noRecord : challengeText.record + score(kind, best) + '.') +
    (former == null ? '' : ' ' + challengeText.formerRecord + score(kind, former) + '.') + '</p></div></div>'
  )
}
function challengeResult() {
  const { kind, value, failed, stars, limits, best, before } = challenge
  if (failed) return '<div class="score"><strong>' + challengeText.missed + '</strong><p>' + failed + '</p></div>'
  const next = stars < 3 ? score(kind, limits[stars]).replace(/[.,]0+ /, ' ') + challengeText.need.replace('{stars}', '★'.repeat(stars + 1)) : ''
  return (
    '<div class="score">' + starsOf(stars) + '<strong>' + score(kind, value) + '</strong><p>' +
    [best ? challengeText.newRecord : challengeText.record + score(kind, before) + '.', next].filter(Boolean).join(' · ') +
    '</p></div>'
  )
}
// The stick movements that work in the menus, for the current mode.
function stickKeys() {
  const layout = modes[stickMode() - 1]
  const stick = (axis) => (layout.indexOf(axis) < 2 ? ui.leftPad : ui.rightPad)
  return (
    stick('elevator') + ' ↑ ↓ ' + ui.choose + ' · ' + stick('aileron') + ' ← → ' + ui.setValue + ' · ' +
    stick('rudder') + ' → ' + ui.validate + ', ← ' + ui.goBack
  )
}
const answerText = () => {
  const a = radio.answer
  if (!a) return ''
  const limit = a.key.startsWith('Arrow') ? HOLD.move : HOLD.answer
  return ' · ' + ui.holding + fmt(Math.max(0, limit - a.time)) + ui.seconds
}
function modeFoot() {
  if (answersAlone() && !modeByHand) {
    const left = modeDelay() - Math.min(radio.motion.still, modeAge)
    return ui.flick + (modeTouched || !hands ? ui.stillness + Math.ceil(Math.max(0, left)) + ui.seconds : '')
  }
  if (configured() && remoteUsed && !sticks.on) return say('keys') + '\n' + stickKeys()
  return configured() && !sticks.on ? stickKeys() : (modeNext === 'open' ? ui.changeLater : '') + say('keys')
}
// Say why a transmitter does nothing. Null when it works, or is not a transmitter.
function troubleText() {
  const t = radio.trouble(!!menu || paused || state.broken)
  if (!t || (menu && radio.waiting < 1)) return ''
  if (t.kind === 'unset') return ui.radioUnset
  if (t.kind === 'asleep') return ui.moveThrottle
  const layout = modes[radio.config.mode - 1]
  const at = layout.indexOf(t.axis)
  const where = ' (' + (at < 2 ? ui.leftPad : ui.rightPad).toLowerCase() + ', A' + (t.index + 1) + ')'
  const action = { lost: ui.channelLost, center: ui.channelOff, spring: ui.springOff, throttle: ui.throttleHigh }[t.kind]
  return (
    names[t.axis] + where + (t.kind === 'lost' ? '' : ' ' + pct(t.value ?? 0)) + ' · ' + action + (radio.waiting > 4 ? ui.rescue : '')
  )
}
function notice() {
  const text = menu && !['modes', 'calibration', 'try', 'verify', 'diag', 'bind'].includes(menu) ? troubleText() : ''
  set('notice', text)
}
const diagnosis = () => ({
  radio,
  version: version && releases[0].version + ' · ' + version,
  offline,
  cost,
  card,
  picture: lastResult,
  level: ui.levels[level()] + (automatic() && !tuning ? ' (' + ui.automatic + ')' : ''),
  period: pace.period,
  rhythm: rhythm.summary(pace.period),
  beside: !!remote,
  mode: stickMode(),
  trouble: troubleText(),
})
function previousChannel() {
  radio.previous()
  menu = 'calibration'
  renderMenu()
}
function action(key) {
  dirty = true
  unopened = ''
  copied = false
  // Anything that stops a flight stops the trial. Other keys wait for its end.
  if (tuning && !menu) {
    if (['Escape', 'Menu', 'KeyP'].includes(key)) {
      open('main')
      notify(ui.tuning.stopped, 4)
    }
    return
  }
  if (aftermath && !menu && ['Enter', 'Escape', 'Menu', 'Space', 'KeyJ'].includes(key)) {
    endAftermath()
    return
  }
  // Only the menu, the hangar and a new start interrupt the film.
  if (film && !menu && !['Escape', 'Menu', 'KeyO', 'KeyR'].includes(key)) return
  if (key === 'KeyK' && (!menu || menu === 'main')) {
    open('workshop')
    return
  }
  if (key === 'KeyG' && (!menu || menu === 'sheet' || menu === 'main')) {
    reset(false, true)
    open()
    return
  }
  if (menu === 'result' && key === 'KeyR') {
    reset()
    open()
    return
  }
  if (menu === 'sheet' && (key === 'KeyR' || key === 'KeyJ')) {
    if (key === 'KeyR') reset()
    open()
    return
  }
  if (key === 'Backspace' && (menu === 'calibration' || menu === 'try')) {
    previousChannel()
    return
  }
  if (menu === 'bind' && sequence && key === 'Enter') {
    bindNext(index + 1)
    return
  }
  if (menu === 'hangar' && key.startsWith('hangar-')) {
    fromHangar(hangar.touch(key))
    return
  }
  if (menu === 'hangar' && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Enter'].includes(key)) {
    fromHangar(hangar.key(key))
    return
  }
  if (key === 'KeyO' && (!menu || menu === 'main')) {
    openHangar()
    return
  }
  if (key === 'Menu') {
    open(menu ? '' : 'main')
    return
  }
  if (menu === 'diag') {
    if (key === 'Escape' || key === 'Again') open('credits')
    return
  }
  if (menu === 'verify') {
    if (key === 'Escape' || key === 'Again') openAt('controls', ui.verifyInputs)
    return
  }
  if (menu === 'try' && key === 'Again') {
    newMode = radio.wizard.mode
    open('calibration')
    return
  }
  // Only a transmitter reaches this without the menu, once its sticks are centered.
  if (state.broken && !menu && key === 'Enter') key = 'KeyR'
  if (['help','credits','install','guide','news'].includes(menu) && (key === 'ArrowDown' || key === 'ArrowUp')) {
    const area = television || sticks.on ? $('content') : document.querySelector('article')
    // The credits have a few lines to choose from, above the text.
    const next = index + (key === 'ArrowDown' ? 1 : -1)
    if (menu === 'credits' && area.scrollTop < 1 && rows()[next]) {
      index = next
      renderMenu()
      return
    }
    area.scrollBy(0, key === 'ArrowDown' ? 110 : -110)
    return
  }
  if (menu === 'credits') {
    if (key === 'Escape') openAt('extras', ui.credits)
    if (key === 'Enter') {
      rows()[index].run()
      renderMenu()
    }
    return
  }
  if (menu === 'calibration' && (key === 'ArrowLeft' || key === 'ArrowRight')) {
    // Channels already measured belong to the former sticks.
    newMode = 1 + ((radio.wizard.mode + (key === 'ArrowRight' ? 0 : 2)) % 4)
    if (radio.wizard.index > 0) open('calibration')
    else {
      radio.wizard.mode = newMode
      newMode = null
      renderMenu()
    }
    return
  }
  if (key === 'Calibrate') {
    if (menu === 'modes' && modeNext !== 'controls') {
      if (modeNext !== 'calibration') modeAge = 0
      modeNext = 'calibration'
      renderMenu()
    } else if (!['modes', 'calibration', 'diag'].includes(menu)) {
      rescued = !!configured()
      openModes('calibration')
    }
    return
  }
  if (key === 'Leave') {
    hangarNext = ''
    // Nobody is there to choose a first flight.
    const later = greet
    greet = false
    open()
    greet = later
    notify(ui.setupLeft, 6)
    return
  }
  if (menu) {
    if (key === 'Escape' || (key === 'KeyH' && menu === 'help')) {
      if (menu === 'workshop') {
        if (workshopFrom === 'hangar') openHangar(hangarFrom)
        else if (workshopFrom === 'extras') openAt('extras', workshopText.open)
        else openAt('main', extras())
        return
      }
      if (menu === 'hangar') {
        closeHangar()
        return
      }
      if (menu === 'contribute') {
        closeContribution()
        return
      }
      if (menu === 'place') {
        closePlace()
        return
      }
      if (menu === 'result') {
        leaveChallenge()
        return
      }
      if (menu === 'challenges') {
        if (fromMain) openAt('main', challengeText.title)
        else {
          openHangar(hangarFrom)
          hangar.show(challenged, 'challenge')
          renderMenu()
        }
        return
      }
      if (menu === 'modes') {
        if (modeNext === 'controls') openAt('controls', ui.mode)
        else if (modeNext === 'calibration') {
          // The sticks stay away from their first position. Without this the question comes back at once.
          radio.cancel()
          if (hangarNext) open()
          else openAt('controls', ui.wizard)
        }
        else chooseMode(settings.touchMode, false)
        return
      }
      if (menu === 'try') {
        open()
        notify(ui.radioReady, 4)
        return
      }
      if (menu === 'calibration' && hangarNext) {
        radio.cancel()
        open()
        return
      }
      if (menu === 'ratings') open('sheet', 2)
      else if (['main', 'help', 'sheet', 'first'].includes(menu)) open()
      else if (menu === 'guide') openAt('extras', labels.guide)
      else if (menu === 'install') openAt('extras', labels.install)
      else if (menu === 'news') openAt('main', releaseText(ui))
      else if (menu === 'share') openAt('extras', ui.share)
      else if (menu === 'language') openAt('extras', labels.language)
      else if (menu === 'extras') openAt('main', extras())
      else if (menu === 'bind') open('bindings', index)
      else if (['correct', 'bindings', 'connect', 'calibration'].includes(menu))
        openAt('controls', { bindings: ui.bindings, correct: ui.correctChannel }[menu] || ui.wizard)
      else if (menu === 'data' && incoming) {
        incoming = null
        renderMenu()
      } else if (menu === 'tuning') openAt('conditions', ui.tuning.row)
      else if (menu === 'data' || menu === 'touch')
        openAt(menu === 'data' ? 'controls' : 'extras', menu === 'data' ? ui.data : ui.touchScreen)
      else open('main', menu === 'conditions' ? 3 : 4)
      return
    }
    const items = rows()
    if (!items.length) {
      if (menu === 'help' && key === 'Enter') open()
      return
    }
    const item = items[index]
    // The arrows read the text, and choose among the rows that are on screen.
    if (reading() && ['ArrowDown', 'ArrowUp', 'Enter'].includes(key)) {
      const area = television || sticks.on ? $('content') : document.querySelector('article'),
        lines = [...document.querySelectorAll('.row')],
        { top, bottom } = area.getBoundingClientRect(),
        seen = (i) => {
          const box = lines[i]?.getBoundingClientRect()
          return box && box.top >= top - 1 && box.bottom <= bottom + 1
        },
        next = index + (key === 'ArrowDown' ? 1 : -1)
      if (key !== 'Enter' && !(seen(index) && seen(next))) {
        const before = area.scrollTop
        area.scrollBy(0, key === 'ArrowDown' ? 110 : -110)
        // The nearest row on screen is the chosen one.
        const visible = lines.map((_, i) => i).filter(seen)
        if (visible.length && !visible.includes(index)) index = key === 'ArrowDown' ? visible[0] : visible.at(-1)
        else if (seen(index) && seen(next) && area.scrollTop === before) index = next
        document.querySelector('.row.active')?.classList.remove('active')
        lines[index].classList.add('active')
        shown = menu + ' ' + index
        return
      }
      // A row out of sight is shown before it can be pressed.
      if (key === 'Enter' && !seen(index)) {
        lines[index].scrollIntoView({ block: 'center' })
        return
      }
    }
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      let order = items.map((_, i) => i)
      const logos = order.filter((i) => items[i].icon)
      if (logos.length) order = [0, ...downward(logos), items.length - 1]
      index = order[(order.indexOf(index) + items.length + (key === 'ArrowDown' ? 1 : -1)) % items.length]
    }
    if (key === 'ArrowRight' || key === 'ArrowLeft') {
      const way = key === 'ArrowRight' ? 1 : -1
      if (item.icon && items[index + way].icon) index += way
      else item.change?.(way)
    }
    if (key === 'Enter') {
      if (item.run) item.run()
      else item.change?.(1)
    }
    if (menu) renderMenu()
    return
  }
  if (
    ['Minus', 'Equal', 'NumpadAdd', 'NumpadSubtract', 'BracketRight', 'BracketLeft', 'Digit6'].includes(key)
  ) {
    const more = ['Equal', 'NumpadAdd', 'BracketRight'].includes(key)
    if (settings.camera === 0) {
      settings.pilotZoom = clamp(Math.round(settings.pilotZoom * 20 + (more ? 1 : -1)) / 20, 0, 0.5)
      notify(ui.pilotZoomPrefix + pct(settings.pilotZoom))
    } else if (settings.camera === 1) {
      settings.zoom = clamp(Math.round(settings.zoom * 10 + (more ? 1 : -1)) / 10, 0.6, 2)
      save('settings', settings)
      notify(ui.followZoomPrefix + fmt(settings.zoom))
    }
  }
  if (key === 'KeyL') {
    settings.loupe = loupeOn() ? 0 : 2
    save('settings', settings)
    notify(settings.loupe ? ui.loupeOn : ui.loupeOff)
  }
  if (key === 'Escape') open('main')
  if (key === 'KeyJ') showSheet()
  if (key === 'KeyX' && state.approachTrim) act('trim')
  if (key === 'KeyT') openAt('controls', ui.wizard)
  if (key === 'KeyV') {
    if (state.a.controls.flaps) flaps = (flaps + 0.5) % 1.5
    notify(state.a.controls.flaps ? ui.flapsPrefix + pct(flaps) : ui.noFlaps)
  }
  if (key === 'KeyB') {
    settings.rate = settings.rate > 0.7 ? 0.6 : 1
    save('settings', settings)
    notify(ui.throwsPrefix + pct(settings.rate))
  }
  if (key === 'KeyH') open('help')
  if (key === 'KeyC') switchView()
  if (key === 'KeyR') reset()
  if (key === 'Enter' && state.held) act('release')
  if (key === 'KeyI') settings.clean = !(showHud = !showHud)
  if (key === 'KeyF') stats = !stats
  // With a transmitter, the stick that validates also ends a pause.
  if (key === 'KeyP' || (key === 'Enter' && paused)) {
    paused = !paused
    radio.nav = 'blocked'
    keys.clear()
  }
  if (key === 'Space') {
    keyboard.throttle = 0
    radio.disarm()
  }
}
// Back closes the menu like Escape, and only a second one right after leaves the site.
let leaving = -Infinity
const wantsOut = () => !menu && performance.now() < leaving
function goBack() {
  const last = menu === 'main'
  action('Escape')
  if (last && !menu && !shell) {
    leaving = performance.now() + 2000
    notify(afterText.backAgain, 2)
  }
}
const guard = backGuard(wantsOut, goBack)
window.addEventListener('pointerdown', () => (hands = true), true)
// A mouse shows its pointer when it moves, and presses what a finger would.
let resting
window.addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse' || portable) return
  document.body.classList.add('mouse', 'pointing')
  clearTimeout(resting)
  resting = setTimeout(() => document.body.classList.remove('pointing'), 2500)
})
window.addEventListener('click', (e) => {
  if (portable || sticks.on || !document.body.classList.contains('mouse') || e.detail === 0) return
  const { code, row } = e.target.closest?.('[data-code],[data-row]')?.dataset || {}
  if (!code && !(row && menu)) return
  audio.unlock()
  modeByHand = true
  if (code) action(code)
  else {
    index = Number(row)
    action('Enter')
  }
})
window.addEventListener('keydown', (e) => {
  hands = true
  if (e.ctrlKey || e.altKey || e.metaKey) return
  let { code } = keyCode(e)
  if (!code) return
  const back = code === 'Escape' && e.key !== 'Escape'
  // The television application has its own line to leave, so there Back only closes the menu.
  if (back && wantsOut() && !shell) return
  e.preventDefault()
  if (e.repeat && !(portable && menu && code.startsWith('Arrow'))) return
  audio.unlock()
  if (portable) guard.enable()
  if (sticks.on && !back) touchMode(false)
  const remote = television && (back || remoteKeys.includes(code))
  modeByHand = true
  if (back && menu === 'main') goBack()
  else if (remote) fromRemote(code)
  else action(code)
  // Once a transmitter is known, a remote control never moves the aircraft.
  if (!menu && !(remote && transmitterKnown())) keys.add(code)
  guard.sync()
})
window.addEventListener('keyup', (e) => keys.delete(keyCode(e).code))
function touchMode(on) {
  sticks.on = on
  if (!on) sticks.release()
  document.body.classList.toggle('touch', on)
  if (menu) renderMenu()
}
const remoteKeys = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Enter', 'Menu', 'Escape']
const transmitterKnown = () =>
  configured() || Object.keys(localStorage).some((k) => k.startsWith('volrc.radio.') && load(k.slice(6), {})?.map)
// The remote control keeps the menus, with or without a transmitter.
function fromRemote(code) {
  remoteUsed = true
  // OK is the only other key on every remote. It opens the menu during a flight.
  if (!menu && code === 'Enter' && !state.held) code = paused ? 'KeyP' : 'Escape'
  action(code)
}
const upright = matchMedia('(orientation: portrait) and (max-width: 600px)')
const usesSticks = () => sticks.on && !configured() && !pilot
let fullscreenTried = false
touchInput(sticks, {
  accepts: (e) => e.pointerType !== 'mouse' || portable,
  flying: () => usesSticks() && !menu && !paused && !state.broken && !pendingFinal && !upright.matches,
  first: () => touchMode(true),
  tap(data) {
    modeByHand = true
    if (data?.code) action(data.code)
    else if (data?.row && menu) {
      // A finger reads the goal of a challenge first, and starts it with a second touch.
      const reading = menu === 'challenges' && index !== Number(data.row)
      index = Number(data.row)
      if (reading) renderMenu()
      else action('Enter')
    }
  },
  step(row, dir) {
    modeByHand = true
    index = row
    action(dir > 0 ? 'ArrowRight' : 'ArrowLeft')
  },
  // Sound and full screen are granted when the finger leaves the screen.
  lifted() {
    audio.unlock()
    if (portable) guard.enable()
    if (settings.fullscreen && (!menu || !fullscreenTried)) enterFullscreen()
    fullscreenTried = true
    guard.sync()
  },
})
onLeaveFullscreen(() => {
  if (!menu) open('main')
})
document.addEventListener('visibilitychange', () => {
  const hidden = document.visibilityState === 'hidden'
  if (hidden && !menu) open('main')
  audio.sleep(hidden)
})
registerOffline(() => { if (['install','credits','main'].includes(menu)) renderMenu() })
window.addEventListener('blur', () => {
  keys.clear()
  if (!menu && !settling()) open('main')
})
function commands(elapsed) {
  const down = (...codes) => Number(codes.some((c) => keys.has(c)))
  keyboard.throttle = clamp(
    keyboard.throttle +
      elapsed * radio.config.speed * (down('KeyW', 'KeyZ', 'PageUp') - down('KeyS', 'PageDown')),
    0,
    1,
  )
  if (keys.has('Space')) keyboard.throttle = 0
  const targets = {
    elevator: down('ArrowDown') - down('ArrowUp'),
    aileron: down('ArrowRight') - down('ArrowLeft'),
    rudder: down('KeyD') - down('KeyA', 'KeyQ'),
  }
  const out = neutral()
  if (
    centerRadio &&
    Math.max(Math.abs(radio.sample.elevator), Math.abs(radio.sample.aileron), Math.abs(radio.sample.rudder)) <
      0.26
  )
    centerRadio = false
  const active = radio.id && radio.config.map && radio.ready
  if (active && radio.config.type === 'game' && !centerRadio)
    keyboard.throttle = throttleStep(
      keyboard.throttle,
      radio.stick,
      radio.config.speed,
      radio.config.dead,
      elapsed,
    )
  out.throttle = active && radio.config.type === 'rc' ? radio.sample.throttle : keyboard.throttle
  out.flaps = flaps
  // One throttle value is shared, so changing from keys to touch never jumps.
  const touch = usesSticks() && sticks
  if (touch) {
    if (touch.holds('throttle')) out.throttle = keyboard.throttle = touch.sample.throttle
    else touch.sample.throttle = keyboard.throttle
  }
  const finger = touch && touch.read(settings.touchExpo, softness())
  if (keys.has('Space') || (radio.config.map && !radio.ready)) {
    out.throttle = keyboard.throttle = 0
  }
  for (const [k, value] of Object.entries(targets)) {
    const speed = (value ? 1 : 2.5) / settings.stroke
    keyboard[k] += clamp(value - keyboard[k], -elapsed * speed, elapsed * speed)
    out[k] =
      settings.rate *
      (active && !keyboard[k] && !centerRadio
        ? radio.sample[k]
        : finger && !keyboard[k]
          ? finger[k]
          : shaped(keyboard[k], k === 'rudder' ? settings.keyboard : Math.max(settings.keyboard, softness())))
  }
  // Released without its motor.
  if (challenge?.aloft) out.throttle = 0
  return out
}

// Show a pad or a button only when it does something.
function touchHud() {
  const pads = usesSticks() && !state.broken
  document.body.classList.toggle('sticks', pads)
  $('rotate').hidden = !sticks.on || !!menu || !upright.matches
  if (!sticks.on) return
  sticks.mode = settings.touchMode
  sticks.radius = Math.min(settings.touchSize, innerHeight * 0.2)
  document.body.style.setProperty('--pad', 2 * sticks.radius + 'px')
  $('goFlaps').hidden = !state.a.controls.flaps
  $('goTrim').hidden = !state.approachTrim
  $('goLaunch').hidden = !state.held
  if (frames % 10 === 0) document.body.style.setProperty('--bar', $('flightbar').offsetHeight + 'px')
  set('goPause', paused ? ui.resumeButton : ui.pauseAction)
  if (!pads) return
  for (const side of [0, 1]) {
    const [x, y] = sticks.position(side)
    const reach = sticks.radius - 21
    $('knob' + side).style.transform = 'translate(' + x * reach + 'px,' + y * reach + 'px)'
    const gas = modes[settings.touchMode - 1][2 * side + 1] === 'throttle'
    $('pad' + side).classList.toggle('gas', gas)
    set('padText' + side, gas ? ui.throttleName + ' ' + pct(cmd.throttle) : '')
  }
}
let written = -Infinity
function hud({ distance, groundInFrame, marker, loupe, heading }, now) {
  $('marker').hidden = !marker
  if (marker) {
    // Moved by the compositor, without painting the page again.
    $('marker').style.transform =
      'translate(' + marker.x.toFixed(1) + 'px,' + marker.y.toFixed(1) + 'px) translate(-50%,-50%)'
  }
  $('loupe').hidden = !loupe
  if (loupe) for (const [attr, v] of Object.entries(loupe)) $('loupe').style[attr] = v + 'px'

  $('hud').hidden = !showHud && !paused && !state.broken && !gesturing()
  $('gesture').hidden = !gesturing()
  if (gesturing()) $('gesture').innerHTML = cornerPicture(radio.config.mode, radio.held / GESTURE.full)
  const s = state
  $('attitude').hidden = groundInFrame || !!film
  if (!groundInFrame) {
    const roll = (Math.atan2(s.m[7], s.m[8]) * 180) / Math.PI
    const pitch = (Math.asin(clamp(-s.m[6])) * 180) / Math.PI
    $('level').setAttribute(
      'transform',
      'rotate(' + -roll + ') translate(0 ' + clamp(1.4 * pitch, -40, 40) + ')',
    )
    set('agl', ui.ground + lengthValue(Math.max(0, -s.z - s.floor - s.clearance)))
  }
  // Text and instruments change twenty times each second. Painting them again for every picture
  // took time from the flight on a television, and nobody reads faster.
  if (portable && now - written < 45 && !dirty) return
  written = now
  const area = challenge?.course.area
  $('map').hidden = (!area && (!settings.map || distance < 22 || settings.camera === 3)) || !!(film && loupe)
  if (!$('map').hidden) {
    const minimum = area ? Math.max(-area.left, area.right, area.far * 1.3) : 100
    const range = Math.ceil(Math.max(minimum, Math.abs(s.x) * 1.12, Math.abs(s.y) * 1.65) / 50) * 50
    const scale = 93 / range
    $('pilotDot').setAttribute('cx', s.field?.pilotX ?? 0)
    $('pilotDot').setAttribute('cy', s.site ? s.site.stand : pilotY(s.field, settings.setback))
    $('pilotDot').setAttribute('r', 3 / scale)
    $('field').setAttribute('transform', 'scale(' + scale + ')')
    $('heading').setAttribute(
      'transform',
      'translate(' +
        s.x * scale +
        ' ' +
        s.y * scale +
        ') rotate(' +
        (Math.atan2(s.m[3], s.m[0]) * 180) / Math.PI +
        ')',
    )
    set('mapRange', '± ' + lengthValue(range, 0))
  }
  set('speed', fmt(speedIn(s.speed)))
  // Relative to the pilot on the crest, so flights over the valley can have negative height.
  const height = lengthIn(-s.z - s.clearance)
  set('height', fmt(s.site && Math.abs(height) >= 0.05 ? height : Math.max(0, height)))
  set('distance', fmt(lengthIn(distance)))
  if (s.site) {
    climbing += (1 - Math.exp(-(now - climbedAt) / 400)) * (-s.vz - climbing)
    climbedAt = now
    const vertical = lengthIn(climbing)
    set('vario', (vertical > 0.05 ? '+' : vertical < -0.05 ? '−' : '') + fmt(Math.abs(vertical)))
  }
  // The angle the servo has reached, so it runs while the flaps travel. Nothing when they are in.
  const flapped = Math.round((s.surfAngle.flap * 180) / Math.PI)
  if ($('flapGauge').hidden !== !flapped) $('flapGauge').hidden = !flapped
  if (flapped) {
    set('flapName', ui.flapsPrefix.replace(/[\s·]+$/, ''))
    set('flapAngle', flapped)
    $('flapPiece').style.transform = 'rotate(' + flapped + 'deg)'
  }
  set('throttle', pct(cmd.throttle))
  $('bar').style.width = 100 * cmd.throttle + '%'
  set('charge', pct(s.charge))
  $('battery').setAttribute('d', 'M4 10h' + s.charge * 15)
  set('hour', hours())
  const from = s.runwaySign === -1 ? opposite(s.wind.fromDeg) : s.wind.fromDeg
  const label = s.site ? ui.headwind : { 0: ui.headwind, 90: ui.rightWind, 180: ui.tailwind, 270: ui.left }[from] || from + '°'
  set(
    'windValue',
    s.wind.speed
      ? ui.windPrefix + speedValue(s.wind.speed) + ' · ' + label + (s.wind.turbulence ? ui.gusts : '')
      : ui.calm,
  )
  $('wind').style.transform = 'rotate(' + (s.wind.fromDeg + 180 - heading) + 'deg)'
  set(
    'input',
    pilot
      ? ui.demoShort
      : radio.id && radio.config.map
        ? (radio.config.type === 'game' ? ui.padPrefix : ui.rcPrefix) + radio.config.mode
        : television
          ? ui.remoteControl
          : ui.keyboard,
  )
  const pos = modes[stickMode() - 1]
  for (const [id, i] of [
    ['left', 0],
    ['right', 2],
  ]) {
    const gasStick =
      radio.ready && radio.config.type === 'game' && !pilot ? -radio.stick : 1 - 2 * cmd.throttle
    const y = pos[i + 1] === 'throttle' ? gasStick : cmd.elevator
    $(id).style.transform = 'translate(' + cmd[pos[i]] * 20 + 'px,' + y * 20 + 'px)'
  }
  const alert = tuning
    ? tuning.text()
    : film
    ? film.time < FILM
      ? afterText.back
      : afterText.ready
    : aftermath
    ? ui.impact + crashName(s.crash)
    : pendingFinal
    ? ui.preparingFinal
    : s.broken
      ? ui.impact + crashName(s.crash) + (remoteUsed || !configured() || sticks.on ? say('resetHint') : '') + (configured() && !sticks.on ? ui.resetStick : '')
      : paused
        ? configured() && !sticks.on
          ? (remoteUsed ? ui.pauseBoth : ui.pauseText + ui.pauseStick)
          : say('pauseHint')
        : gesturing()
          ? ui.menuHint + fmt(Math.max(0, GESTURE.full - radio.held)) + ui.seconds
          : centerRadio && radio.id
            ? ui.recenter
            : radio.id && radio.config.map && !radio.ready
              ? radio.waiting > 1
                ? troubleText()
                : radio.config.type === 'game'
                  ? ui.release
                  : ui.lowThrottle
              : pilot
                ? ui.demoPrefix + ((s.site ? slopeText.phases : phaseNames)[cmd.phase] || ui.start)
                : messageTime > 0
                  ? info
                  : challenge && !challenge.over && challenge.text
                    ? challenge.text
                  : !s.ground && s.speed > 2 && Math.abs(s.alpha) > 0.255
                    ? ui.highAlpha
                    : slowFlight()
                      ? ui.slowFlight
                      : radio.id && !radio.config.map && radio.motion.count
                        ? ui.radioUnset
                    : stats
                      ? fps + ui.fps + Math.round(Math.max(...s.engines.map((e) => e.omega)) * 9.549) + ui.rpm
                      : ''
  const currentAlert =
    s.alertUntil > s.time
      ? (s.limitAmps > 0 && s.alertAmps >= s.limitAmps - 0.01 ? ui.limit : ui.overload) +
        ' · ' +
        Math.round(s.alertAmps) +
        ui.amps
      : ''
  set(
    'status',
    alert || failures(s.damage, s.a.gear.tailwheel) || currentAlert || (s.spared ? ui.spared : ''),
  )
  const starting =
    !recorder.active &&
    !Object.keys(s.damage).length &&
    !pilot &&
    (s.runwaySign ?? 1) * s.x < 0 &&
    Math.hypot(s.vx, s.vy) < 1.5 &&
    cmd.throttle < 0.04 &&
    !s.broken &&
    !paused
  const step = takeoffStep(s)
  const trim = state.approachTrim
  const offset = state.elevatorTrim - state.normalElevator
  const hint =
    trim && !s.broken && !s.ground
      ? state.trimActive
        ? ui.approachTrim +
          (offset > 0 ? '+' : '') +
          pct(offset) +
          (state.trimFade ? ui.trimReturn : say('disableTrim'))
        : say('enableTrim')
      : state.held
        ? say('handLaunch')
        : state.a.powerMix && cmd.throttle > 0 && !s.ground && !s.broken
          ? ui.powerMix + pct(state.normalElevator - state.a.trim.elevator)
          : step
            ? step
          : starting
            ? configured()
              ? (remoteUsed ? ui.television.menuKey : '') + ui.gestureText + cornerArrows(radio.config.mode)
              : touchable && !sticks.on
                ? ui.touchToStart
                : say('keyboardTakeoff')
            : ''
  if ($('hint').innerHTML !== hint) $('hint').innerHTML = hint
}

// The aircraft that turns in the hangar. Its shapes are built once the choice rests, so that
// walking along the line stays quick.
let turning = 0.6,
  exhibit = null,
  exhibited = -1,
  waited = 0
function turntable(elapsed) {
  turning += 0.32 * elapsed
  if (hangar.index !== exhibited) {
    waited = exhibit ? waited + elapsed : 1
    if (waited > 0.16) {
      exhibited = hangar.index
      exhibit = ready(planes[exhibited])
      waited = 0
    }
  }
  dirty = true
}
// Simulated time cannot keep up below ten images each second.
let lost = 0
const slowFlight = () => portable && lost > 0.1
// Seconds without any movement before the setup closes, for a transmitter alone.
const SETUP_WAIT = 45
function show(elapsed) {
  const page = menu === 'main' || menu === 'conditions' || menu === 'workshop'
  const there = hangar ? hangar.away() : !tuning && !!state.site
  Object.assign(look, settings, {
    turn: hangar ? turning : null,
    // Birds always soar in front of the crest.
    course: (hangar ? null : challenge?.kind) ?? (there ? 'lift' : null),
    aim: !hangar && !challenge && state.field && state.approachTrim ? state.aim : null,
    place: there,
    layout: hangar ? clubAt(hangar.place) ?? home : state.field,
    detail: level(),
    scale: automatic() && !tuning ? auto.scale : 1,
    loupe: loupeOn(),
    // The magnifier grows while the film goes back.
    closer: film ? 1.5 : 1,
    // Keep the magnifier inside the safe area and below the enlarged panels.
    safe: television ? [48 * unit, 98 * unit] : null,
  })
  lastResult = draw(
    trial ?? workshop?.preview ?? (hangar && exhibit) ?? state,
    elapsed,
    look,
    !!trial || !!hangar || (page && innerWidth >= 940),
  )
}
// The whole time of one picture, graphics chip included.
function measure() {
  draw.sync()
  const start = performance.now()
  show(0)
  draw.sync()
  return performance.now() - start
}
// Pages where the sticks move something must stay regular.
const steady = () =>
  (menu && !['calibration', 'try', 'verify', 'bind', 'diag', 'tuning', 'hangar'].includes(menu)) || (!menu && (paused || state.broken))
function followQuality(now, interval, running) {
  pace.add(interval, drew)
  // Two pictures of the same flight in a row.
  if (running && flew && !skipped) {
    rhythm.add(interval, work)
    if (automatic() && !tuning) auto.flight(interval, pace.period)
  }
  if (skipped) skipped--
  if (flew && !running) settle()
  flew = running
  if (tuning && !tuning.done) {
    const next = tuning.advance(Math.min(interval, 1000) / 1000)
    if (next === 'fly') {
      rhythm.clear()
      spent.time = spent.flown = 0
      skipped = 1
    } else if (next === 'end') endStep()
    else if (tuning.phase === 'hold' && tuning.time > 0.3) tuning.probes.push(measure())
  } else if (automatic() && !running && steady() && now - probedAt > 400 && document.visibilityState === 'visible') {
    probedAt = now
    const calculation = remote ? 0 : ((portable ? cost : 100) * pace.period) / 1000
    if (auto.calm(measure() + calculation, pace.period)) {
      rememberLevel()
      if (menu === 'conditions') renderMenu()
      dirty = true
    }
  }
}
let last = performance.now(),
  lastResult,
  cpu = 0,
  renderedAt = 0,
  dirty = true
window.addEventListener('resize', () => {
  dirty = true
})
// Read the sticks once more just before an image, so that the state it shows
// already includes them. The page is idle at that moment.
let read = performance.now(),
  heldKey = null,
  period = 16.7,
  early
// The flight waits during the menu gesture, so the pushed elevator never makes it dive.
const gesturing = () => radio.held > GESTURE.still
const flying = () => !film && !asked && tuning?.phase !== 'hold' && !menu && !paused && !pendingFinal && !gesturing() && !(sticks.on && upright.matches)
function control(now, soon = false) {
  const elapsed = clamp((now - read) * 0.001, 0, 0.1)
  read = now
  const key = pollRadio(elapsed)
  // A device that has just changed is dealt with first.
  if (!flying() || prevDevice !== radio.id) return key
  if (!pilot) cmd = commands(elapsed)
  const accepted = remote.tick(elapsed, cmd, now, soon)
  if (elapsed > 0) lost += (1 - accepted / elapsed - lost) * (1 - Math.exp(-elapsed / 2))
  return key
}
const pollRadio = (elapsed) => {
  radio.soft = softness()
  // Version 0.6.1 moved the balance of this aircraft: an elevator trim set before would make it dive.
  const { category } = originals[settings.plane]
  radio.craft = !pilot && category === 'etincelle' ? category : null
  radio.parked = state.held || (state.ground && Math.hypot(state.vx, state.vy) < 0.5)
  const key = radio.poll(elapsed, !!menu || paused || state.broken, !!trial || menu === 'diag')
  if (radio.recentred) {
    radio.recentred = false
    notify(ui.trimCentred, 9)
  }
  return key
}
function between() {
  if (remote && flying()) heldKey ??= control(performance.now(), true)
}
function frame(now) {
  const started = performance.now()
  const elapsed = clamp((now - last) * 0.001, 0, 0.1)
  const real = (now - last) * 0.001
  // One long pause weighs little, so loading does not raise the alert.
  if (real > 0 && !remote) lost += (1 - elapsed / real - lost) * (1 - Math.exp(-Math.min(real, 0.15) / 2))
  last = now
  if (now - lastFps >= 1000) {
    fps = Math.round((frames * 1000) / (now - lastFps))
    if (!menu && !paused) flightFps = fps
    frames = 0
    lastFps = now
  }
  frames++
  if (real > 0.004) period += 0.1 * (Math.min(real * 1000, 100) - period)
  clearTimeout(early)
  // A shortcut read between two images is handled with the next one.
  const waiting = heldKey
  heldKey = null
  const key = remote ? (control(started) ?? waiting) : pollRadio(elapsed)
  if (radio.remote && portable) {
    hands = modeByHand = true
    fromRemote(radio.remote)
    radio.remote = null
  }
  if (prevDevice !== radio.id) {
    if (prevDevice && (!pilot || menu)) {
      keyboard = neutral()
      open('main')
    }
    keyboard.throttle = 0
    prevDevice = radio.id
    // Phones may show built-in devices. Wait for a movement there.
    if (radio.id && menu !== 'diag' && (menu === 'connect' || (!portable && !radio.config.map))) {
      if (menu === 'modes') action('Calibrate')
      else openModes('calibration')
    }
    if (menu) renderMenu()
  }
  // Another device with the same name took over during setup.
  if (menu === 'calibration' && !radio.wizard) open('calibration')
  if (menu === 'try' && !radio.wizard) open('controls')
  if (menu === 'modes') modesByStick(elapsed)
  // Nobody can press a key: leave a setup that no longer moves.
  if (menu === 'calibration' && !hands && radio.motion.still > SETUP_WAIT) {
    action('Leave')
  } else if (menu === 'bind') {
    if (sequence && key !== 'Escape' && (!radio.learning || key === 'Enter')) {
      const code = series[index]
      bindNext(index + 1, radio.learning ? undefined : radio.config.bindings[code]?.axis)
    } else if (!radio.learning || key === 'Escape') {
      radio.nav = 'blocked'
      open('bindings', index)
    } else if (frames % 2 === 0) renderMenu()
  } else if (menu === 'calibration' && radio.wizard?.done) {
    if (radio.wizard.type && radio.wizard.order.length > 1) open('try')
    else {
      radio.confirm()
      open('correct')
    }
  } else if (key) {
    audio.unlock()
    action(key)
  } else if (['calibration', 'try', 'verify', 'modes', 'diag'].includes(menu) && frames % (menu === 'diag' ? 6 : 2) === 0) renderMenu()
  else if (menu && frames % 10 === 0) notice()
  if (hangar) turntable(elapsed)
  else if (exhibit) {
    exhibit = null
    exhibited = -1
  }
  if (trial) {
    trialPose(trial, radio.sample, settings.rate)
    dirty = true
  }
  const running = flying()
  followQuality(now, real * 1000, running)
  if (running) {
    messageTime -= elapsed
    // Asking for a closed throttle makes no sense once the pilot has opened it.
    if (info === ui.radioReady && radio.ready && cmd.throttle > 0.05) messageTime = 0
    if (remote) remote.show(now)
    else {
      if (!pilot) cmd = commands(elapsed)
      const start = performance.now()
      cmd = session.advance(elapsed, cmd, finished)
      spent.time += performance.now() - start
      spent.flown += elapsed
      recorder = session.recorder
      challenge?.watch(state, recorder.result)
    }
    keepTrail()
    // A moment to see that it is done.
    if (challenge?.over && !aftermath && !menu && (celebrated += elapsed) > 0.7) open('result')
  }
  if (film && !menu) runFilm(elapsed)
  if (aftermath && !menu && !paused && (aftermath.left -= elapsed) <= 0) endAftermath()
  // Keep polling inputs every frame even when the scenery can be reused.
  const idle =
    state.broken ||
    state.held ||
    (!state.throttle &&
      state.ground &&
      Math.hypot(state.vx, state.vy) < 0.04 &&
      state.omega < 2 &&
      !state.wind.turbulence &&
      Math.max(Math.abs(cmd.aileron), Math.abs(cmd.rudder), Math.abs(cmd.elevator)) < 0.002)
  if (dirty || !lastResult || (running && (!idle || now - renderedAt > 75))) {
    show(running ? elapsed : 0)
    renderedAt = now
    drew = true
  } else drew = false
  audio.update(state, running && !menu ? settings.volume : 0, lastResult, settings.camera === 3)
  hud(lastResult, now)
  dirty = false
  touchHud()
  if (frames % 20 === 0 && (portable || sticks.on))
    keepAwake(running || ['modes', 'calibration', 'try', 'bind', 'verify', 'diag'].includes(menu))
  work = performance.now() - started
  cpu += 0.05 * (work - cpu)
  $('perf').hidden = !stats
  if (stats && frames % 10 === 0)
    set(
      'perf',
      fps +
        ui.cpu +
        fmt(cpu) +
        ui.milliseconds +
        lastResult.calls +
        ui.calls +
        Math.round(lastResult.triangles / 1000) +
        ui.triangles +
        ui.levels[lastResult.detail] + ' · ' + lastResult.width + ' × ' + lastResult.height,
    )
  if (remote && running)
    early = setTimeout(between, Math.max(0, now + period - remote.delay - 2 - performance.now()))
  requestAnimationFrame(frame)
}
document.body.classList.toggle('television', television)
let unit = 1
function enlarge() {
  // Sizes are designed for 960 × 540, seen from the other side of the room.
  unit = clamp(Math.min(innerWidth / 960, innerHeight / 540), 0.6, 5)
  if (television) document.body.style.setProperty('--unit', unit)
}
enlarge()
window.addEventListener('resize', enlarge)
$('loading').remove()
radio.preferred = settings.touchMode
const known = Object.keys(localStorage).some((k) => k.startsWith('volrc.radio.') && load(k.slice(6), {})?.map)
const firstVisit = !settings.modeAsked && !known && !history.length
if (firstVisit) Hangar.begin()
greet = firstVisit && window.startMode === 'resume'
const showDiagnostic = () => { if (location.hash === '#diag') open('diag') }
document.body.classList.remove('boot')
// The welcome page was left by hand, so Back already belongs to the game.
if (portable && window.startMode && window.startMode !== 'resume') guard.enable()
if (window.startMode === 'touch' || (window.startMode === 'demo' && touchable)) touchMode(true)
if (window.startMode === 'demo') {
  reset(true)
  audio.unlock()
} else if (window.startMode === 'fly' && !television) {
  audio.unlock()
  if (!settings.modeAsked) setMode(settings.touchMode)
} else if (window.startMode === 'hangar') {
  if (touchable) touchMode(true)
  if (portable) askMode = !settings.modeAsked && !known
  else if (!settings.modeAsked) setMode(settings.touchMode)
  // Sticks that nobody has set up cannot choose there yet.
  if (window.startSticks && !known) {
    hangarNext = 'welcome'
    openModes('calibration')
  } else openHangar('welcome')
} else if (window.startMode === 'radio') {
  if (!known) openModes('calibration')
}
else if (location.hash === '#diag') showDiagnostic()
else if (!settings.modeAsked && !known) openModes('open')
window.addEventListener('hashchange', showDiagnostic)
requestAnimationFrame(frame)
