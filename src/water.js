import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';

// Wave vector (rad/m), angular frequency and amplitude. Use the same swell for
// the moving waterline and for small objects resting on the surface.
const swell = [
  [ 0.41, 2.45, 3.18, 0.0081],
  [-0.73, 3.32, 3.92, 0.0048],
  [ 1.15, 1.76, 2.95, 0.0032],
  [ 0.58, 4.65, 4.73, 0.0018],
];

function waveStrength(x, z) {
  const { smoothstep } = THREE.MathUtils;
  return (1 - smoothstep(-z, 40, 50)) * (1 - smoothstep(z, 3, 14))
       * (1 - smoothstep(Math.abs(x), 30, 40));
}

function waveHeight(x, z, t) {
  let h = 0;
  for (const [kx, kz, w, amplitude] of swell) {
    h += amplitude * Math.sin(kx * x + kz * z - w * t);
  }
  return h * waveStrength(x, z);
}

// Two independent periodic normal fields, each the analytic gradient of a
// directional wave spectrum. Integer frequencies keep every mip seamless.
function waveNormals(random) {
  const size = 256;
  const data = new Uint8Array(size * size * 4);
  const cos = Float32Array.from({ length: size }, (_, i) => Math.cos(i * 2 * Math.PI / size));
  for (let channel = 0; channel <= 2; channel += 2) {
    const dx = new Float32Array(size * size);
    const dz = new Float32Array(size * size);
    for (let i = 0; i < 80; i++) {
      const k = 6 * 6 ** random();
      const direction = (random() + random() - 1) * 1.27;
      const x = Math.round(k * Math.sin(direction));
      const z = Math.round(k * Math.cos(direction));
      const phase = Math.floor(random() * size);
      for (let j = 0, index = 0; j < size; j++) {
        let p = phase + z * j;
        for (let u = 0; u < size; u++, index++, p += x) {
          const slope = cos[p & 255] / k;
          dx[index] += x * slope;
          dz[index] += z * slope;
        }
      }
    }
    for (let i = 0; i < dx.length; i++) {
      data[4 * i + channel] = THREE.MathUtils.clamp(Math.round(127.5 + 6.1 * dx[i]), 0, 255);
      data[4 * i + channel + 1] = THREE.MathUtils.clamp(Math.round(127.5 + 6.1 * dz[i]), 0, 255);
    }
  }
  const map = new THREE.DataTexture(data, size, size);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter;
  map.magFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return map;
}

// Keep fine rows on the shallow shelf and coarser waves out past the swimmer.
// Reflector uses local +Z as up.
function lakeGeometry({ height, waterLevel, quality }) {
  const low = quality === 'low';
  const nx = low ? 100 : 180;
  const shelf = low ? 140 : 240;
  const open = low ? 90 : 144;
  const nz = shelf + open;
  const plane = new THREE.PlaneGeometry(1, 1, nx + 2, nz + 2);
  const position = plane.attributes.position;
  const profile = new THREE.BufferAttribute(new Float32Array(position.count * 2), 2);
  for (let j = 0; j <= nz + 2; j++) {
    const row = j - 1 - open;
    const z = j === 0 ? -2400 : j === nz + 2 ? 2400 : -14 + row * (row < 0 ? 36 / open : 28 / shelf);
    for (let i = 0; i <= nx + 2; i++) {
      const x = i === 0 ? -2400 : i === nx + 2 ? 2400 : ((i - 1) / nx - 0.5) * 80;
      const index = j * (nx + 3) + i;
      position.setXYZ(index, x, -z, 0);
      const depth = Math.abs(x) > 40 || Math.abs(z) > 14 ? 8 : waterLevel - height(x, z);
      profile.setXY(index, depth, waveStrength(x, z));
    }
  }
  plane.setAttribute('profile', profile);
  return plane;
}

