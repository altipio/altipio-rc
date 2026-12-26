import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { slug } from './brand.mjs'
import { siteFiles } from './build.mjs'

const filename = slug + '.zip'
if (existsSync(filename)) throw Error('Move the existing ' + filename + ' before creating another archive.')
const output = process.env.BUILD_DIR || 'dist'
// Package only the files produced by this build, even in a reused directory.
const files = [...siteFiles].sort()
if (files.some(file => !/^[a-zA-Z0-9][a-zA-Z0-9.-]*$/.test(file))) throw Error('Unexpected output file')
execFileSync('zip', ['-X', '-q', '-j', filename, ...files.map(file => output + '/' + file)])
console.log(filename)
