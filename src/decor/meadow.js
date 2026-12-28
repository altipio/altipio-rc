import { farmland } from './farmland.js'
import * as T from 'three'
import { mesh, texture, sectors, scalable } from './shapes.js'
import { palette, random } from './light.js'
function stubble() {
  const rand = random(132)
  const map = texture(512, 512, (c) => {
    c.fillStyle = '#758035'
    c.fillRect(0, 0, 512, 512)
    for (let i = 0; i < 50000; i++) {
      const x = rand() * 512,
        y = rand() * 512
      c.fillStyle = ['#243811a1', '#9d932994', '#ddbc55ae', '#646733', '#394625ba'][i % 5]
      c.beginPath()
      c.moveTo(x, y)
      c.lineTo(x + 2 + rand(), y + 1)
      c.lineTo(x + (rand() - 0.39) * 9, y + rand() * 12)
      c.fill()
    }
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 1
  return map
}

function pavement() {
  const rand = random(5872)
  const map = texture(2048, 1024, (c, w, h) => {
    const image = c.createImageData(w, h)
    for (let i = 0; i < image.data.length; i += 4) {
      const value = 102 + (rand() + rand() - 1) * 62
      image.data.set([value, value + 2, value + 4, 255], i)
    }
    c.putImageData(image, 0, 0)
    // Rubber traces, tarmac seams and branching hairline cracks.
    for (let i = 0; i < 84; i++) {
      const x = rand() * w,
        y = h * (0.41 + rand() * 0.18)
      c.strokeStyle = 'rgba(36,29,25,' + (0.03 + rand() * 0.12) + ')'
      c.lineWidth = 1 + rand() * 6
      c.beginPath()
      c.moveTo(x, y)
      c.quadraticCurveTo(x + 95, y - 7 * rand(), x + 90 + rand() * 280, y + 11 * rand() - 5)
      c.stroke()
    }
    const crack = (x, y, a, count, width) => {
      c.beginPath()
      c.moveTo(x, y)
      const forks = []
      for (let j = 0; j < count; j++) {
        a += (rand() - 0.5) * 0.49
        x += Math.cos(a) * 7 + rand() * 5 - 2.5
        y += Math.sin(a) * 7 + rand() * 5 - 2.5
        c.lineTo(x, y)
        if (width > 1 && rand() < 0.11) forks.push([x, y, a + rand() * 3 - 1.5])
      }
      c.lineWidth = width + 2
      c.strokeStyle = '#48393242'
      c.stroke()
      c.lineWidth = width
      c.strokeStyle = '#292733b0'
      c.stroke()
      for (const p of forks) crack(...p, 6 + rand() * 14, 0.67)
    }
    for (let i = 0; i < 50; i++)
      crack(rand() * w, rand() * h, rand() * 6, rand() * 33 + 5, rand() * 1.5 + 0.55)
  })
  map.wrapS = map.wrapT = T.RepeatWrapping
  map.anisotropy = 1
  return map
}
// Marks and shadows lie on the ground. Everything lying there is painted first and in order,
// without comparing depths: no two layers can flicker, even with a 16-bit depth buffer.
export const laid = (material, order, object) => {
  Object.assign(material, {
    // Blending by hand keeps these surfaces in the opaque list, before the scenery.
    transparent: false,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    depthTest: false,
    depthWrite: false,
  })
  if (object) object.renderOrder = order
  return object || material
}
// Only the outer fields overlap the panorama. Draw those triangles after
// the sky (10) and the panorama (11), with the ordinary depth test so that
// buildings still hide the fields. Distances are fixed in the world: no
// change of mesh, texture or blending threshold as the aircraft climbs.
function distantFields(scene, position, indices, uniforms) {
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', position)
  const material = new T.ShaderMaterial({
    uniforms,
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    vertexShader: `
      ${palette}
      varying vec2 p;
      varying vec4 fog;
      varying float opacity;
      void main(){
        p=position.xz;
        fog=mist(position-cameraPosition);
        opacity=1.-smoothstep(680.,1090.,length(p));
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      ${palette}
      uniform sampler2D landscape,noise;
      varying vec2 p;
      varying vec4 fog;
      varying float opacity;
      void main(){
        vec3 large=texture2D(noise,p*.006).rgb;
        vec3 small=texture2D(noise,p*.055+large.rg*.3).rgb;
        vec3 land=texture2D(landscape,.5+vec2(p.x,-p.y)/2400.).rgb;
        land*=.51+.55*large.r+.48*small.g;
        vec3 lit=land*(skyLight*.59+beam*sun.y*.89);
        gl_FragColor=vec4(mix(lit,fog.rgb,.28*fog.a),opacity);
        #include <colorspace_fragment>
      }`,
  })
  mesh(scene, geo, material).renderOrder = 12
  return sectors(geo, indices, p => Math.floor(12 * Math.atan2(p.z, p.x)), { around: true })
}

export function meadow(scene, u, shade, site, tools) {
  const { runway, strips } = site
  const landscape = strips ? farmland(site) : null
  const tarmac = pavement(),
    sward = stubble()
  const mat = new T.ShaderMaterial({
    defines: { DETAIL: 2, ...(strips && { STRIPS: strips.length }) },
    uniforms: {
      ...u,
      ...(strips && {
        landscape: { value: landscape },
        stripBox: { value: strips.map(p => new T.Vector4(p.x, p.y, p.length / 2, p.width / 2)) },
        axis: { value: strips.map(p => new T.Vector2(p.c, p.s)) },
      }),
      stripSize: { value: new T.Vector2(runway.halfLength, runway.halfWidth) },
      shadowAtlas: { value: shade },
      tarmac: { value: tarmac },
      sward: { value: sward },
    },
    vertexShader: `
    ${palette}
    varying vec3 location;
    #if DETAIL<2 || defined(STRIPS)
    varying vec4 fog;
    #endif
    void main(){
      location=position;
      #if DETAIL<2 || defined(STRIPS)
      fog=mist(position-cameraPosition);
      #endif
      gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
    }`,
    fragmentShader: `
    ${palette}
    varying vec3 location;
    uniform sampler2D noise,shadowAtlas,tarmac,sward;
    uniform vec2 stripSize;
    #if DETAIL<2 || defined(STRIPS)
    varying vec4 fog;
    #endif
    #ifdef STRIPS
    uniform sampler2D landscape;
    uniform vec4 stripBox[STRIPS];
    uniform vec2 axis[STRIPS];
    void main(){
      vec2 p=location.xz;
      vec2 d=abs(p)-stripSize;
      float border=max(d.x,d.y);
      for(int i=0;i<STRIPS;i++){
        vec2 v=p-stripBox[i].xy;
        vec2 b=abs(vec2(dot(v,axis[i]), dot(v,vec2(-axis[i].y,axis[i].x))))-stripBox[i].zw;
        border=min(border,max(b.x,b.y));
      }
      vec3 large=texture2D(noise,p*.006).rgb;
      vec3 small=texture2D(noise,p*.055+large.rg*.3).rgb;
      vec3 land=texture2D(landscape,.5+vec2(p.x,-p.y)/2400.).rgb;
      land*=.51+.55*large.r+.48*small.g;
      #if DETAIL>0
      float close=1.-smoothstep(10.,45.,length(p-cameraPosition.xz));
      land*=mix(1.,.55+texture2D(sward,p*.23).r*2.7,close);
      #endif
      float edge=border+.19*(small.b-.5);
      float aa=max(.04,.55*fwidth(border));
      land=mix(land,vec3(.59,.51,.34),.6*(1.-smoothstep(.0,1.1,abs(edge)))*small.r);
      vec3 road=texture2D(tarmac,p*vec2(.05,.1)+.5).rgb*vec3(1.33,1.28,1.38)*(.84+.31*small.r);
      vec3 albedo=mix(road,land,smoothstep(-aa,aa,edge));
      // Yellow stop bar and two rows of paving marks across the access.
      vec2 m=abs(p-vec2(-18.,-12.));
      if(m.x<.99 && (m.y<.09 || (abs(m.y-.42)<.26 && p.y< -12. && fract(p.x*4.)<.7)))
        albedo=vec3(.92,.56,.05);
      float shadow=texture2D(shadowAtlas,.5+vec2(p.x,-p.y)/512.).r;
      shadow=mix(shadow,1.,smoothstep(223.,255.,max(abs(p.x),abs(p.y))));
      vec3 shade=skyLight*.59+beam*sun.y*.89*(.12+.88*shadow);
      gl_FragColor=vec4(mix(albedo*shade,fog.rgb,.28*fog.a),1.);
      #include <colorspace_fragment>
    }
    #elif DETAIL<1
    // Three readings and no choice: the same work for every pixel.
    void main(){
      vec2 p=location.xz;
      vec3 large=texture2D(noise,p*.005).rgb;
      vec3 small=texture2D(noise,p*.043).rgb;
      float border=max(abs(p.y)-stripSize.y,abs(p.x)-stripSize.x);
      float fray=border+.4*(small.g-.5);
      float verge=1.-smoothstep(.0,.68,abs(fray));
      float mown=smoothstep(.02,.16,abs(fract(p.y/4.3)-.5));
      float age=large.r*.53+.42*small.g+.05+.16*verge;
      vec3 grass=mix(vec3(.052,.109,.032),vec3(.234,.322,.082),smoothstep(.22,.62,age));
      grass=mix(grass,vec3(.53,.415,.166),smoothstep(.57,.91,age));
      grass*=.88+.28*small.r-.085*mown;
      vec3 road=vec3(.133,.135,.139)*(.78+.45*small.r);
      vec3 albedo=mix(mix(road,grass,smoothstep(-.06,.06,fray)),vec3(.185,.135,.075),verge*.5);
      // The edge lines keep the width of one pixel in the distance, without antialiasing.
      float edge=abs(abs(p.y)-stripSize.y+.22),wide=max(fwidth(p.y),.02);
      float line=clamp((max(.0575,.45*wide)-edge)/wide+.5,0.,1.)*step(abs(p.x),stripSize.x-.5);
      albedo=mix(albedo,vec3(.66,.63,.5)*(.8+.3*small.r),line*clamp(.35+.3/wide*.115,0.,1.));
      float shadow=texture2D(shadowAtlas,vec2(.5)+vec2(p.x,-p.y)/512.).r;
      shadow=mix(shadow,1.,smoothstep(223.,255.,max(abs(p.x),abs(p.y))));
      vec3 shade=skyLight*.59+beam*sun.y*.89*(.12+.88*shadow);
      gl_FragColor=vec4(mix(albedo*shade,fog.rgb,fog.a),1.);
      #include <colorspace_fragment>
    }
    #else
    void main(){
      vec2 p=location.xz;
      vec3 delta=location-cameraPosition;
      float r=length(delta);
      vec3 large=texture2D(noise,p*.005).rgb;
      vec3 small=texture2D(noise,p*.043+large.rg*.43).rgb;
      vec3 soil=vec3(.5);
      #if DETAIL>1
      if(r<32.)soil=mix(texture2D(noise,p*.49+small.rg*.51).rgb,soil,smoothstep(8.,32.,r));
      #endif
      float border=max(abs(p.y)-stripSize.y,abs(p.x)-stripSize.x);
      float fray=border+.48*(small.g-.5)+.2*(soil.g-.5)+.1*(soil.b-.5);
      float verge=1.-smoothstep(.0,.68,abs(fray));
      float mown=smoothstep(.02,.16,abs(fract((p.y+.04*small.r)/4.3)-.5));
      vec3 albedo;
      if(fray>-.05){
      float age=large.r*.53+.32*small.g+.15*soil.g+.16*verge;
      vec3 grass=mix(vec3(.052,.109,.032),vec3(.234,.322,.082),smoothstep(.22,.62,age));
      grass=mix(grass,vec3(.53,.415,.166),smoothstep(.57,.91,age));
      grass*=.61+.28*small.r+.36*soil.g+.25*soil.b-.085*mown;
      grass=mix(grass,vec3(.162,.099,.042),verge*(.76-.35*small.g));
      if(r<38.)grass*=mix(.61+texture2D(sward,p*.25,-.6).r*1.94,.97,smoothstep(9.,38.,r));
      else grass*=.97;
      albedo=grass;
      }else albedo=vec3(0.);
      if(fray<.05){
      float worn=small.r*.37+soil.b*.22+.26*soil.g;
      vec3 road=texture2D(tarmac,p*vec2(.05,.1)+.5,-.87).rgb*(.62+worn);
      road*=1.+(soil.b-.5)*.28*(1.-smoothstep(.6,3.,r));
      road*=.81+.28*large.g+.14*small.g;
      road=mix(road,vec3(.21,.172,.12),verge*.55);
      albedo=mix(road,albedo,smoothstep(-.05,.05,fray));
      }
      vec2 shadowUv=vec2(.5)+vec2(p.x,-p.y)/512.;
      float shadow=texture2D(shadowAtlas,shadowUv).r;
      shadow=mix(shadow,1.,smoothstep(223.,255.,max(abs(p.x),abs(p.y))));
      vec3 shade=skyLight*.59+beam*sun.y*.89*(.12+.88*shadow);
      #if DETAIL>1
      vec4 fog=mist(delta);
      #endif
      gl_FragColor=vec4(mix(albedo*shade,fog.rgb,fog.a),1.);
      #include <colorspace_fragment>
    }
    #endif`,
  })
  // Depth is rounded over the size of a triangle, so one immense square would hide the
  // lowest part of the wheels and of the grass.
  const ground = (site.height ? new T.PlaneGeometry(2400, 2400, 120, 120) :
    new T.PlaneGeometry(2050, 2050, 82, 82)).rotateX(-Math.PI / 2)
  let cullFields
  if (site.height) {
    const p = ground.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, site.height(p.getX(i), p.getZ(i)))
    const indices = [], outer = []
    for (let i = 0; i < ground.index.count; i += 6) {
      const k = ground.index.getX(i)
      const radius = Math.hypot(p.getX(k), p.getZ(k))
      // Keep the entire 512 m shadow atlas on the inner material.
      const list = radius < 400 ? indices : outer
      if (radius < 1120) list.push(...ground.index.array.subarray(i, i + 6))
    }
    ground.setIndex(indices)
    cullFields = distantFields(scene, p, outer, mat.uniforms)
  }
  const floor = mesh(scene, ground, mat)
  floor.renderOrder = -4
  // Restrict the PCF pass to the small receiver under the projected aircraft.
  const shadow = mesh(
    scene,
    new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    laid(new T.ShadowMaterial({ opacity: 0.62 })),
  )
  shadow.receiveShadow = true
  shadow.renderOrder = -1
  const blades = grass(scene, u, site, tools)
  const sizes = [scalable(tarmac), scalable(sward)]
  let limit = 12
  const update = (p, frustum, camera) => {
    const sun = u.sun.value
    shadow.position.set(p.x - (p.y * sun.x) / sun.y, 0.003, p.z - (p.y * sun.z) / sun.y)
    shadow.scale.setScalar(4 / sun.y)
    shadow.material.opacity = (0.67 / (1 + 0.08 * p.y)) * Math.min(1, Math.max(0, (limit - p.y) / 3))
    shadow.visible = !shadow.userData.off && p.y < limit
    blades.cull(frustum, camera)
    cullFields?.(frustum, camera)
  }
  const detail = (level) => {
    mat.defines.DETAIL = level.index
    mat.needsUpdate = true
    limit = level.shadowHeight
    shadow.userData.off = !level.shadow
    for (const size of sizes) size(level.texture, level.anisotropy)
    blades.detail(level)
  }
  return { update, detail, shadow, tufts: blades.material }
}
function grass(scene, uniforms, site, { paved }) {
  const { runway } = site
  const rand = random(63193)
  const tufts = texture(512, 128, (c) => {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < 23; j++) {
        const x = i * 128 + 28 + rand() * 72
        const tip = x + (rand() - 0.5) * 53
        const top = 5 + rand() * 93
        c.fillStyle = ['#61611c', '#adb451', '#f6d280', '#75872d', '#a0a236', '#b2a443'][j % 6]
        c.beginPath()
        c.moveTo(x, 128)
        c.quadraticCurveTo(x, top + 23, tip, top)
        c.quadraticCurveTo(x + 1, top + 24, x + 2, 128)
        c.fill()
      }
    }
  })
  tufts.anisotropy = 1
  const pos = [],
    uv = [],
    tint = [],
    index = [[], []]
  for (let i = 0; i < 10300; i++) {
    const near = rand() < 0.52,
      side = near ? (site.pilotSide ?? 1) : rand() > 0.5 ? 1 : -1
    const x = (rand() - 0.5) * (near ? 22 : 187)
    const z = side * (runway.halfWidth + 0.02 + (near ? rand() ** 1.3 * 12 : rand() ** 2 * 8))
    if (site.strips && paved(site, x, z)) continue
    const slab = site.slab
    if (slab && Math.abs(x - slab.x) < slab.width / 2 && Math.abs(z - slab.y) < slab.depth / 2) continue
    const h = (0.04 + rand() ** 2 * 0.106) * (Math.abs(z) < runway.halfWidth + 0.35 ? 0.64 : 1)
    const width = h * 1.56
    const yaw = rand() * Math.PI
    const dx = width * Math.cos(yaw),
      dz = width * Math.sin(yaw)
    const k = pos.length / 3,
      tile = Math.floor(rand() * 4)
    const light = 0.64 + rand() * 0.45 + 0.19 * Math.cos(x * 0.8 + z * 0.6)
    pos.push(x - dx, -0.01, z - dz, x + dx, -0.01, z + dz, x - dx, h, z - dz, x + dx, h, z + dz)
    uv.push(tile * 0.25, 0, (tile + 1) * 0.25, 0, tile * 0.25, 1, (tile + 1) * 0.25, 1)
    tint.push(light, light, light, light)
    index[side < 0 ? 0 : 1].push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
  }
  const attributes = {
    position: new T.Float32BufferAttribute(pos, 3),
    uv: new T.Float32BufferAttribute(uv, 2),
    tone: new T.Float32BufferAttribute(tint, 1),
  }
  const material = new T.ShaderMaterial({
    uniforms: { ...uniforms, tufts: { value: tufts } },
    alphaToCoverage: true,
    side: T.DoubleSide,
    vertexShader: `
      attribute float tone;
      uniform float clock;
      uniform vec2 breeze;
      uniform vec3 beam,skyLight;
      varying vec3 blade;
      varying vec2 tex;
      void main(){
        vec3 p=position;
        float sway=sin(dot(p.xz,vec2(.65,1.1))+clock*2.7)+.33*cos(5.2*clock+p.x*2.9);
        float d=distance(cameraPosition,p);
        p.y*=1.-smoothstep(20.,51.,d);
        p.xz+=p.y*breeze*(.058+sway*.038);
        blade=tone*(skyLight*.33+beam*.73)*mix(.38,.93,uv.y);
        tex=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader: `varying vec3 blade;
      varying vec2 tex;
      uniform sampler2D tufts;
      void main(){
        vec4 c=texture2D(tufts,tex);
        if(c.a<.035)discard;
        gl_FragColor=vec4(c.rgb*blade/max(.66,c.a),smoothstep(.04,.59,c.a));
        #include <colorspace_fragment>
      }`,
  })
  // One strip on each side of the runway.
  const strips = index.map((list) => {
    const geo = new T.BufferGeometry()
    for (const [name, attribute] of Object.entries(attributes)) geo.setAttribute(name, attribute)
    return { geo, list, object: mesh(scene, geo, material) }
  })
  return {
    material,
    cull(frustum, camera) {
      for (const strip of strips) if (strip.object.visible) strip.cull(frustum, camera)
    },
    detail({ grass: share }) {
      for (const strip of strips) {
        strip.object.visible = share > 0
        strip.object.userData.off = !share
        strip.cull = sectors(strip.geo, strip.list, (p) => Math.floor(p.x / 4), { padding: 0.35, reach: 51, share })
      }
    },
  }
}
