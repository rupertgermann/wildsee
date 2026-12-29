import * as THREE from 'three';

// Keep one continuous grid so transitions to the coarser lake bed cannot crack.
function axis(start, ...segments) {
  const values = [];
  for (const [end, step] of segments) {
    const count = Math.ceil((end - start) / step);
    for (let i = 0; i < count; i++) values.push(start + (end - start) * i / count);
    start = end;
  }
  values.push(start);
  return values;
}

function lakeBed({ quality, height, shore }) {
  const step = { low: 0.2, high: 0.125, film: 0.1 }[quality];
  const xs = axis(-90, [-26, 1.5], [26, step], [90, 1.5]);
  const zs = axis(-55, [-5, 2], [5, step], [18, step * 1.5], [80, 2]);
  const width = xs.length;
  const geometry = new THREE.PlaneGeometry(1, 1, width - 1, zs.length - 1);
  const position = geometry.getAttribute('position');
  const bank = new Float32Array(position.count);
  xs.forEach((x, i) => {
    const waterline = shore(x);
    zs.forEach((z, j) => {
      const index = i + j * width;
      position.setXYZ(index, x, height(x, z), z);
      bank[index] = z - waterline;
    });
  });
  geometry.deleteAttribute('uv');
  geometry.setAttribute('bank', new THREE.BufferAttribute(bank, 1));
  geometry.computeVertexNormals();
  return geometry;
}

// Build once after all modules have placed their trees. Large shore rocks have
// their own contact shadows, so only consider slender inland obstacles.
function bakeRoots(geometry, { colliders, shore }) {
  const { position } = geometry.attributes;
  const roots = new Float32Array(position.count);
  for (const { x, z, r } of colliders) {
    if (r > 0.42 || z - shore(x) < 1.25) continue;
    const radius = 1.35 + r * 6;
    for (let i = 0; i < roots.length; i++) {
      const dz = position.getZ(i) - z;
      if (Math.abs(dz) > radius) continue;
      const dx = position.getX(i) - x;
      const weight = 1 - (dx * dx + dz * dz) / (radius * radius);
      if (weight > 0) roots[i] = Math.max(roots[i], weight * weight);
    }
  }
  geometry.setAttribute('rootShade', new THREE.BufferAttribute(roots, 1));
}

const layers = ['stones', 'gravel', 'earth', 'grass', 'litter'];

async function groundMaterial({ renderer, rng, quality, waterLevel = 0 }) {
  const loader = new THREE.TextureLoader();
  const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const uniforms = { lakeLevel: { value: waterLevel } };
  const relief = quality !== 'low' && renderer.capabilities.maxTextures >= 16;
  const maps = layers.flatMap(name => [false, true].map(async packed => {
    const map = await loader.loadAsync('/assets/terrain/' + name + (packed ? '-nr.jpg' : '.webp'));
    if (!packed) map.colorSpace = THREE.SRGBColorSpace;
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.anisotropy = anisotropy;
    uniforms[name + (packed ? 'NR' : 'Color')] = { value: map };
  }));
  if (relief) for (const name of ['stones', 'gravel']) {
    maps.push(loader.loadAsync('/assets/terrain/' + name + '-disp.jpg').then(map => {
      map.wrapS = map.wrapT = THREE.RepeatWrapping;
      uniforms[name + 'Height'] = {value: map};
    }));
  }
  await Promise.all(maps);

  const random = rng(8631);
  const noise = new THREE.DataTexture(Uint8Array.from({ length: 128 * 128 * 4 },
    () => random() * 256), 128, 128);
  noise.magFilter = noise.minFilter = THREE.LinearFilter;
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  noise.needsUpdate = true;
  uniforms.groundNoise = { value: noise };

  const material = new THREE.MeshStandardMaterial({ name: 'Alpine littoral' });
  if (relief) material.defines.RELIEF_STEPS = quality === 'film' ? 22 : 11;
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'attribute float bank, rootShade; varying float vRoots; varying vec4 vGround;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        vGround = vec4(position, bank);
        vRoots = rootShade;
      `);
    shader.fragmentShader = `
      varying vec4 vGround;
      varying float vRoots;
      uniform float lakeLevel;
      uniform sampler2D groundNoise, stonesColor, gravelColor, earthColor, grassColor;
      uniform sampler2D stonesNR, gravelNR, earthNR, grassNR;
      uniform sampler2D litterColor, litterNR;
      #ifdef RELIEF_STEPS
        uniform sampler2D stonesHeight, gravelHeight;
        // Intersect a grazing view ray with each pebble scan before blending
        // the two surfaces. Linear refinement avoids visible depth steps.
        vec2 reliefUV(sampler2D heights, vec2 uv, vec2 shift, float lod) {
          vec2 offset = shift / float(RELIEF_STEPS);
          vec2 start = uv + .5 * shift;
          float previous = 1. - textureLod(heights, start, lod).r;
          for(int i = 1; i <= RELIEF_STEPS; ++i) {
            vec2 p = start - float(i) * offset;
            float delta = 1. - float(i) / float(RELIEF_STEPS) - textureLod(heights, p, lod).r;
            if(delta <= 0.) return p - offset * delta / max(.0001, previous - delta);
            previous = delta;
          }
          return uv - .5 * shift;
        }
      #endif
    ` + shader.fragmentShader
      .replace('#include <map_fragment>', groundSurface)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = mix(clamp(packedGround.b, 0.55, 1.0),
                                    0.29 + 0.19 * packedGround.b + 0.36 * (1.-smoothstep(-.032, .008, vGround.y)), wet);
      `)
      .replace('#include <normal_fragment_maps>', `
        // Texture U points east and V north. Project east onto the local slope.
        vec3 east = viewMatrix[0].xyz;
        vec3 tangentGround = normalize(east - normal * dot(east, normal));
        vec2 slope = packedGround.rg * 2.0 - 1.0;
        vec3 detail = vec3(slope, sqrt(max(0.06, 1.0 - dot(slope, slope))));
        normal = normalize(mat3(tangentGround, cross(normal, tangentGround), normal) * detail);
      `);
  };
  return material;
}

