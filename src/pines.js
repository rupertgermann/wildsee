import * as THREE from 'three';
import { contactShadows } from './understory.js';

const TAU = Math.PI * 2;
const V = THREE.Vector3;
const up = new V(0, 1, 0);

function surface() {
  const pos = [], normals = [], colors = [], uv = [], indices = [];
  return {
    add(p, n, u, v, light) {
      pos.push(p.x, p.y, p.z);
      normals.push(n.x, n.y, n.z);
      colors.push(light, light, light);
      uv.push(u, v);
      return pos.length / 3 - 1;
    },
    quad(a, b, c, d) {
      indices.push(a, b, c, c, b, d);
    },
    finish() {
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
      geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
      geometry.setIndex(indices);
      return geometry;
    }
  };
}

// A spray grows out along the branch, with a second axis controlling its roll.
// Normals follow the outside of the crown so the individual planes blend together.
function spray(needles, p, dir, width, light, random) {
  const tile = Math.floor(random() * 4);
  const u = tile % 2 * 0.5;
  const v = tile >= 2 ? 0.5 : 0;
  const normal = dir.clone().normalize().addScaledVector(up, 0.52).normalize();
  for (let j = 0; j < 2; j++) {
    for (let i = 0; i < 2; i++) {
      const point = p.clone().addScaledVector(dir, j - 0.025).addScaledVector(width, i - 0.5);
      const n = normal.clone().addScaledVector(width, (i - 0.5) * 1.5).normalize();
      const k = needles.add(point, n, u + i * 0.5, v + j * 0.5, light * (0.7 + j * 0.66));
      if (i && j) needles.quad(k - 3, k - 2, k - 1, k);
    }
  }
}

function tree(random, crownBase, spread) {
  const wood = surface(), needles = surface();
  const height = 16;
  const lean = random() * 0.56 - 0.28;
  const center = y => new V(lean * (y / height) ** 2, y, 0.065 * Math.sin(y * 0.5));
  const radius = y => 0.224 * (1 - y / height) ** 0.83;
  const sides = 26;
  for (const y of [-0.6, -0.02, 0.15, 0.4, 0.8, 1.6, 2.7, 4, 6, 8, 10, 12, 14, 15, 15.95]) {
    const flare = Math.exp(-Math.max(0, y) * 3);
    for (let i = 0; i <= sides; i++) {
      const a = i * TAU / sides;
      const n = new V(Math.cos(a), 0, Math.sin(a));
      const rib = Math.cos(7 * a + y * 0.16) + 0.5 * Math.sin(4 * a);
      const r = radius(y) * (1 + rib * 0.045 + flare * (0.69 + rib * 0.41));
      const p = center(y).addScaledVector(n, r);
      const k = wood.add(p, n, i / sides, y * 0.58, 0.87 - 0.54 * flare);
      if (i && k > sides) wood.quad(k - sides - 2, k - 1, k - sides - 1, k);
    }
  }

  function bough(y, azimuth, length, slope, dead) {
    const axis = new V(Math.cos(azimuth), 0, Math.sin(azimuth));
    const across = new V(-axis.z, 0, axis.x);
    const origin = center(y);
    const bend = random() * 0.4 - 0.2;
    const at = t => origin.clone().addScaledVector(axis, length * t)
      .addScaledVector(up, length * t * (slope + t * 0.25))
      .addScaledVector(across, bend * t * t);
    const thickness = Math.min(radius(y) * 0.5, 0.015 + 0.009 * length);
    const sections = dead ? 2 : 3;
    for (let j = 0; j <= sections; j++) {
      const t = j / sections;
      for (let i = 0; i <= 4; i++) {
        const a = i * Math.PI / 2;
        const n = across.clone().multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
        const p = at(t).addScaledVector(n, thickness * (1.04 - t));
        const k = wood.add(p, n, i / 16, t * length, 0.64);
        if (j && i) wood.quad(k - 6, k - 1, k - 5, k);
      }
    }
    if (dead) return;

    const count = Math.ceil(7.5 * length);
    const light = (0.83 + 0.54 * random()) * (0.78 + y / height * 0.43);
    for (let i = 0; i <= count; i++) {
      const t = 0.15 + 0.85 * i / count;
      const side = i % 2 ? 1 : -1;
      const size = Math.min(0.86, 0.18 + length * 0.47) * (0.57 + 0.73 * random());
      const dir = axis.clone().multiplyScalar(0.29 + t * 0.56)
        .addScaledVector(across, side * (1 - t ** 3) * (0.42 + random() * 0.72))
        .addScaledVector(up, slope + random() * 1.12 + t * 0.56 - 0.76)
        .normalize().multiplyScalar(size);
      const width = new V().crossVectors(dir, up).normalize()
        .applyAxisAngle(dir.clone().normalize(), random() * 2.7 - 1.35).multiplyScalar(size * 0.68);
      spray(needles, at(t), dir, width, light * (0.66 + t * 0.45), random);
    }
  }

  for (let y = 0.86; y < crownBase + 0.8; y += 0.14 + random() * 0.23) {
    bough(y, random() * TAU, 0.26 + random() ** 2 * 0.73, random() * 0.65 - 0.52, true);
  }
  for (let y = crownBase; y < height; y += 0.24 + random() * 0.48) {
    const fraction = (y - crownBase) / (height - crownBase);
    const reach = spread * (1 - fraction) ** 0.63;
    const count = 4 + Math.floor(random() * 4);
    const start = random() * TAU;
    for (let j = 0; j < count; j++) {
      if (random() < 0.11) continue;
      bough(y - random() * 0.48, start + j * TAU / count + random() * 0.44,
        reach * (0.51 + random() * 0.61), -0.49 + fraction * 0.4 + random() * 0.32, false);
    }
  }
  for (let i = 0; i < 4; i++) {
    const a = i * TAU / 4;
    spray(needles, center(15.61), new V(0.12 * Math.cos(a), 0.4 + random() * 0.24, 0.12 * Math.sin(a)),
      new V(-0.24 * Math.sin(a), 0, 0.24 * Math.cos(a)), 1.1, random);
  }
  return [wood.finish(), needles.finish()];
}

