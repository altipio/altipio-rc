// Sharing the game. The build writes the public address and the pages of the networks, see
// share.mjs. The address on screen is never the one that is shared, nothing is asked from these
// sites before the player opens one, and everything but these pages works offline.
const { site, networks, copyIcon } = typeof SHARING === 'undefined' ? { site: '', networks: [], copyIcon: '' } : SHARING
const drawing = (path, box = 24) =>
  `<svg viewBox="0 0 ${box} ${box}" aria-hidden="true"><path fill="currentColor" d="${path}"/></svg>`
export const copyDrawing = drawing(copyIcon)
// The logos stand in rows of three. Up and down follow the columns, one after the other, so that
// two directions of a stick are enough to reach them all.
export const downward = (list) => list.map((_, i) => list[((i * 3) % list.length) + Math.floor((i * 3) / list.length)])
export const address = site.replace(/^https:\/\//, '').replace(/\/$/, '')
export function shareLinks({ ui, name }, { url, list } = { url: site, list: networks }) {
  const words = { url, text: ui.shareText, title: name }
  return list.map(({ name, mail, url, icon, box }) => ({
    name: mail ? ui.shareMail : name,
    mail: !!mail,
    icon: drawing(icon, box),
    url: url.replace(/\{(\w+)\}/g, (_, key) => encodeURIComponent(words[key])),
  }))
}
// The sheet of the system, on phones and tablets. False when the list has to take its place.
export async function systemSheet({ ui, name }) {
  if (!navigator.share || !matchMedia('(pointer: coarse)').matches) return false
  try {
    await navigator.share({ title: name, text: ui.shareText, url: site })
    return true
  } catch (e) {
    // Closed by the player, or already open.
    return ['AbortError', 'InvalidStateError'].includes(e.name)
  }
}
export async function copyLink(text = site) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    // Older browsers, and pages without HTTPS.
    const back = document.activeElement,
      box = document.createElement('textarea')
    box.value = text
    box.readOnly = true
    box.style.cssText = 'position:fixed;top:0;opacity:0'
    document.body.append(box)
    box.select()
    let done = false
    try {
      done = document.execCommand('copy')
    } catch {}
    box.remove()
    back?.focus?.({ preventScroll: true })
    return done
  }
}
