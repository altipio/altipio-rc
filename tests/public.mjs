// Audit only the material intended for Git. Never inspect a developer's private files.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { lstatSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const files = execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0').filter(Boolean)
const images = JSON.parse(readFileSync('docs/screens.json','utf8'))
const issues = []
const flag = (why,file) => issues.push(why+' in '+file)
const banned = [
  /(?:^|[^\w])(?:[a-z]:[\\/](?:users|documents)|\/(?:home|Users|private|srv|mnt)\/|~\/)/i,
  /[\w.%+-]+@[\w.-]+\.[a-z]{2,}/i,
  /-----BEGIN [^-]+ KEY-----/,
  /(?:github_pat_|gh[pousr]_)[a-zA-Z0-9_]{20,}/,
  /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
  /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/,
  /(?:^|\s)(?:https?:\/\/)?[\w.-]+\.(?:internal|lan|local)\b/i,
]
// Never dump matched contents in a CI log.
for (const file of files) {
  if (!/^(?:[\w.-]+\.(?:mjs|json|md)|LICENSE|NOTICE|\.gitignore|\.github\/(?:workflows|ISSUE_TEMPLATE)\/[\w.-]+|vignettes\/avion-[a-z0-9]+\.webp|src\/decor\/vinon\.webp|notices\/three.txt|docs\/[\w.-]+|(?:src|tests|physics|avions|scenarios)\/[\w./-]+\.(?:m?js|html|css|json|md))$/.test(file)
      || /(^|\/)\.(?:env|npmrc)|\.(?:pem|p12|key|crt)$|(?:^|\/)credentials[.]/i.test(file)
      || !lstatSync(file).isFile()) {
    flag('Unreviewed path',file)
    continue
  }
  const bytes = readFileSync(file)
  if (Object.hasOwn(images,file)) {
    if (createHash('sha256').update(bytes).digest('hex')!==images[file] ||
        /Exif\x00\x00|EXIF|XMP |iTXt|tEXt|zTXt/.test(bytes.toString('latin1'))) flag('Review screenshot and metadata',file)
    continue
  }
  if (bytes.includes(0)) flag('Unexpected binary',file)
  const text = bytes.toString()
  if (banned.some(rule=>rule.test(file+'\n'+text))) flag('Potential private data',file)
  if (/^(?:src|physics|avions)\//.test(file) && !file.endsWith('.md')) {
    if (/(?:https?:|wss?:)?\/\/[\w.-]+\.[a-z]{2,}|\b(?:XMLHttpRequest|sendBeacon|WebSocket|EventSource|WebTransport|RTCPeerConnection|importScripts|document\.cookie|analytics|gtag)\b/i.test(text))
      flag('External address or network API',file)
    for (const call of text.matchAll(/\bfetch\(([^\n]+)/g)) {
      if (!({
        'src/main.js': /^asset\(code \+ '\.js'\)/,
        'src/start.js': /^asset\(next \+ '\.js'\)/,
        'src/decor/horizon.js': /^asset\('vinon\.webp'\)\)$/,
        'src/sw.js': /^(url\(path\)|HOME,|request\))/,
      })[file]?.test(call[1])) flag('Unreviewed request',file)
    }
  }
  if (file.startsWith('.github/workflows/') && /secrets(?:\.|\[)|pull_request_target/.test(text)) flag('Review workflow permissions',file)
  if (file.startsWith('.github/workflows/'))
    for(const line of text.split('\n')) if (/\buses:/.test(line) && !/actions\/[\w-]+@[0-9a-f]{40}(?: |$)/.test(line)) flag('Unpinned action',file)
}
for (const file of Object.keys(images)) assert(files.includes(file),file)
assert(readFileSync('src/index.html','utf8').includes("connect-src 'self'"))
assert.deepEqual(issues,[])
assert(readFileSync('docs/share.jpg').length < 150000, 'Share card exceeds its size budget')
assert.equal(readFileSync('LICENSE','utf8').trim().split('\n')[0], 'The MIT License')
console.log(files.length, 'files checked, including',Object.keys(images).length,'reviewed images')
