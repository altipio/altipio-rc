import { name, slug, symbol } from './brand.mjs'
import { codes, languages } from './src/i18n/languages.js'
import { readCatalog, complete } from './catalog.mjs'
import { createHash } from 'node:crypto'
import { icon } from './icons.mjs'
import { readReleases } from './releases.mjs'
import { readSupporters } from './supporters.mjs'
import { readFields } from './fields.mjs'
import { copyIcon, networks, site } from './share.mjs'
import { prepareApproach } from './physics/approach.mjs'
import { handling } from './physics/navigator.mjs'
import { build } from 'esbuild'
import { chmodSync, mkdirSync, copyFileSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
const output = process.env.BUILD_DIR || 'dist'
// The pages only receive the list of the languages, not the code that reads the folder.
const plugins = [{ name: 'languages', setup: (build) => build.onLoad({ filter: /i18n[\\/]list\.js$/ }, () =>
  ({ contents: 'export default ' + JSON.stringify(languages) })) }]
const notices = ['LICENSE', 'NOTICE']
// A television keeps its first WebView for years when its store no longer updates it.
const target = 'chrome87'
mkdirSync(output, { recursive: true })
// Keep existing profile indices stable, then append any additional aircraft.
const models = readdirSync('avions')
  .filter((file) => file.endsWith('.json'))
  .sort()
const known = ['alouette', 'fleche', 'sillage', 'epervier', 'etincelle', 'mesange', 'percheron', 'raie', 'ritournelle', 'tourbillon', 'rafale4s', 'rafale6s']
const order = new Set([...known.map((name) => name + '.json'), ...models])
const fleet = Array.from(order, (file) => JSON.parse(readFileSync('avions/' + file, 'utf8')))
const data = JSON.stringify(fleet).replaceAll('<', '\\u003c')
const approaches = JSON.stringify(fleet.map((model) => prepareApproach(model)))
const habits = JSON.stringify(fleet.map((model, i) => (i ? handling(model) : null)))
const released = readReleases(readCatalog('fr').news)
const { funding, bugs, contact = '' } = JSON.parse(readFileSync('package.json', 'utf8'))
const define = { RELEASES: JSON.stringify(released), SUPPORT_PAGES: JSON.stringify(funding), SHARING: JSON.stringify({ site, networks, copyIcon }), CONTRIBUTE: JSON.stringify({ issues: bugs, contact }), FIELDS: JSON.stringify(readFields()) }
const support = { SUPPORTERS: JSON.stringify(readSupporters()) }
const boot = await build({ entryPoints:['src/start.js'], define, plugins, bundle:true, minify:true, write:false, target })
const template = readFileSync('src/index.html', 'utf8')
  .replaceAll('__NAME__', name)
  .replaceAll('__SITE__', site)
  .replace('__SYMBOL__', symbol)
  .replace('__BOOT_HASH__', createHash('sha256').update(boot.outputFiles[0].text).digest('base64'))
  .replace('<!-- start -->', () => boot.outputFiles[0].text)
const page = template.replace('<!-- fleet -->', () => data).replace('<!-- approaches -->', () => approaches).replace('<!-- habits -->', () => habits)
copyFileSync('docs/share.jpg', output + '/share.jpg')
copyFileSync('src/style.css', output + '/style.css')
await build({
  entryPoints: ['src/main.js'],
  define: { ...define, ...support, SITE_BUILD: 'true' },
  plugins,
  bundle: true,
  minify: true,
  target,
  outfile: output + '/volrc.js',
  legalComments: 'eof',
})
for (const file of notices) copyFileSync(file,output + '/' + file)
if (!readFileSync('notices/three.txt').equals(readFileSync('node_modules/three/LICENSE')))
  throw Error('Review the Three.js license and update notices/three.txt')
copyFileSync('node_modules/three/LICENSE', output + '/THREE-LICENSE.txt')
await build({
  entryPoints: ['src/analysis-worker.js'],
  plugins,
  bundle: true,
  minify: true,
  target,
  outfile: output + '/analysis.js',
})
await build({
  entryPoints: ['src/flight-worker.js'],
  plugins,
  bundle: true,
  minify: true,
  target,
  outfile: output + '/flight.js',
})
copyFileSync('src/engine-worklet.js', output + '/engine-worklet.js')

// Every path is relative, so the site installs from any folder.
const manifest = {
  id: './',
  name,
  short_name: name,
  start_url: './',
  scope: './',
  display: 'fullscreen',
  orientation: 'landscape',
  background_color: '#082829',
  theme_color: '#082829',
  icons: [
    { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: 'icon-maskable.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}
const localized = []
const english = complete(readCatalog('en'))
for (const code of codes) {
  const issues = []
  const data = complete(readCatalog(code), code === 'fr' ? undefined : english, issues)
  if (issues.length) console.warn(code, issues)
  const json = JSON.stringify({name,...data}).replaceAll('{name}', name).replaceAll('{slug}', slug)
  writeFileSync(output + '/' + code + '.js', 'window.flightLocale=' + json + '\n')
  const info = { ...manifest, description: data.page.description, lang: code, dir: languages[code].dir }
  writeFileSync(output + '/' + code + '.webmanifest', JSON.stringify(info, null, 2) + '\n')
  localized.push(code + '.js', code + '.webmanifest')
}
writeFileSync(output + '/icon-192.png', icon(192, 0.74))
writeFileSync(output + '/icon-512.png', icon(512, 0.74))
writeFileSync(output + '/icon-maskable.png', icon(512, 0.54))
writeFileSync(output + '/icon-apple.png', icon(180, 0.62))

// Pictures of the aircraft, drawn beforehand by thumbnails.mjs.
const thumbnails = fleet.map(({ category }) => 'avion-' + category + '.webp')
for (const file of thumbnails) copyFileSync('vignettes/' + file, output + '/' + file)

// Name the version after its content. Changed files get new addresses.
const hash = (content) => createHash('sha256').update(content).digest('hex')
const assets = [
  'volrc.js',
  'style.css',
  'analysis.js',
  'flight.js',
  'engine-worklet.js',
  ...localized,
  'icon-192.png',
  'icon-512.png',
  'icon-maskable.png',
  'icon-apple.png',
  ...thumbnails,
].map((file) => [file, hash(readFileSync(output + '/' + file))])
// Optional scenery is versioned, but not preloaded during installation.
copyFileSync('src/decor/vinon.webp', output + '/vinon.webp')
const horizon = hash(readFileSync(output + '/vinon.webp'))
const worker = readFileSync('src/sw.js', 'utf8').replace('__LANGUAGES__', JSON.stringify(codes))
const version = hash(JSON.stringify([page, worker, assets, horizon])).slice(0, 12)
const files = [
  ['./', null],
  ...assets.map(([file, sum]) => [
    // The manifest names its icons without a version.
    file + (/^icon-(192|512|maskable)/.test(file) ? '' : '?v=' + version),
    sum,
  ]),
]
writeFileSync(output + '/index.html', page.replaceAll('__VERSION__', version))
writeFileSync(
  output + '/sw.js',
  worker.replace('__VERSION__', version).replace('__FILES__', () => JSON.stringify(files)),
)

// A restrictive developer umask must not make a static upload unreadable.
chmodSync(output, 0o755)
export const siteFiles = [
  'index.html', 'sw.js', 'vinon.webp', 'share.jpg', 'THREE-LICENSE.txt', ...notices,
  ...assets.map(([file]) => file),
]
for (const file of siteFiles) chmodSync(output + '/' + file, 0o644)