function grove(ctx, random) {
  const trees = [];
  function plant(x, z, size, type) {
    const y = ctx.height(x, z) - 0.04;
    const matrix = new THREE.Matrix4().makeRotationY(random() * TAU)
      .scale(new V(size, size * (0.89 + random() * 0.24), size)).setPosition(x, y, z);
    trees.push({ x, z, size, type, matrix, tint: 0.8 + random() * 0.31 });
    ctx.colliders.push({ x, z, r: size * 0.31 });
  }
  for (const [x, z, size, type] of [
    [-2.6, 2.1, 1, 1], [7.5, 3.2, 0.92, 0], [-4.6, 3.8, 0.63, 2],
    [-8, 2.4, 1.07, 0], [10, 5.2, 0.44, 2], [14, 2.6, 0.77, 1],
    [-16, 5.3, 0.72, 0], [-19, 3.6, 0.92, 1], [22, 3.5, 0.84, 0],
  ]) plant(x, Math.max(z, ctx.shore(x) + 1.5), size, type);
  for (let trial = 0; trial < 400 && trees.length < 55; trial++) {
    const x = random() * 60 - 30, z = 7.3 + random() * 15.7;
    const size = 0.55 + random() * 0.68;
    if (trees.some(t => Math.hypot(t.x - x, t.z - z) < 1.75 * (size + t.size))) continue;
    plant(x, z, size, Math.floor(random() * 3));
  }
  return trees;
}

export async function create(ctx) {
  const loader = new THREE.TextureLoader();
  const [bark, normal, needles] = await Promise.all(['bark.jpg', 'normal.jpg', 'needles.webp']
    .map(name => loader.loadAsync('/assets/pines/' + name)));
  bark.colorSpace = needles.colorSpace = THREE.SRGBColorSpace;
  for (const tex of [bark, normal]) {
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = 4;
  }
  const materials = [
    new THREE.MeshStandardMaterial({ map: bark, normalMap: normal, vertexColors: true, roughness: 0.94 }),
    new THREE.MeshLambertMaterial({
      map: needles, alphaTest: 0.5, side: THREE.DoubleSide,
      vertexColors: true, color: 0xe7dfff,
      emissive: 0x545c6a, emissiveMap: needles,
    }),
  ];
  const clock={value:0};
  // Both faces represent the same cluster of sunlit needles.
  materials[1].onBeforeCompile = shader => {
    shader.uniforms.pineClock=clock;
    shader.vertexShader='uniform float pineClock;\n'+shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      vec3 anchor=instanceMatrix[3].xyz;
      float air=sin(.48*anchor.x+.65*anchor.z+.74*pineClock+position.y*.25);
      float flex=smoothstep(.2,2.3,length(position.xz));
      transformed.xz+=flex*vec2(.018,.012)*(air+.39*sin(pineClock*1.53+position.y));
    `);
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      '#include <normal_fragment_begin>\nnormal *= faceDirection;');
  };
  const trees = grove(ctx, ctx.rng(80734));
  ctx.scene.add(contactShadows(trees.map(({ x, z, size }) => ({ x, z, radius: size * 1.15 })), ctx.height));
  const shapes = [[3.5, 2.7], [5.1, 2.5], [1.65, 2.22]];
  shapes.forEach(([base, spread], type) => {
    const geometry = tree(ctx.rng(81921 + type), base, spread);
    for (const near of [true, false]) {
      const group = trees.filter(t => t.type === type && (t.z < 7) === near);
      if (!group.length) continue;
      geometry.forEach((g, index) => {
        const mesh = new THREE.InstancedMesh(g, materials[index], group.length);
        mesh.name = index ? 'Fir crowns' : 'Fir trunks';
        mesh.castShadow = mesh.receiveShadow = true;
        group.forEach(({ matrix, tint }, i) => {
          mesh.setMatrixAt(i, matrix);
          mesh.setColorAt(i, new THREE.Color().setScalar(tint));
        });
        ctx.scene.add(mesh);
      });
    }
  });
  return t=>{clock.value=t};
}
