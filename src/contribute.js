// The pages that explain how to offer an aircraft or a club field. Nothing is sent from here:
// a form opens in a new tab, or a sheet is copied. The build writes the addresses, see build.mjs.
import { copyLink } from './share.js'
const { issues, contact } = typeof CONTRIBUTE === 'undefined' ? { issues: '', contact: '' } : CONTRIBUTE
export const kinds = ['aircraft', 'field']
export const otherKind = (kind) => kinds[1 - kinds.indexOf(kind)]
export const formLink = (kind) => issues + '/new?template=' + kind + '.yml'
// The address of the project, never of a person. Without one the line does not show.
export const mailLink = (text, kind) =>
  contact && 'mailto:' + contact + '?subject=' + encodeURIComponent(text.pages[kind].title) + '&body=' + encodeURIComponent(sheet(text, kind))
export function sheet(text, kind) {
  const { title, required, useful } = text.pages[kind]
  const part = (name, items) => name + '\n' + items.map((item) => '- ' + item + '\n  > \n').join('')
  return title + '\n\n' + part(text.required, required) + '\n' + part(text.useful, useful)
}
export const copySheet = (text, kind) => copyLink(sheet(text, kind))
// Three parts, so that each page puts its own buttons below the second and the third.
export function dossier(text, kind, onPhone = '') {
  const page = text.pages[kind]
  const part = (...lines) => {
    const box = document.createElement('section')
    for (const [tag, content] of lines) {
      const node = document.createElement(tag)
      if (Array.isArray(content))
        for (const item of content) node.append(Object.assign(document.createElement('li'), { textContent: item }))
      else node.textContent = content
      box.append(node)
    }
    box.className = 'firstFlight dossier'
    return box
  }
  return [
    part(['p', page.intro], ['h2', text.required], ['ul', page.required], ['h2', text.useful], ['ul', page.useful],
      ['h2', text.rights], ['p', page.rights], ['h2', text.delay], ['p', text.delayText]),
    part(['h2', text.send], ['p', text.sendText], ...(onPhone ? [['p', text.onPhone], ['strong', onPhone]] : [])),
    part(['h2', page.support], ['p', text.supportText]),
  ]
}
// The light page, with an address of its own: ?contribute=aircraft or ?contribute=field.
export function showContribution({ contribute: text, page, name, ui }, kind, code, supportPages) {
  const title = text.pages[kind].title
  document.title = title + ' · ' + name
  document.querySelector('meta[name=viewport]').content = 'width=device-width, initial-scale=1'
  document.body.className = 'guidePage'
  const make = (tag, textContent, props) => Object.assign(document.createElement(tag), { textContent, ...props })
  const away = { target: '_blank', rel: 'noopener noreferrer' }
  const main = make('main', ''),
    back = make('a', '← ' + page.guideBack, { href: './?lang=' + code + '#welcome' }),
    mail = mailLink(text, kind),
    copy = make('button', text.copy, {
      onclick: async () => (copy.textContent = (await copySheet(text, kind)) ? text.copied + ' ✓' : text.copy),
    }),
    line = (...nodes) => {
      const box = make('p', '', { className: 'choices' })
      box.append(...nodes)
      return box
    }
  const [facts, send, support] = dossier(text, kind)
  main.append(
    make('b', name), back, make('h1', title), facts, send,
    line(make('a', text.form + ' ↗', { href: formLink(kind), ...away }), ...(mail ? [make('a', text.mail, { href: mail })] : []), copy),
    support,
    line(...supportPages.map(({ url, name }) => make('a', name + ' ↗', { href: url, ...away }))),
    line(make('a', text.pages[otherKind(kind)].title + ' ›', { href: './?contribute=' + otherKind(kind) + '&lang=' + code })),
  )
  document.body.replaceChildren(main)
  addEventListener('keydown', (e) => {
    if (e.key === 'Escape' || e.key === 'GoBack') back.click()
  })
}