const groundSurface = /* glsl */ `
  vec2 p = vec2(vGround.x, -vGround.z);
  vec4 broad = texture2D(groundNoise, p / 360.0) - 0.5;
  vec4 soilPatch = texture2D(groundNoise, p / 91.0) - 0.5;
  vec4 grain = texture2D(groundNoise, p / 14.0) - 0.5;
  // Warp the sampling coordinates gently, preserving the scans' physical scale.
  vec2 uvGround = p + 0.43 * broad.xy + 0.052 * soilPatch.zw;
  vec2 stoneUV = uvGround / 1.86;
  vec2 gravelUV = uvGround / 2.13;
  vec2 earthUV = uvGround / 2.0;
  vec2 litterUV = uvGround / 1.55;
  vec2 grassUV = uvGround / 2.0;
  #ifdef RELIEF_STEPS
    vec3 eye = cameraPosition - vGround.xyz;
    float falloff = (1. - smoothstep(2.4,6.8,length(eye))) * (1.-smoothstep(2.1,3.8,vGround.w));
    float lod = max(0.,log2(1050. * max(length(dFdx(uvGround)),length(dFdy(uvGround)))));
    if(falloff>.001) {
      vec2 slope = eye.xz * vec2(1.,-1.) * falloff / max(eye.y, .25*length(eye));
      stoneUV = reliefUV(stonesHeight, stoneUV, slope * .0195, lod);
      gravelUV = reliefUV(gravelHeight, gravelUV, slope * .008, lod);
    }
  #endif
  vec3 stones = texture2D(stonesColor, stoneUV).rgb;
  vec3 gravel = texture2D(gravelColor, gravelUV).rgb;
  vec3 dirt = texture2D(earthColor, earthUV).rgb;
  vec3 turf = texture2D(grassColor, grassUV).rgb;
  vec3 litter = texture2D(litterColor, litterUV).rgb;

  float bankDistance = vGround.w + broad.z * 2.1 + soilPatch.y * 1.22 + grain.y * 0.46;
  float fines = smoothstep(-0.15, 0.72, bankDistance + soilPatch.x * 2.4 - stones.g * 1.65);
  float inland = smoothstep(1.7, 3.24, bankDistance - gravel.g + grain.w * 0.56 + vRoots * 1.6);
  float cover = smoothstep(-0.21, 0.19, broad.w + soilPatch.w * 0.64 + grain.x * 0.28
                            + turf.g - 0.11 + 0.12 * smoothstep(2.5, 5.0, bankDistance));
  float wet = 1.0 - smoothstep(0.012, 0.14,
    vGround.y - lakeLevel + 0.066 * soilPatch.w + 0.03 * grain.z);

  vec3 beach = mix(stones, gravel, fines);
  vec3 meadow = mix(dirt * 0.62, turf * vec3(0.51, 0.64, 0.42), cover);
  float treeline = max(abs(p.x) - 25.0, vGround.z - 6.3);
  float woods = smoothstep(0.0, 8.0, treeline + 5.0 * broad.y + soilPatch.z);
  float debris = smoothstep(0.0, 0.38, 0.38 * woods + 0.88 * vRoots
    + 0.51 * soilPatch.x + 0.48 * broad.z + 0.29 * grain.x + litter.r - 0.27);
  meadow = mix(meadow, litter * vec3(0.68, 0.74, 0.65), debris);
  float gaps = smoothstep(0.12, 0.43, broad.w + soilPatch.y * 0.59 + grain.z * 0.25);
  float canopy = max(woods * (1.0 - 0.73 * gaps), vRoots);
  meadow *= mix(vec3(1.0), vec3(0.23, 0.31, 0.38), canopy);
  meadow *= 1.0 - 0.54 * pow(vRoots, 9.0);
  diffuseColor.rgb *= mix(beach, meadow, inland)
                   * (1.0 + broad.x * 0.41 + soilPatch.z * 0.18) * (1.0 - wet * 0.51);

  vec3 packedGround = mix(
    mix(texture2D(stonesNR, stoneUV).rgb, texture2D(gravelNR, gravelUV).rgb, fines),
    mix(mix(texture2D(earthNR, earthUV).rgb, texture2D(grassNR, grassUV).rgb, cover),
        texture2D(litterNR, litterUV).rgb, debris), inland);
`;

export async function create(ctx) {
  const terrain = new THREE.Mesh(lakeBed(ctx), await groundMaterial(ctx));
  terrain.name = 'Lake bed and forest floor';
  terrain.receiveShadow = true;
  ctx.scene.add(terrain);
  return () => {
    if (!terrain.geometry.hasAttribute('rootShade')) bakeRoots(terrain.geometry, ctx);
  };
}
