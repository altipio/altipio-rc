// Links to share the game: public address only, official pages, a short text in five languages.
import assert from 'node:assert/strict'
import { copyIcon, networks, site } from '../share.mjs'
import { address, downward, shareLinks } from '../src/share.js'
import { readCatalog } from '../catalog.mjs'
import { codes } from '../src/i18n/languages.js'
import { readFileSync } from 'node:fs'

assert.equal(site, JSON.parse(readFileSync('package.json', 'utf8')).homepage)
assert.equal(address, '', 'only the build knows the addresses')
for (const path of [copyIcon, ...networks.map(({ icon }) => icon)]) assert.match(path, /^M[\d\sa-zA-Z.,-]+$/)
assert.deepEqual(downward([1, 2, 3, 4, 5, 6, 7, 8, 9]), [1, 4, 7, 2, 5, 8, 3, 6, 9])
assert.equal(networks.length % 3, 0, 'whole rows')
const hosts = ['wa.me', 'www.facebook.com', 'x.com', 't.me', 'www.reddit.com', 'www.linkedin.com', 'bsky.app', 'share.joinmastodon.org', '']
for (const code of codes) {
  const { ui } = readCatalog(code)
  assert(ui.shareText.length < 130 && !/https?:/.test(ui.shareText), code)
  const links = shareLinks({ ui, name: 'Altipio RC' }, { url: site, list: networks })
  assert.deepEqual(links.map(({ url }) => new URL(url).hostname), hosts)
  for (const { name, url, icon } of links) {
    assert(/^<svg [^<>]+><path [^<>]+><\/svg>$/.test(icon) && !/http/.test(icon), name)
    const { search, hash, protocol } = new URL(url),
      values = [...new URLSearchParams(hash ? hash.slice(1) : search).values()].join('\n')
    assert(name && (protocol === 'https:' || protocol === 'mailto:') && !/[{}]/.test(url), url)
    // Exactly one address in each, and the text wherever the page accepts one.
    assert.equal(values.split(site).length, 2, url)
    assert.equal(values.includes(ui.shareText), !['Facebook', 'LinkedIn'].includes(name), url)
  }
}
console.log('Links to share the game OK')
