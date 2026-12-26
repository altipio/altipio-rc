import * as T from 'three'
import { texture, mesh } from './shapes.js'
const { cos, sin, PI } = Math
export function random(initial) {
  let seed = initial
  return () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
}

// Two periodic fields and a channel of fine aggregate, shared by sky and land.
export function noiseMap() {
  const rand = random(93943)
  const n = 512
  const map = texture(n, n, (c) => {
    const image = c.createImageData(n, n)
    for (let i = 0; i < n * n; i++) {
      image.data[4 * i + 2] = rand() * 255
      image.data[4 * i + 3] = 255
    }
    const ease = (x) => x * x * (3 - 2 * x)
    for (let channel = 0; channel < 2; channel++) {
      const values = new Float32Array(n * n)
      for (let k = 4; k <= n; k *= 2) {
        const grid = Float32Array.from({ length: k * k }, () => rand() - 0.5)
        const weight = (4 / k) ** (channel ? 0.43 : 0.7)
        for (let y = 0; y < n; y++) {
          const v = (y * k) / n,
            row = Math.floor(v),
            t = ease(v - row),
            next = (row + 1) % k
          for (let x = 0; x < n; x++) {
            const u = (x * k) / n,
              i = Math.floor(u),
              s = ease(u - i),
              j = (i + 1) % k
            values[y * n + x] +=
              weight *
              ((grid[row * k + i] * (1 - s) + grid[row * k + j] * s) * (1 - t) +
                (grid[next * k + i] * (1 - s) + grid[next * k + j] * s) * t)
          }
        }
      }
      for (let i = 0; i < values.length; i++)
        image.data[4 * i + channel] = 128 + values[i] * (channel ? 132 : 166)
    }
    c.putImageData(image, 0, 0)
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 1
  map.colorSpace = T.NoColorSpace
  return map
}
export const palette = `
 uniform vec3 haze,zenith,sun,skyLight,beam;
 vec3 skyColor(vec3 ray){
   float sunCos=max(0.,dot(ray,sun));
   float glow=sunCos*sunCos*sunCos;
   glow*=glow;
   return mix(haze,zenith,1.-exp(-max(0.,ray.y)*4.7))+vec3(.31,.185,.092)*glow;
 }
 vec4 mist(vec3 delta){
    float r=length(delta);
    return vec4(skyColor(delta/r),1.-exp(-.000115*r-.00000112*r*r));
 }
`
export function daylight(scene) {
  const uniforms = {
    noise: { value: noiseMap() },
    haze: { value: new T.Color() },
    zenith: { value: new T.Color() },
    skyLight: { value: new T.Color() },
    beam: { value: new T.Color() },
    clock: { value: 0 },
    breeze: { value: new T.Vector2() },
    sun: { value: new T.Vector3() },
  }
  const sky = mesh(
    scene,
    new T.SphereGeometry(1600, 32, 20),
    new T.ShaderMaterial({
      uniforms,
      defines: { DETAIL: 2 },
      side: T.BackSide,
      depthWrite: false,
      vertexShader: `varying vec3 ray;
    void main(){ray=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `
    ${palette}
    uniform sampler2D noise;
    uniform vec2 breeze;
    uniform float clock;
    varying vec3 ray;
    void main(){
      vec3 d=normalize(ray);
      vec3 base=skyColor(d);
      #if DETAIL>0
      vec2 uv=d.xz*.35/(.12+max(.0,d.y))-.00054*clock*breeze;
      vec2 a=texture2D(noise,uv).rg;
      #if DETAIL>1
      float w=texture2D(noise,uv*2.7+.0007*clock).g;
      float b=texture2D(noise,uv-.017*sun.xz).r;
      float lit=smoothstep(-.11,.105,a.r-b+.58*(w-.47));
      #else
      float w=.5,lit=.62;
      #endif
      float density=.6*a.r+.34*a.g+.15*w;
      vec3 cloud=mix(.82*haze,.81*beam+.29*skyLight,lit);
      float amount=smoothstep(.56,.735,density)*smoothstep(.015,.16,d.y);
      base=mix(base,cloud,amount);
      #endif
      float disc=smoothstep(.99993,.999985,dot(d,sun));
      gl_FragColor=vec4(mix(base,vec3(1.,.98,.86),disc),1.);
      #include <colorspace_fragment>
      // Half a shade of fixed grain hides the steps of a smooth gradient.
      gl_FragColor.rgb+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.;
    }`,
    }),
  )
  sky.renderOrder = 10
  const dome = new T.HemisphereLight(),
    direct = new T.DirectionalLight()
  scene.add(dome, direct, direct.target)
  scene.fog = new T.FogExp2('#e8e4d8', 0.0016)
  const sun = uniforms.sun.value
  direct.castShadow = true
  Object.assign(direct.shadow.camera, {
    left: -1.55,
    right: 1.55,
    bottom: -1.55,
    top: 1.55,
    near: 0.1,
    far: 240,
  })
  direct.shadow.bias = -0.000018
  direct.shadow.normalBias = 0.001
  let previous
  const update = (camera, { position, time, windX, windZ, hour }, world) => {
    sky.position.copy(camera.position)
    uniforms.clock.value = time
    uniforms.breeze.value.set(windX, windZ)
    if (hour !== previous) {
      previous = hour
      const angle = ((hour - 6) * PI) / 14,
        h = Math.max(0, sin(angle))
      sun.set(cos(angle) * 1.94, 0.09 + 0.73 * h, -0.72).normalize()
      const daylight = h ** 0.62
      uniforms.zenith.value.set('#395785').lerp(new T.Color('#3682c6'), daylight)
      uniforms.haze.value.set('#ffbf8c').lerp(new T.Color('#dfecf1'), daylight)
      scene.fog.color.copy(uniforms.haze.value)
      // Integrate an upper-hemisphere gradient and bounced meadow light.
      dome.color.copy(uniforms.zenith.value).lerp(uniforms.haze.value, 0.48)
      dome.groundColor.set('#e5b68f').lerp(new T.Color('#d7cb9e'), h)
      dome.intensity = 1.05 + daylight * 0.73
      direct.color.set('#ff8c43').lerp(new T.Color('#ffedc8'), h ** 2)
      direct.intensity = 1.48 + 1.74 * daylight
      uniforms.skyLight.value.copy(dome.color).multiplyScalar(dome.intensity * 0.59)
      uniforms.beam.value.copy(direct.color).multiplyScalar(direct.intensity * 0.44)
      world.bake(sun)
    }
    direct.target.position.copy(position)
    direct.position.copy(position).addScaledVector(sun, 6)
  }
  // Lights keep their shadow for the whole flight. Switching it changes the program of every
  // lit material, which stopped the picture at the first take-off.
  const detail = ({ index, shadow }) => {
    sky.material.defines.DETAIL = index
    sky.material.needsUpdate = true
    direct.castShadow = shadow > 0
    direct.shadow.map?.dispose()
    direct.shadow.map = null
    direct.shadow.mapSize.setScalar(shadow || 256)
  }
  return { uniforms, update, detail }
}
