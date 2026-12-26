// One engine, one storefront by kind of machine: this one opens on aircraft.
// Display name, aircraft lettering, installer and archive share this setting.
export const name = process.env.APP_NAME || 'Altipio RC'
if (!/^[\p{L}\p{M}\p{N} -]{1,16}$/u.test(name)) throw new Error('Invalid APP_NAME')
export const slug = name.toLowerCase().replaceAll(' ', '-')

// Polygon coordinates on a sixteen-pixel grid, shared by the HUD and install icons.
const marks = {
  "Altipio": [[1, 13, 7, 2, 9, 2, 15, 13, 11, 11, 8, 6, 5, 11], [6, 13, 8, 10, 10, 13]],
}
export const shapes = marks[name] || marks[name.replace(/ RC$/, '')] || marks.Altipio
export const symbol = shapes.map(points => 'M' + points.join(' ') + 'Z').join('')
