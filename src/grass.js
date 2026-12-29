import * as THREE from 'three';

const { smoothstep } = THREE.MathUtils;
const tau = Math.PI * 2;

// One tuft per instance. Thin blades have a folded appearance from the two
// different edge normals, without paying for a third row of vertices.
function tuft(random, count, segments, width) {
  const pos = [], normal = [], color = [], indices = [];
  function ribbon(point, n, pigment, angle) {
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [x, y, z, w, twist, light] = point(t);
      const base = pos.length / 3;
      const u = Math.cos(angle + twist), v = Math.sin(angle + twist);
      for (const side of i === n ? [0] : [-1, 1]) {
        pos.push(x - side * v * w, y, z + side * u * w);
        normal.push(u * 0.63 - v * side * 0.24, 1, v * 0.63 + u * side * 0.24);
        color.push(pigment.r * light, pigment.g * light, pigment.b * light);
      }
      if (i) {
        indices.push(base - 2, base - 1, base);
        if (i !== n) indices.push(base, base - 1, base + 1);
      }
    }
  }

  for (let i = 0; i < count; i++) {
    const a = i * 2.4 + random(), radial = Math.sqrt(random());
    const dx = Math.cos(a), dz = Math.sin(a);
    const bend = 0.22 + 1.97 * radial ** 3 + random() * 0.53;
    const length = 0.14 + random() * 0.23;
    const twist = (random() - 0.5) * 2.5;
    const w = width * (0.55 + random() * 0.55);
    const tint = random() < 0.17 ? 0xb69b59 : 0x586427;
    const leaf = new THREE.Color(tint).lerp(new THREE.Color(0x9b9d47), random() * 0.7);
    leaf.multiplyScalar(0.65 + random() * 0.62);
    ribbon(t => {
      const run = radial * 0.105 + length * (1 - Math.cos(t * bend)) / bend;
      const rise = length * Math.sin(t * bend) / bend;
      return [dx * run, rise, dz * run, w * (1 - t ** 2), twist * t, 0.17 + 1.1 * t];
    }, segments, leaf, a);
  }

  if (!count) {
    const straw = new THREE.Color(0xc9ae6b);
    const stem = t => [0.105 * t * t, 0.445 * t, 0.02 * t];
    ribbon(t => [...stem(t), 0.0016, t, 0.28 + t * 0.8], 5, straw, 0);
    for (let i = 0; i < 10; i++) {
      const h = 0.81 + i * 0.018, a = i * 2.4;
      const dx = Math.cos(a) * (1 - h) * 0.075, dz = Math.sin(a) * (1 - h) * 0.075;
      ribbon(t => {
        const [x, y, z] = stem(h + t * 0.062);
        return [x + dx * t, y, z + dz * t, t ? 0.0025 : 0.0007, 0, 0.75 + t * 0.55];
      }, 2, straw, a);
    }
  }

  const geo = new THREE.InstancedBufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(color, 3));
  geo.setIndex(indices);
  return geo;
}

// Bake curved leaves into a single cutout. These rows of fine leaves remain
// between the 3D blades and run all the way up the hillside.
function grassCard(random) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 512;
  const brush = canvas.getContext('2d');
  for (let i = 0; i < 85; ++i) {
    const spread = random() * 2 - 1;
    const x = 256 + spread * 96;
    const tip = x + spread * 114 + (random() - 0.5) * 65;
    const y = 16 + 220 * random() + 138 * spread ** 2;
    const elbow = x + (random() - 0.5) * 70;
    const width = 2 + random() * 5;
    const leaf = brush.createLinearGradient(0, 512, 0, y);
    const dry = random() < 0.09;
    leaf.addColorStop(0, '#241f0c');
    leaf.addColorStop(0.5, dry ? '#75643b' : '#4e5227');
    leaf.addColorStop(1, dry ? '#a69550' : random() < 0.4 ? '#848044' : '#677332');
    brush.fillStyle = leaf;
    brush.beginPath();
    brush.moveTo(x, 512);
    brush.quadraticCurveTo(elbow, y + 26, tip, y);
    brush.quadraticCurveTo(elbow + width, y + 23, x + width, 512);
    brush.fill();
  }
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}

