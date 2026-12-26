export const languages = {
  fr: { label: 'Français', dir: 'ltr' },
  en: { label: 'English', dir: 'ltr' },
  de: { label: 'Deutsch', dir: 'ltr' },
  es: { label: 'Español', dir: 'ltr' },
  it: { label: 'Italiano', dir: 'ltr' },
}
export const codes = Object.keys(languages)
export function resolveLanguage(manual, preferred) {
  if (codes.includes(manual)) return manual
  for (const tag of preferred) {
    const parts = tag.toLowerCase().split('-')
    while (parts.length) {
      const match = codes.find(code => code.toLowerCase() === parts.join('-'))
      if (match) return match
      parts.pop()
    }
  }
  return 'en'
}
export const distances = ['m','ft']
export const speeds = ['m/s','km/h','mph']
export function preferences(storage, browser) {
  let pref = {}
  try { pref = JSON.parse(storage.getItem('volrc.display')) || {} } catch {}
  const language = codes.includes(pref.language) ? pref.language : ''
  const code = resolveLanguage(language, browser)
  const us = code === 'en' && /^en-US\b/i.test(browser[0])
  return {
    code, language,
    distance: distances.includes(pref.distance) ? pref.distance : us ? 'ft' : 'm',
    speed: speeds.includes(pref.speed) ? pref.speed : us ? 'mph' : 'm/s',
  }
}
