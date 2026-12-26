// Three functions missing from the WebView of televisions that are a few years old.
const at = {
  value(i) {
    return this[i < 0 ? this.length + i : i]
  },
  writable: true,
  configurable: true,
}
for (const { prototype } of [Array, Uint8Array, Float32Array, Float64Array])
  if (!prototype.at) Object.defineProperty(prototype, 'at', at)
if (!Object.hasOwn) Object.hasOwn = (o, key) => Object.prototype.hasOwnProperty.call(o, key)
// The game only copies plain data.
if (!globalThis.structuredClone) globalThis.structuredClone = (x) => (x === undefined ? x : JSON.parse(JSON.stringify(x)))