function meadowMaterial(time) {
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    shader.uniforms.grassTime = time;
    shader.vertexShader = 'uniform float grassTime; attribute vec4 root, habit;\n' +
      shader.vertexShader.replace('#include <beginnormal_vertex>', `
        #include <beginnormal_vertex>
        mat2 turn = mat2(habit.x, habit.y, -habit.y, habit.x);
        objectNormal.xz = turn * objectNormal.xz;
      `).replace('#include <begin_vertex>', `
        float x = root.x, z = root.z;
        float range = distance(root.xz, cameraPosition.xz) / habit.z;
        float growth = root.w * (1.0 - smoothstep(0.71, 1.0, range));
        vec3 transformed = position * growth;
        transformed.xz = turn * transformed.xz;
        float breeze = 0.6 * sin(1.7 * grassTime - 1.15*x - 0.48*z)
                     + 0.28 * sin(2.6 * grassTime - 2.3*x + 1.4*z)
                     + 0.12 * sin(4.5 * grassTime + 7.0*z - 5.0*x);
        transformed.xz += vec2(0.10, 0.036) * transformed.y * min(1.0, position.y * 3.3) * breeze;
        transformed += root.xyz;
        vColor.rgb *= mix(vec3(0.70, 0.92, 0.82), vec3(1.44, 1.05, 1.16), habit.w);
      `);
    // Transmitted light keeps the underside of a thin leaf from turning black.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  return material;
}

