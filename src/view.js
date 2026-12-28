import * as T from 'three'
import { field } from './decor/field.js'
import * as home from '../physics/fields/home.mjs'
import { sockAngles, paved } from '../physics/field.mjs'
import { asset, version } from './device.js'
import { aircraft } from './aircraft.js'
import { dispose } from './decor/shapes.js'
import { LEVELS, USUAL } from './decor/levels.js'
import { silhouette } from './silhouette.js'
import { courseOf, removeCourse } from './course.js'
import { framing, pilotView, pilotY } from './framing.js'
import { create, rad, clamp } from '../physics/flight.mjs'
import * as hill from '../physics/hill.mjs'

// The canvas has no transparency of its own, so the browser can hand it to the screen
// without blending it with the page behind.
function context(canvas, antialias) {
  const options = { antialias, alpha: false, depth: true, stencil: false, powerPreference: 'high-performance' }
  const gl = canvas.getContext('webgl2', options)
  if (!gl) throw new Error('webgl2')
  return gl
}
// Paint shared by every part of the aircraft, with or without reflections of the sun.
function painted(material, minSection) {
  material.fog = false
  if (material.isMeshBasicMaterial) return
  material.onBeforeCompile = (shader) => {
    shader.uniforms.minSection = minSection
    shader.vertexShader =
      `
              #ifdef MAIN_WING
                attribute vec3 sectionData;
                varying float station;
                uniform float minSection;
              #endif
              ` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
                #include <begin_vertex>
                #ifdef MAIN_WING
                  float depth=-(modelViewMatrix*vec4(position,1.)).z;
                  float extra=clamp(minSection*depth-sectionData.y,0.,.145);
                  transformed.y+=.5*sectionData.x*extra;
                  station=sectionData.z;
                #endif
`,
      )
    shader.fragmentShader =
      'uniform mat4 projectionMatrix;\n#ifdef MAIN_WING\nvarying float station;\n#endif\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
                // Compress detail when the projected chord is subpixel.
                // Keep the full paint scheme in the magnifier and close views.
                float range=length(vViewPosition);
                float wide=1.-smoothstep(3.,7.,projectionMatrix[1][1]);
                float small=smoothstep(25.,48.,range)*wide;
                vec3 ray=normalize((vec4(-vViewPosition,0.)*viewMatrix).xyz);
                float low=1.-smoothstep(.085,.15,ray.y);
                vec3 ink=vec3(.003,.005,.009)+outgoingLight*.018;
                // Merge the pale tips into a single readable patch as the
                // projected wing becomes too small to separate the panels.
                float distant=smoothstep(74.,115.,range);
                vec3 lightPaint=vec3(1.,.99,.85);
                vec3 contrast=mix(ink,mix(vec3(1.,.34,.016),lightPaint,distant),low);
                #ifdef MAIN_WING
                  small=smoothstep(12.,29.,range)*wide;
                  contrast=mix(ink,lightPaint,low*smoothstep(.70-.8*distant,.78-.8*distant,station));
                #endif
                outgoingLight=mix(outgoingLight,contrast,small);
                #include <opaque_fragment>
`,
      )
  }
}
function matte({ map, color, vertexColors, side, defines }) {
  const mat = new T.MeshLambertMaterial({ map, color, vertexColors, side })
  if (defines?.MAIN_WING) mat.defines = { MAIN_WING: 1 }
  return mat
}
export function view(canvas, detail) {
  let renderer,
    level = LEVELS[detail] || USUAL,
    cold = true
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(18, 1, 0.3, 2100)
  const updateField = field(scene, home, { paved, asset, version })
  // Antialiasing belongs to the canvas. Changing it replaces the canvas and sends the scene
  // to the graphics chip again, which only happens outside a flight.
  function start() {
    if (renderer) {
      release()
      const next = canvas.cloneNode()
      const old = renderer.getContext()
      renderer.dispose()
      old.getExtension('WEBGL_lose_context')?.loseContext()
      canvas.replaceWith(next)
      canvas = next
    }
    renderer = new T.WebGLRenderer({ canvas, context: context(canvas, level.antialias) })
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = T.PCFSoftShadowMap
    // Waiting for the verdict on each program prevents the driver from preparing several at
    // once. The result is read when all are ready.
    renderer.debug.checkShaderErrors = false
    // The picture comes back after the system has taken the graphics memory away.
    canvas.addEventListener('webglcontextrestored', () => {
      cold = true
      draw.restored?.()
    })
  }
  function release() {
    const seen = new Set()
    const drop = (x) => {
      if (seen.has(x)) return
      seen.add(x)
      x.dispose()
    }
    scene.traverse((o) => {
      if (o.geometry) drop(o.geometry)
      if (o.shadow?.map) {
        drop(o.shadow.map)
        o.shadow.map = null
      }
      for (const mat of [o.material, o.userData.rich, o.userData.plain]) {
        if (!mat) continue
        drop(mat)
        if (mat.map) drop(mat.map)
        for (const u of Object.values(mat.uniforms || {})) if (u.value?.isTexture) drop(u.value)
      }
    })
  }
  start()
  const eye = new T.Vector3(0, 1.7, 7),
    target = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  const v = new T.Vector3(),
    dir = new T.Vector3(),
    prev = new T.Vector3()
  const inset = camera.clone(),
    head = pilotView(),
    chase = new T.Vector3()
  inset.layers.set(1)
  scene.traverse((o) => {
    if (o.isLight) o.layers.enable(1)
  })
  const lens = framing()
  const minSection = { value: 0 }
  let plane,
    model,
    built,
    display,
    still,
    shade,
    groundInFrame = true,
    first = true,
    lastMode,
    ratio,
    scale = 1,
    course = { group: null, kind: null, aim: null },
    sized,
    programs = 0,
    layout = home,
    site = null
  function resize() {
    const most = Math.sqrt(level.pixels / Math.max(1, innerWidth * innerHeight))
    ratio = Math.min(devicePixelRatio, level.ratio, most) * scale
    renderer.setPixelRatio(ratio)
    renderer.setSize(innerWidth, innerHeight, false)
    camera.aspect = innerWidth / innerHeight
  }
  window.addEventListener('resize', resize)
  // Paint and shadow of the aircraft for the current level.
  function finish() {
    plane.traverse((o) => {
      const { rich } = o.userData
      if (rich) o.material = level.gloss ? rich : o.userData.plain
    })
    shade.userData.off = level.shadow > 0
    shade.visible = !shade.userData.off
  }
  function setLevel(next) {
    const other = next.antialias !== level.antialias
    level = next
    if (other) start()
    updateField.detail(level)
    if (plane) finish()
    cold = true
    resize()
  }
  // Compile every program and send every texture and shape before the flight, including
  // those of objects that are still hidden: the disc of a fast propeller, the folded blades,
  // the shadow. One pixel is enough. The first take-off stopped while this was missing.
  function warm() {
    const hidden = [],
      culled = [],
      cut = []
    scene.traverse((o) => {
      if (o.userData.off) return
      if (!o.visible) hidden.push(o)
      if (o.isMesh && o.frustumCulled) culled.push(o)
      const range = o.geometry?.drawRange
      if (range && !range.count) {
        cut.push(range)
        range.count = 3
      }
    })
    for (const o of hidden) o.visible = true
    for (const o of culled) o.frustumCulled = false
    renderer.compile(scene, camera)
    renderer.setScissor(0, 0, 1, 1)
    renderer.setScissorTest(true)
    renderer.shadowMap.needsUpdate = true
    renderer.render(scene, camera)
    renderer.setScissorTest(false)
    for (const o of hidden) o.visible = false
    for (const o of culled) o.frustumCulled = true
    for (const range of cut) range.count = 0
    sync()
    programs = renderer.info.programs.length
    cold = false
  }
  const leaving = [],
    aside = []
  function discard(old) {
    old.traverse(({ userData: { rich, plain } }) => {
      for (const mat of [rich, plain]) mat?.dispose()
      rich?.map?.dispose()
    })
    dispose(old)
  }
  // Turn the displayed aircraft on its wheels. Now and then it moves its surfaces, as a pilot
  // does before a flight.
  const moves = {}
  function present(angle) {
    const [w, x, y, z] = still.quat,
      c = Math.cos(angle / 2),
      d = Math.sin(angle / 2)
    display.quat.set([c * w - d * z, c * x - d * y, c * y + d * x, c * z + d * w])
    const df = display.a.defl,
      t = (angle / 0.32) % 9
    const wave = (from) => (t > from && t < from + 1.1 ? Math.sin(((t - from) / 1.1) * 2 * Math.PI) : 0)
    const roll = wave(5),
      pitch = wave(6.1),
      yaw = wave(7.2)
    Object.assign(moves, still.surfAngle)
    moves.elv = pitch * (pitch > 0 ? -df.elvUp : -df.elvDn)
    moves.ailR = (roll > 0 ? -df.up : -df.dn) * roll + (display.a.elevons ? moves.elv : 0)
    moves.ailL = (roll > 0 ? df.dn : df.up) * roll + (display.a.elevons ? moves.elv : 0)
    moves.rud = -yaw * df.rud
    display.surfAngle = moves
  }
  const pixel = new Uint8Array(4)
  // Wait until the graphics chip has finished everything it was given.
  function sync() {
    const gl = renderer.getContext()
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel)
  }
  const draw = (s, elapsed, settings, preview = false) => {
    const a = s.a
    const wanted = LEVELS[settings.detail] || USUAL
    scale = settings.scale || 1
    if (wanted !== level || ratio === undefined) setLevel(wanted)
    else if (sized !== scale) resize()
    sized = scale
    // The same aircraft put back on the runway keeps its shapes and its paint.
    const there = settings.place ? hill : null
    const next = there ? home : settings.layout ?? s.field ?? home
    const moved = there !== site || layout !== next
    if (moved) {
      site = there
      layout = next
      updateField.place(site, layout)
      cold = first = true
    }
    const shape = model === a ? built : JSON.stringify(a.json)
    if (model !== a) {
      model = a
      first = true
    }
    if (built !== shape) {
      built = shape
      // The former aircraft leaves after the next picture, so that both share their programs.
      if (plane) leaving.push(plane)
      plane?.removeFromParent()
      plane = aircraft(a)
      const plain = new Map()
      plane.traverse((o) => {
        o.layers.enable(1)
        if (!o.isMesh || o.material.transparent) return
        o.castShadow = true
        const rich = o.material
        if (rich.isMeshBasicMaterial) {
          rich.fog = false
          return
        }
        if (!plain.has(rich)) {
          plain.set(rich, matte(rich))
          painted(rich, minSection)
          painted(plain.get(rich), minSection)
        }
        Object.assign(o.userData, { rich, plain: plain.get(rich) })
      })
      shade = null
      cold = true
      scene.add(plane)
      display = create(a.json)
      still = { quat: [...display.quat], surfAngle: display.surfAngle, omega: display.omega, phase: display.phase }
    }
    if (!shade || moved) {
      if (shade) {
        shade.removeFromParent()
        dispose(shade)
      }
      shade = silhouette(a, updateField.sun, site && updateField.contact())
      plane.add(shade)
      finish()
      // On the slope the aircraft is shown at the edge, with the valley behind it.
      display.x = site ? -2 : -16
      display.y = site ? 1.2 : 0
    }
    const kind = settings.course ?? null
    const aim = settings.aim ?? null
    if (kind !== course.kind || course.aim !== aim || ((kind || aim != null) && moved)) {
      course.aim = aim
      course.kind = kind
      if (course.kind || aim != null) {
        if (course.group) removeCourse(course.group)
        scene.add((course.group = aim == null ? courseOf(course.kind, layout.course) :
          courseOf('precision', { ...layout.course, mark: aim })))
        cold = true
      } else course.group.visible = false // still known to the graphics chip, for the next one
    }
    if (course.kind) course.group.userData.update?.(s.time)
    if (preview) {
      display.wind = s.wind
      // The page where the sticks are tried moves the displayed aircraft.
      const { quat, surfAngle, omega, phase } = s.trial ? s : still
      display.quat.set(quat)
      Object.assign(display, { surfAngle, omega, phase })
      if (settings.turn != null) present(settings.turn)
      s = display
    }
    const [w, x, y, z] = s.quat
    plane.position.set(s.x, -s.z, s.y)
    plane.quaternion.set(x, -z, y, w)
    plane.update(s, elapsed)
    if (s.broken) plane.rotation.z -= 0.12
    eye.x = layout.pilotX ?? 0
    eye.z = site ? site.stand : pilotY(layout, settings.setback)
    const floor = (site ?? layout).height?.(s.x, s.y) ?? 0
    const distance = plane.position.distanceTo(eye)
    const mode = preview ? 4 : s.broken ? 0 : settings.camera
    const onboard = mode === 3
    const newShot = first || lastMode !== mode || prev.distanceTo(plane.position) > Math.max(4, elapsed * 65)
    dir.subVectors(plane.position, eye).normalize()
    v.set(s.vx, -s.vz, s.vy)
    groundInFrame = true
    const turntable = preview && settings.turn != null
    if (turntable) {
      // Every aircraft fits, and a big one still looks bigger than a small one.
      const reach = Math.max(a.wing.span / 2, 0.62 * (a.body.nose - a.body.rear))
      const narrow = camera.aspect < 1
      const size = (narrow ? 4.3 : 3.35) * Math.max(reach ** 0.62, 0.84 * reach)
      camera.position.set(0.5, site ? 0.17 : 0.3, 0.86).multiplyScalar(size).add(plane.position)
      camera.up.copy(up)
      camera.lookAt(plane.position)
      camera.fov = (2 * Math.atan(narrow ? 0.45 / camera.aspect : Math.max(0.5, 0.29 * camera.aspect) / camera.aspect)) / rad
    } else if (preview) {
      camera.position.set(0.86, 0.43, 1.005).multiplyScalar(a.wing.span).add(plane.position)
      camera.up.copy(up)
      camera.lookAt(plane.position)
      camera.fov = (2 * Math.atan(Math.max(0.76, 0.344 * camera.aspect) / camera.aspect)) / rad
    } else if (onboard) {
      camera.position.set(0.065, 0.138, 0).applyQuaternion(plane.quaternion).add(plane.position)
      camera.up.copy(up).applyQuaternion(plane.quaternion)
      camera.lookAt(target.set(1, -0.108, 0).applyQuaternion(plane.quaternion).add(camera.position))
      camera.fov = 75
    } else if (mode === 2) {
      const offset = target.set(-4.2, 0, 0).applyQuaternion(plane.quaternion)
      offset.y += 1.05
      if (newShot) chase.copy(offset)
      else chase.lerp(offset, 1 - Math.exp(-elapsed * 5))
      camera.position.copy(plane.position).add(chase)
      const under = Math.max(floor, (site ?? layout).height?.(camera.position.x, camera.position.z) ?? 0)
      camera.position.y = Math.max(under + 0.35, camera.position.y)
      camera.up.copy(up)
      camera.lookAt(plane.position)
      camera.fov = 52
    } else {
      camera.position.copy(eye)
      const elevation = Math.asin(clamp(dir.y))
      const azimuth = Math.atan2(dir.z, dir.x)
      const shot =
        mode === 0
          ? head(azimuth, elevation, settings.pilotZoom, camera.aspect, elapsed, newShot, settings.fieldAngle)
          : lens(distance, elevation, -v.dot(dir), v.length(), settings.zoom, camera.aspect, elapsed, newShot)
      camera.fov = shot.fov / rad
      groundInFrame = shot.groundInFrame
      const lead =
        mode === 0
          ? shot.yaw - azimuth
          : clamp(
              ((v.z * Math.cos(azimuth) - v.x * Math.sin(azimuth)) * 0.044) / Math.max(1, distance),
              -0.07 * shot.fov,
              0.07 * shot.fov,
            )
      const horizontal = Math.cos(shot.pitch)
      target
        .set(
          horizontal * Math.cos(azimuth + lead),
          Math.sin(shot.pitch),
          horizontal * Math.sin(azimuth + lead),
        )
        .add(eye)
      camera.up.copy(up)
      camera.lookAt(target)
    }
    prev.copy(plane.position)
    lastMode = mode
    first = false
    // Close to the eye, depth is precise at the expense of the hills.
    camera.near = onboard ? 0.04 : preview ? 0.18 : 0.3
    camera.updateProjectionMatrix()
    if (preview) {
      // The page covers part of the picture, on the left, or on the right in the hangar.
      const [aside, above] = turntable ? (camera.aspect < 1 ? [0, -0.42] : [0.3, -0.16]) : [-0.451, -0.11]
      camera.projectionMatrix.elements[8] = aside
      camera.projectionMatrix.elements[9] = above
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    const from = (s.wind.fromDeg || 0) * rad
    const speed = s.wind.speed || 0
    updateField(camera, {
      position: plane.position,
      time: s.time,
      windX: -Math.cos(from) * speed,
      windZ: -Math.sin(from) * speed,
      sockAngles: sockAngles(s.time, s.wind),
      hour: settings.hour,
    })
    const height = plane.position.y - floor
    shade.visible = !shade.userData.off && height < level.shadowHeight
    shade.material.uniforms.opacity.value = 0.6 * clamp((level.shadowHeight - height) / 5, 0, 1)
    if (cold) warm()
    while (leaving.length) discard(leaving.pop())
    renderer.shadowMap.autoUpdate = level.shadow > 0 && height < level.shadowHeight
    // Resolve the profile in the pilot view only. Span, shadow, magnifier
    // and contact geometry retain their original dimensions.
    minSection.value = mode === 0 ? (2 * 1.72) / (canvas.height * camera.projectionMatrix.elements[5]) : 0
    renderer.render(scene, camera)
    minSection.value = 0
    let { calls, triangles } = renderer.info.render
    let loupe, marker
    if (mode === 0 && distance > 20 && !settings.clean) {
      const p = target.copy(plane.position).project(camera)
      marker = { x: ((p.x + 1) * innerWidth) / 2, y: ((1 - p.y) * innerHeight) / 2 }
      if (settings.loupe) {
        const [edge, top] = settings.safe || [0, 70].map((y) => y + Math.round(clamp(innerWidth * 0.021, 16, 38)))
        const width = Math.round((settings.closer || 1) * (settings.safe ? Math.min(innerHeight * 0.42, innerWidth * 0.26) : Math.min(innerHeight * 0.3, innerWidth * 0.22, 280)))
        const height = Math.round(width * 0.76)
        const left =
            marker.x > innerWidth - edge - width - 28 && marker.y < top + height + 22
              ? edge
              : innerWidth - edge - width
        loupe = { left, top, width, height }
        inset.position.copy(eye)
        inset.lookAt(plane.position)
        // Preserve millimetre depth separation even when the aircraft
        // subtends only a few pixels in the wide-angle pilot camera.
        inset.near = distance - a.wing.span * 1.2
        inset.far = distance + a.wing.span * 1.2
        inset.aspect = width / height
        inset.fov = (2 * Math.atan((0.63 * a.wing.span) / distance)) / rad
        inset.updateProjectionMatrix()
        const bottom = innerHeight - top - height
        renderer.setViewport(left, bottom, width, height)
        renderer.setScissor(left, bottom, width, height)
        renderer.setScissorTest(true)
        renderer.shadowMap.autoUpdate = false
        renderer.setClearColor(scene.fog.color)
        if (level.bare)
          for (const o of scene.children) {
            if (o === plane || o.isLight || !o.visible) continue
            o.visible = false
            aside.push(o)
          }
        renderer.render(scene, inset)
        while (aside.length) aside.pop().visible = true
        renderer.setScissorTest(false)
        renderer.setViewport(0, 0, innerWidth, innerHeight)
        calls += renderer.info.render.calls
        triangles += renderer.info.render.triangles
      }
    }
    const relative = dir.subVectors(plane.position, camera.position)
    const audioDistance = Math.max(0.1, relative.length())
    const pan = relative.dot(target.setFromMatrixColumn(camera.matrixWorld, 0)) / audioDistance
    camera.getWorldDirection(target)
    return {
      mode,
      audioDistance,
      pan,
      heading: Math.atan2(target.z, target.x) / rad,
      distance,
      marker,
      loupe,
      calls,
      triangles,
      fov: camera.fov,
      detail: level.index,
      ratio,
      width: canvas.width,
      height: canvas.height,
      late: renderer.info.programs.length - programs,
      groundInFrame: onboard || groundInFrame,
    }
  }
  draw.ready = updateField.ready
  draw.sync = sync
  draw.context = () => renderer.getContext()
  draw.memory = () => ({ ...renderer.info.memory, programs: renderer.info.programs.length })
  return draw
}
