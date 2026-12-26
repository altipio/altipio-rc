import { page } from './i18n/index.js'
// What the graphics chip announces, for the diagnostic page and the guided trial.
export function graphics(gl) {
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const chip = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
    .replace(/^ANGLE \([^,]*, /, '')
    .slice(0, 48)
  const precision = (kind) => gl.getShaderPrecisionFormat(gl.FRAGMENT_SHADER, kind)?.precision || 0
  const has = (name) => !!gl.getExtension(name)
  return {
    chip,
    // WebGL 1 stops the game before this page.
    webgl: 2,
    depth: gl.getParameter(gl.DEPTH_BITS),
    samples: gl.getParameter(gl.SAMPLES),
    high: precision(gl.HIGH_FLOAT),
    medium: precision(gl.MEDIUM_FLOAT),
    texture: gl.getParameter(gl.MAX_TEXTURE_SIZE),
    // The game works without these. They explain differences between two devices.
    extensions: [
      ['EXT_texture_filter_anisotropic', page.anisotropy],
      ['KHR_parallel_shader_compile', page.parallel],
      ['EXT_disjoint_timer_query_webgl2', page.timer],
    ]
      .filter(([name]) => has(name))
      .map(([, label]) => label),
  }
}
export const software = (chip) => /swiftshader|llvmpipe|softpipe|software/i.test(chip)
export const oldWebgl = () => !!document.createElement('canvas').getContext('webgl')
