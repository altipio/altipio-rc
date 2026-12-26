// People who support the project, thanked in the credits. Both values are written by the build,
// from supporters.json and the "funding" address of package.json.
const { supporters, thanks } = typeof SUPPORTERS === 'undefined' ? { supporters: [], thanks: [] } : SUPPORTERS
export const supportPage = typeof SUPPORT_PAGE === 'undefined' ? '' : SUPPORT_PAGE
// Short enough to copy from a television.
export const supportAddress = supportPage.replace(/^https:\/\/(www\.)?/, '')

// The names still shown on the day of the player, last day included, in alphabetical order.
export function shown(list, now, locale) {
  const two = (n) => String(n).padStart(2, '0')
  const today = now.getFullYear() + '-' + two(now.getMonth() + 1) + '-' + two(now.getDate())
  return list
    .filter(({ until }) => until >= today)
    .map(({ name }) => name)
    .sort((a, b) => a.localeCompare(b, locale, { sensitivity: 'base', numeric: true }))
}

// An imaginary crew, named after the aircraft, keeps the places warm. One leaves for each real name.
export const crewLeft = (crew, count) => crew.slice(0, Math.max(0, crew.length - count))

// Names are text, never HTML. The free place answers like the support line, whose row is given.
// On a television, without a row, it is only text.
export function thanked(ui, row) {
  const box = document.createElement('div')
  box.className = 'thanks'
  const add = (parent, tag, text, className) => {
    const node = document.createElement(tag)
    if (text) node.textContent = text
    if (className) node.className = className
    parent.append(node)
    return node
  }
  const names = shown(supporters, new Date(), ui.locale)
  add(box, 'h2', ui.thanks)
  if (names.length) {
    const list = add(box, 'ul', '', 'names')
    for (const name of names) add(list, 'li', name)
  }
  const crew = crewLeft(ui.crew, names.length)
  if (crew.length) {
    add(box, 'p', ui.crewText, 'also')
    const list = add(box, 'ul', '', 'crew')
    for (const name of crew) add(list, 'li', name)
  }
  const place = add(box, 'div', ui.freePlace, 'free')
  if (row != null) place.dataset.row = row
  // Apart, with their own words: these projects and people do not give money, nor endorse the game.
  for (const [kind, text] of Object.entries(ui.alsoThanks)) {
    const own = thanks.filter((entry) => entry.kind === kind).map(({ name }) => name)
    if (own.length) add(box, 'p', text + own.join(', '), 'also')
  }
  return box
}
