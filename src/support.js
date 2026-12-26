// The pages of donations, written by the build from the "funding" list of package.json.
// They are plain links: nothing is asked from these sites before the player opens one.
const names = { 'github.com': 'GitHub Sponsors', 'www.tipeee.com': 'Tipeee' }
export const describe = (url) => ({
  url,
  name: names[new URL(url).hostname],
  // Short enough to copy from a television.
  address: url.replace(/^https:\/\/(www\.)?/, ''),
})
export const supportPages = (typeof SUPPORT_PAGES === 'undefined' ? [] : SUPPORT_PAGES).map(describe)
