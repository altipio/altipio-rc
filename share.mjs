// Addresses of the sharing pages, the only place where they are written. They are plain links,
// opened by the player: no script, image or tracker comes from these sites.
// {url} is the public address of the game, {text} a short text in the language of the player.
import { slug } from './brand.mjs'
export const site = 'https://altipio.github.io/' + slug + '/'
export const networks = [
  { name: 'WhatsApp', url: 'https://wa.me/?text={text}%20{url}' },
  { name: 'Facebook', url: 'https://www.facebook.com/sharer/sharer.php?u={url}' },
  { name: 'X', url: 'https://x.com/intent/post?text={text}&url={url}' },
  { name: 'Telegram', url: 'https://t.me/share/url?url={url}&text={text}' },
  { name: 'Reddit', url: 'https://www.reddit.com/submit?url={url}&title={text}' },
  { name: 'LinkedIn', url: 'https://www.linkedin.com/sharing/share-offsite/?url={url}' },
  { name: 'Bluesky', url: 'https://bsky.app/intent/compose?text={text}%20{url}' },
  { name: 'Mastodon', url: 'https://share.joinmastodon.org/#text={text}%20{url}' },
  { mail: true, url: 'mailto:?subject={title}&body={text}%0A%0A{url}' },
]
