// The release on screen, its notes, and the next one waiting in the cache.
export const releases = typeof RELEASES === 'undefined' ? [] : RELEASES

// The date is that of the release, written the way of the player: month first for an American.
export function dateText(date, locale) {
  const language = locale.split('-')[0]
  const own = navigator.languages?.find((tag) => tag.startsWith(language + '-'))
  return new Intl.DateTimeFormat(own || locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(date + 'T00:00:00Z'))
}
export const releaseText = (ui, { version, date } = releases[0]) =>
  ui.version + version + ' · ' + dateText(date, ui.locale)

export function notes(ui, news, build) {
  const box = document.createElement('div')
  box.className = 'releases'
  const add = (parent, tag, text) => {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    parent.append(node)
    return node
  }
  for (const release of releases) {
    add(box, 'h2', releaseText(ui, release))
    const list = add(box, 'ul')
    for (const note of news[release.version]) add(list, 'li', note)
  }
  // Wanted in a problem report.
  add(box, 'small', ui.build + build)
  return box
}

// A version is ready once its worker has stored every file and waits behind the current one.
export function watchUpdate(registration, build, ready) {
  const { serviceWorker } = navigator
  const check = () => {
    const worker = registration.waiting
    if (!worker || !serviceWorker.controller) return
    const channel = new MessageChannel()
    // The same version waits too after a change of language.
    channel.port1.onmessage = ({ data }) => data !== build && ready()
    worker.postMessage('version', [channel.port2])
  }
  const watch = () => registration.installing?.addEventListener('statechange', check)
  registration.addEventListener('updatefound', watch)
  watch()
  check()
}

// Only ever called by the player. Without a network the waiting worker has to take over
// first, which it refuses while another tab is open.
export async function update(registration) {
  const worker = registration?.waiting
  if (worker) {
    const taken = new Promise((resolve) => {
      navigator.serviceWorker.addEventListener('controllerchange', resolve, { once: true })
      setTimeout(resolve, 2000)
    })
    worker.postMessage('activate')
    await taken
  }
  location.reload()
}
