// The languages are the catalogues of this folder: adding one is adding its file, nothing else.
// Checks read the folder here. The build puts the resulting list in the place of this file.
// CATALOGUES names one more folder, for a trial or a test.
import { readdirSync, readFileSync } from 'node:fs'
import { language } from './fr/language.js'
const folders = [new URL('.', import.meta.url), ...(process.env.CATALOGUES ? [new URL('file:' + process.env.CATALOGUES + '/')] : [])]
export const paths = Object.fromEntries(folders.flatMap((folder) =>
  readdirSync(folder).filter((file) => /^[a-z]{2,3}(-[A-Za-z0-9]+)*\.json$/.test(file)).map((file) => [file.slice(0, -5), new URL(file, folder)])))
const { en, ...others } = Object.fromEntries(Object.entries(paths).sort(([a], [b]) => (a < b ? -1 : 1))
  .map(([code, path]) => [code, JSON.parse(readFileSync(path, 'utf8')).language]))
export default { fr: language, en, ...others }