const shader = {
  name: 'Alpine lake',
  uniforms: {
    tDiffuse: { value: null },
    color: { value: null },
    textureMatrix: { value: null },
    wakes: { value: null },
    waves: { value: swell.map(w => new THREE.Vector4(...w)) },
    time: { value: 0 },
    waveMap: { value: null },
    sunDirection: { value: null },
    bedColor: { value: null },
    bedZ: { value: null },
    projectionView: { value: new THREE.Matrix4() },
    unproject: { value: new THREE.Matrix4() },
    hasBed: { value: false },
    shadeMap: { value: null },
    shadeMatrix: { value: null },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    uniform vec4 waves[4];
    uniform float time;
    attribute vec2 profile;
    varying vec3 worldPos;
    varying vec3 surface;
    varying vec4 mirrorCoord;

    void main() {
      vec2 p = vec2(position.x, -position.y);
      vec3 wave = vec3(0.);
      for (int i = 0; i < 4; ++i) {
        vec4 w = waves[i];
        float phase = dot(w.xy, p) - w.z * time;
        wave += w.w * vec3(sin(phase), cos(phase) * w.xy);
      }
      wave *= profile.y;
      surface = vec3(profile.x + wave.x, wave.yz);
      vec4 local = vec4(position.xy, wave.x, 1.);
      mirrorCoord = textureMatrix * local;
      worldPos = (modelMatrix * local).xyz;
      gl_Position = projectionMatrix * viewMatrix * vec4(worldPos, 1.);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform mat4 textureMatrix;
    uniform sampler2D tDiffuse, waveMap, bedColor, bedZ;
    uniform mat4 projectionView, unproject;
    uniform bool hasBed;
    uniform vec4 wakes[6];
    #ifdef LAKE_SHADOW
      uniform highp sampler2DShadow shadeMap;
      uniform mat4 shadeMatrix;
    #endif
    uniform float time;
    uniform vec3 sunDirection;
    varying vec3 worldPos;
    varying vec3 surface;
    varying vec4 mirrorCoord;

    vec3 bottomAt(vec2 uv) {
      float z = texture2D(bedZ, uv).x;
      vec4 point = unproject * vec4(vec3(uv, z) * 2. - 1., 1.);
      return point.xyz / point.w;
    }

    void main() {
      vec2 p = worldPos.xz;
      vec3 eye = cameraPosition - worldPos;
      float distanceToEye = length(eye);
      vec3 V = eye / distanceToEye;
      float offshore = max(smoothstep(40., 48., abs(p.x)), smoothstep(14., 22., -p.y));
      float depth = mix(max(surface.x, 0.), 8., offshore);
      // A low-frequency wind field alternates sheltered patches and cat's paws.
      vec2 wind = texture2D(waveMap, p / 114. - vec2(.003, .005) * time).ga - .5;
      float breeze = clamp(1.23 + 1.85 * wind.x + wind.y, .45, 1.82);
      vec2 q = p + wind * .12;
      vec2 slope = .077 * (texture2D(waveMap, q / 8.3 - vec2(.017,.077) * time).rg - .5)
                 + .053 * (texture2D(waveMap, q / 4.7 - vec2(-.025,.092) * time).ba - .5)
                 + .034 * (texture2D(waveMap, p / 1.41 - vec2(.054,.178) * time).rg - .5)
                 + .018 * (texture2D(waveMap, p / .61 - vec2(-.068,.235) * time).ba - .5);
      slope = surface.yz + slope * breeze * (.46 + .54 * smoothstep(.01,.38,depth));
      // Long wind waves survive beyond the shallow shelf, where filtering
      // eliminates the fine capillary waves at grazing angles.
      vec2 broad = texture2D(waveMap,p/43.4-vec2(.007,.019)*time).br-.5;
      vec2 swell = texture2D(waveMap,p/89.1-vec2(-.003,.014)*time).ga-.5;
      slope += (.045*broad+.019*swell)*smoothstep(4.,24.,distanceToEye);
      float churn = 0.;
      if(distanceToEye<38.){
        for(int i=0;i<6;i++){
          vec4 wake=wakes[i];
          float age=time-wake.z;
          if(age<0.||age>2.8)continue;
          vec2 offset=p-wake.xy;
          float d=length(offset);
          // A stroke entrains air inside the spreading ring. The bubbles
          // disperse near the point of entry as the crest moves past them.
          if(wake.w>.1 && age<1.4 && d<.8){
            float air=smoothstep(.1,.2,wake.w)*smoothstep(.0,.08,age)*(1.-smoothstep(.13,1.4,age));
            churn+=air*exp(-d*d/(.012+.085*age));
          }
          float drift=(i==0?.37:.69)*age;
          float wave=d-drift;
          if(abs(wave)>.39)continue;
          float fade=smoothstep(.0,.13,age)*(1.-smoothstep(.19,2.8,age));
          float crest=sin(wave*(i==0?95.:62.))*exp(-abs(wave)*13.);
          slope+=offset/max(.01,d)*wake.w*fade*crest;
        }
      }
      vec3 N = normalize(vec3(-slope.x, 1., -slope.y));
      vec3 R = reflect(-V, N);
      vec3 flatRay = vec3(-V.x, V.y, -V.z);

      // Project the angular deflection into the mirrored camera. Suppress
      // deflections below the horizon and near the edge of the mirror target.
      vec3 delta = (R - flatRay) * min(.83, .31+V.y*7.);
      delta.y = max(delta.y, -.82 * V.y);
      vec4 offset = textureMatrix * vec4(delta.x, -delta.z, delta.y, 0.);
      vec2 uv = mirrorCoord.xy / mirrorCoord.w;
      vec2 border = min(uv, 1. - uv);
      vec4 coord = mirrorCoord + offset * distanceToEye * smoothstep(0., .045, min(border.x, border.y));
      vec3 reflected = texture2D(tDiffuse, coord.xy / coord.w).rgb;
      float cosI = clamp(dot(V, N), 0., 1.);
      float cosT = sqrt(.4375 + .5625 * cosI * cosI);
      vec2 a = vec2(.75 * cosI, cosI);
      vec2 b = vec2(cosT, .75 * cosT);
      vec2 polarized = (a - b) / (a + b);
      float fresnel = .5 * dot(polarized, polarized);

      // Sunlit mineral sediment shifts toward blue in deeper water. Shadows
      // affect light scattered out of the water, leaving the mirror intact.
      float sunlit = 1.;
      #ifdef LAKE_SHADOW
        vec3 shadow = (shadeMatrix * vec4(worldPos, 1.)).xyz;
        vec2 edge = min(shadow.xy, 1. - shadow.xy);
        float inside = smoothstep(.0, .04, min(edge.x, edge.y));
        shadow.z -= .00006;
        sunlit = mix(1., texture(shadeMap, shadow), inside);
      #endif
      vec2 silt = texture2D(waveMap, p / 93.).ga - .5;
      float shelf = exp(-.82 * depth);
      vec3 volume = mix(vec3(.004, .022, .035), vec3(.028, .127, .116), shelf);
      volume *= (1. + (.48 * silt.x + .26 * silt.y) * shelf) * (.49 + .51 * sunlit);
      float glint = max(0., dot(R, sunDirection));
      vec3 sunlight = vec3(1.,.88,.65) * (28. * pow(glint, 10400.) + .42 * pow(glint, 390.));
      vec3 water = fresnel * (reflected + sunlight * sunlit);
      float alpha = 1.;
      if (hasBed && depth < 4.) {
        // A screen-space buffer only contains surfaces visible to the eye.
        // Bend the image by the ripples' contribution to Snell's law, fading
        // samples that cross onto an occluder or past the submerged shelf.
        vec2 pixel = gl_FragCoord.xy / vec2(textureSize(bedZ, 0));
        vec3 bottom = bottomAt(pixel);
        float path = min(10., length(bottom - worldPos));
        vec3 bend = refract(-V, N, .75) - refract(-V, vec3(0., 1., 0.), .75);
        vec4 hit = projectionView * vec4(worldPos + bend * min(path, .62), 1.);
        vec2 st = hit.xy / hit.w * .5 + .5;
        vec3 samplePoint = bottomAt(st);
        float confidence = 1. - smoothstep(.08, .35, length(samplePoint - bottom));
        st = mix(pixel, st, confidence);
        path = mix(path, length(samplePoint - worldPos), confidence);
        vec3 transmission = exp(-path * (vec3(1.13,.575,.53) + .29 * path));
        transmission *= 1. - smoothstep(2., 4., depth);
        // Crossing trains of refracted light gather over the gravel.
        vec2 b = samplePoint.xz + samplePoint.y * sunDirection.xz;
        vec2 warp = texture2D(waveMap, b / 5.3 - vec2(.02,.056)*time).br - .5;
        vec2 f1 = texture2D(waveMap, b / 3.86 + .027*warp - vec2(.012,.036)*time).ga - .5;
        vec2 f2 = texture2D(waveMap, b / 4.93 - .022*warp + vec2(.02,.015)*time).rb - .5;
        float folds = exp(-17.*abs(f1.x+f2.y)) + .66*exp(-20.*abs(f1.y-f2.x));
        float shimmer = 1.+(.68*folds-.16)*sunlit*smoothstep(.018,.28,-samplePoint.y);
        volume = mix(volume, texture2D(bedColor, st).rgb*shimmer, transmission);
      } else if (!hasBed) {
        float absorb = 1. - exp(-1.5 * depth / max(.07, V.y - .12));
        alpha = fresnel + (1. - fresnel) * absorb;
        volume *= absorb;
      }
      if(distanceToEye<1.6 && depth>.6){
        // A little drifting pollen gives the eye a reference looking straight
        // down. Use the existing noise texture to scatter glints at millimetre scale.
        float nearField=(1.-smoothstep(.6,1.6,distanceToEye))*smoothstep(.6,1.3,depth);
        vec2 drift=p-vec2(.016,.011)*time;
        vec2 eddy=textureLod(waveMap,drift/1.4-.012*time,0.).ba-.5;
        vec2 cell=56.*(drift+.016*eddy);
        vec4 seed=fract(texelFetch(waveMap,ivec2(floor(cell))&255,0)*37.);
        vec2 spot=(fract(cell)-.2-.6*seed.xy)/(.033+.12*seed.w*seed.w);
        float r=length(spot);
        float pollen=smoothstep(.94,1.,seed.z)*(1.-smoothstep(.2,.8,r));
        float rim=smoothstep(.44,.8,r)*(1.-smoothstep(.8,1.,r));
        float glint=1.-smoothstep(.05,.46,length(spot+vec2(.31,.38)));
        float bubbles=churn*(.035+(.64*rim+glint)*smoothstep(.35,.96,seed.z));
        volume*=1.+nearField*(.18*dot(refract(-V,N,.75),-sunDirection)+.26*eddy.y);
        volume+=nearField*(.4+.6*sunlit)*(vec3(.11,.087,.042)*pollen + vec3(.24,.34,.36)*bubbles);
      }
      water += (1. - fresnel) * volume;
      gl_FragColor = vec4(water / max(.001, alpha), alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }
  `,
};

export async function create(ctx) {
  const { scene, quality, waterLevel, sun, rng, camera } = ctx;
  const width = { low: 576, high: 1024, film: 1600 }[quality] || 1024;
  const lake = new Reflector(lakeGeometry(ctx), {
    textureWidth: width,
    textureHeight: Math.round(width / THREE.MathUtils.clamp(camera.aspect, .8, 2.4)),
    multisample: 0,
    shader,
  });
  lake.name = 'Lake surface';
  lake.rotation.x = -Math.PI / 2;
  lake.position.y = waterLevel;
  lake.material.transparent = true;
  const uniforms = lake.material.uniforms;
  uniforms.sunDirection.value = sun;
  uniforms.wakes.value = ctx.wakes;
  if (ctx.key?.castShadow && ctx.renderer.shadowMap.enabled && ctx.renderer.shadowMap.type === THREE.PCFShadowMap) {
    lake.material.defines.LAKE_SHADOW = 1;
    uniforms.shadeMatrix.value = ctx.key.shadow.matrix;
  }
  uniforms.waveMap.value = waveNormals(rng(27815));
  ctx.waterHeight = (x, z, t) => waterLevel + waveHeight(x, z, t);

  // The infinite skirt has a huge bounding sphere. Cull the reflection against
  // the exposed lake, and reuse it between frames when only the waves change.
  const exposed = new THREE.Box3(new THREE.Vector3(-2400, -.02, -2400), new THREE.Vector3(2400, .02, 6));
  const frustum = new THREE.Frustum();
  const view = uniforms.projectionView.value, lastView = new THREE.Matrix4();
  const bed = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType),
  });
  uniforms.bedColor.value = bed.texture;
  uniforms.bedZ.value = bed.depthTexture;
  const reflect = lake.onBeforeRender.bind(lake);
  let lastTime = -Infinity;
  lake.onBeforeRender = (gl, activeScene, camera) => {
    view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!frustum.setFromProjectionMatrix(view).intersectsBox(exposed)) return;
    if (lake.material.defines.LAKE_SHADOW) uniforms.shadeMap.value = ctx.key.shadow.map.depthTexture;
    const target = gl.getRenderTarget();
    uniforms.hasBed.value = !!target && target === ctx.target;
    if (uniforms.hasBed.value) {
      // Snapshot opaque color and depth together. Reading the active framebuffer
      // also resolves MSAA before the renderer's normal end-of-frame resolve.
      const { width, height } = target;
      const gpu = gl.getContext();
      const source = gl.state.getBoundFramebuffer(gpu.DRAW_FRAMEBUFFER);
      bed.setSize(width, height);
      gl.setRenderTarget(bed);
      gl.state.bindFramebuffer(gpu.READ_FRAMEBUFFER, source);
      gpu.blitFramebuffer(0, 0, width, height, 0, 0, width, height,
        gpu.COLOR_BUFFER_BIT | gpu.DEPTH_BUFFER_BIT, gpu.NEAREST);
      gl.setRenderTarget(target);
      uniforms.unproject.value.copy(view).invert();
    }
    const time = uniforms.time.value;
    if (quality !== 'film' && lastView.equals(view) && Math.abs(time - lastTime) < 1 / 20) return;
    reflect(gl, activeScene, camera);
    lastView.copy(view);
    lastTime = time;
  };
  scene.add(lake);
  return t => { uniforms.time.value = t; };
}