// Small translucent patches follow the local slope. They soften the transition
// from stems to ground without rendering thousands of leaves into shadow maps.
function contactMaterial() {
  const material = new THREE.MeshBasicMaterial({
    color: 0x141108, transparent: true, opacity: 0.31, depthWrite: false,
  });
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec4 root, habit; varying vec2 offset;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        offset = position.xy;
        float range = distance(root.xz, cameraPosition.xz) / habit.z;
        float growth = root.w * (1.0 - smoothstep(0.7, 1.0, range));
        vec2 shift = (offset * vec2(0.215, 0.18) + vec2(0.04, 0.015)) * growth;
        vec3 transformed = root.xyz + vec3(shift.x, 0.035 + dot(habit.xy, shift), shift.y);
      `);
    shader.fragmentShader = 'varying vec2 offset;\n' +
      shader.fragmentShader.replace('#include <color_fragment>',
        'diffuseColor.a *= 1.0 - smoothstep(0.0, 1.0, length(offset));');
  };
  return material;
}

export async function create({ scene, camera, shore, height, rng, quality }) {
  const random = rng(119283);
  const roots = [];
  for (let i = -176; i < 176; i++) {
    for (let j = Math.floor(shore(i / 4) * 4); j < 132; j++) {
      const x = (i + random()) / 4, z = (j + random()) / 4;
      const bank = z - shore(x);
      if (bank < 1.35) continue;
      const patch = Math.sin(2.16*x + 1.7*z) + Math.cos(3.1*z - x) + Math.sin(5.1*x - 4.7*z) * 0.6;
      const edge = smoothstep(bank + patch * 0.54, 1.35, 3.9);
      if (random() > edge * smoothstep(patch, -2.35, -0.5)) continue;
      const angle = random() * tau;
      const size = (0.72 + random() * 0.54 + patch * 0.1) * (0.65 + edge * 0.35);
      const dry = 0.5 + 0.25 * Math.sin(0.83*x - z) + (random() - 0.5) * 0.5;
      roots.push({ x, y: height(x, z) - 0.028, z, size, dry,
        cos: Math.cos(angle), sin: Math.sin(angle), far: random() < 0.26, seed: random() < 0.12 });
    }
  }

  const scale = quality === 'film' ? 1.4 : quality === 'low' ? 0.72 : 1;
  const time = { value: 0 };
  const material = meadowMaterial(time);
  const cardMaterial = meadowMaterial(time);
  cardMaterial.map = grassCard(rng(230971));
  cardMaterial.alphaTest = 0.39;

  // The same clumps persist at all distances. Extra leaves shrink into the
  // ground before their instance records are dropped from the GPU buffer.
  function layer(name, geometry, radius, { farRadius = radius, seeds = false, contact = false, cards = false } = {}) {
    const population = cards ? roots.filter(r => r.cos < 0.9) : roots;
    const capacity = cards ? population.length : Math.min(roots.length, Math.ceil(16 * Math.PI * (farRadius * scale + 1) ** 2));
    const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
      .setUsage(THREE.DynamicDrawUsage);
    const root = attr(), habit = attr();
    geometry.setAttribute('root', root);
    geometry.setAttribute('habit', habit);
    const mesh = new THREE.Mesh(geometry, contact ? contactMaterial() : cards ? cardMaterial : material);
    mesh.name = name;
    mesh.frustumCulled = false;
    mesh.receiveShadow = !contact;
    scene.add(mesh);
    return (x, z) => {
      let n = 0;
      for (const r of population) {
        if (seeds && !r.seed) continue;
        const reach = cards ? radius : (r.far ? farRadius : radius) * scale;
        if ((r.x - x) ** 2 + (r.z - z) ** 2 > (reach + 0.32) ** 2) continue;
        root.setXYZW(n, r.x, r.y, r.z, cards ? r.size * (1.04 + 0.27 * r.sin) : r.size);
        if (contact) {
          r.slopeX ??= (height(r.x + 0.06, r.z) - r.y - 0.028) / 0.06;
          r.slopeZ ??= (height(r.x, r.z + 0.06) - r.y - 0.028) / 0.06;
          habit.setXYZW(n++, r.slopeX, r.slopeZ, reach, 0);
        } else {
          habit.setXYZW(n++, r.cos, r.sin, reach, r.dry);
        }
      }
      geometry.instanceCount = n;
      for (const buffer of [root, habit]) {
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0, n * 4);
        buffer.needsUpdate = true;
      }
    };
  }
  const shade = new THREE.InstancedBufferGeometry();
  shade.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, -1, 1, 0, 1, -1, 0, 1, 1, 0], 3));
  shade.setIndex([0, 1, 2, 1, 3, 2]);
  const cards = new THREE.InstancedBufferGeometry();
  cards.setAttribute('position', new THREE.Float32BufferAttribute([
    -0.18, -0.12, 0, 0.18, -0.12, 0, -0.37, 0.29, 0, 0.37, 0.29, 0,
  ], 3));
  cards.setAttribute('normal', new THREE.Float32BufferAttribute([
    -0.38, 1, 0, 0.38, 1, 0, -0.38, 1, 0, 0.38, 1, 0,
  ], 3));
  cards.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12).fill(1), 3));
  cards.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
  cards.setIndex([0, 1, 2, 1, 3, 2]);
  // The far layer covers the entire meadow and only needs one upload.
  const fillHillside = layer('Grass on the hillside', cards, 64, { cards: true });
  fillHillside(0, 0);
  const layers = [
    layer('Grass contact shadows', shade, 6.5, { contact: true }),
    layer('Fescue', tuft(random, 6, 2, 0.007), 6.5, { farRadius: 10 }),
    layer('Fescue blades', tuft(random, 12, 2, 0.005), 5.1),
    layer('Fine grass', tuft(random, 16, 3, 0.0038), 3.8),
    layer('Fescue seed heads', tuft(random, 0), 8, { seeds: true }),
  ];
  let lastX = Infinity, lastZ = Infinity;
  function update(t) {
    time.value = t;
    const { x, z } = camera.position;
    if ((lastX - x) ** 2 + (lastZ - z) ** 2 < 0.09) return;
    for (const refresh of layers) refresh(x, z);
    lastX = x;
    lastZ = z;
  }
  update(0);
  return update;
}
