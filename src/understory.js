import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const root = '/assets/understory/';
const turn = Math.PI * 2;

// Leaf bounds and petiole X in the 1024 px Shrub 04 atlas.
const blades = [
  [242, 657, 93, 280, 65], [443, 412, 104, 231, 78],
  [385, 717, 105, 232, 78], [135, 103, 94, 224, 4],
  [623, 397, 85, 199, 60], [565, 702, 86, 199, 60],
];

function shrub(random) {
  const pos = [], uv = [], colors = [], indices = [];
  function vertex(p, u, v, brightness) {
    pos.push(p.x, p.y, p.z);
    uv.push(u / 1024, v / 1024);
    colors.push(brightness, brightness, brightness);
  }

  function leaf(base, angle, rise, length) {
    const [u, v, width, height, pivot] = blades[Math.floor(random() * blades.length)];
    const light = (0.64 + random() * 0.49) * Math.min(1, 0.38 + base.y * 2.4);
    const roll = random() - 0.5;
    const dx = Math.cos(angle), dz = Math.sin(angle);
    const first = pos.length / 3;
    // A small bend along the midrib. Anchor each scan where its petiole meets the stem.
    for (const t of [0, 0.52, 1]) {
      const along = length * t * Math.cos(rise);
      for (const x of [-1, width + 1]) {
        const across = (x - THREE.MathUtils.lerp(pivot, width / 2, t)) * length / height;
        const y = length * t * (Math.sin(rise) + 0.48 * (1 - t)) + roll * across;
        const p = base.clone().add(new THREE.Vector3(dx * along - dz * across, y, dz * along + dx * across));
        vertex(p, u + x, v + height * (1 - t), light);
      }
    }
    for (const i of [first, first + 2]) indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
  }

  function shoot(origin, angle, reach, height, count, lateral) {
    let a = angle + random() * turn;
    const first = pos.length / 3;
    const segments = lateral ? 1 : 3;
    const joints = [];
    for (let j = 0; j <= segments; j++) {
      const t = j / segments;
      const r = reach * t * (1.3 - 0.3 * t);
      const p = origin.clone().add(new THREE.Vector3(r * Math.cos(angle), height * t, r * Math.sin(angle)));
      joints.push(p);
      for (let k = 0; k < 3; k++) {
        const theta = k * turn / 3;
        const radius = (lateral ? 0.00165 : 0.0028) * (1 - 0.82 * t);
        vertex(p.clone().add(new THREE.Vector3(radius * Math.cos(theta), 0, radius * Math.sin(theta))),
          872 + 10 * k, 856 - t * 610, 0.65);
      }
      if (j === 0) continue;
      const i = first + 3 * j;
      for (let k = 0; k < 3; k++) {
        const m = i + k, n = i + (k + 1) % 3;
        indices.push(m - 3, m, n, n, n - 3, m - 3);
      }
    }
    for (let j = lateral ? 1 : 3; j <= count; j++) {
      const t = segments * j / count;
      const i = Math.ceil(t) - 1;
      const base = joints[i].clone().lerp(joints[i + 1], t - i);
      a += 2.4 + (random() - 0.5) * 0.42;
      leaf(base, a, random() * 0.96 - 0.38 + j / count * 0.45, 0.046 + random() * 0.037);
      if (!lateral && (j === 3 || j === 6))
        shoot(base, a, 0.085 + random() * 0.065, 0.07 + random() * 0.09, 4, true);
    }
  }

  for (let i = 0; i < 5; i++)
    shoot(new THREE.Vector3(), i * 2.4, i * 0.043 + 0.02, 0.36 - i * 0.035 + 0.09 * random(), 9, false);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// The same frond scans as the large ferns, on simpler curved ribbons for full beds.
function bracken(random) {
  const pos = [], uv = [], indices = [], colors = [];
  const fronds = [[91, 114, 149, 857], [321, 25, 145, 757], [731, 112, 126, 805]];
  for (let j = 0; j < 11; j++) {
    const [u, v, w, h] = fronds[j % 3];
    const a = j * 2.4 + random() * 0.4;
    const dx = Math.cos(a), dz = Math.sin(a);
    const radius = 0.13 + 0.5 * (j / 11) + 0.13 * random();
    const rise = 0.46 + 0.24 * random() - 0.16 * (j / 11);
    const drop = 0.18 + 0.72 * (j / 11);
    const tilt = random() - 0.5;
    const halfWidth = 0.046 + random() * 0.026;
    const hue = 0.78 + random() * 0.39;
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      const r = radius * t * (0.32 + t * 0.68);
      const y = rise * t * (1.69 - drop - t * t * 0.63);
      const b = pos.length / 3;
      for (const side of [-1, 1]) {
        const s = halfWidth * side;
        pos.push(dx * r - dz * s, y + tilt * s * (1.9 * t - 0.7), dz * r + dx * s);
        uv.push((u + w * (side + 1) / 2) / 1024, (v + h * (1 - t)) / 1024);
        const light = 0.38 + t * 0.84;
        colors.push(light * hue, light, light * 0.82);
      }
      if (i) indices.push(b - 2, b - 1, b, b, b - 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// Three splayed, bent planes with independent silhouettes per stand. The atlas
// contains orthographic renders of four different species at several angles.
function thicket(row) {
  const pos = [], uv = [], indices = [], colors = [], normal = [];
  for (let k = 0; k < 3; k++) {
    const column = (row + k) % 4;
    const a = turn * k / 3, dx = Math.cos(a), dz = Math.sin(a);
    for (let j = 0; j <= 2; j++) {
      const y = j / 2, b = pos.length / 3;
      const spread = 0.07 + 0.25 * y * y;
      for (const side of [-1, 1]) {
        const x = side * 0.5;
        pos.push(x * dx - spread * dz, y, x * dz + spread * dx);
        uv.push((column + 0.5 + x * 0.99) / 4, 1 - (row + 0.994 - 0.988 * y) / 4);
        normal.push(x * dx - 0.28 * dz, 0.8, x * dz + 0.28 * dx);
        const light = 0.36 + 0.87 * y;
        colors.push(light, light, light);
      }
      if (j) indices.push(b - 2, b - 1, b, b, b - 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geo.setIndex(indices);
  return geo;
}

// Soft, terrain-following contact darkening survives when shadow maps are off.
export function contactShadows(plants, height) {
  const pos = [], colors = [], indices = [];
  for (const { x, z, radius } of plants) {
    const start = pos.length / 3;
    for (let j = -2; j <= 2; j++) {
      for (let i = -2; i <= 2; i++) {
        const px = x + radius * i / 2, pz = z + radius * j / 2;
        pos.push(px, height(px, pz) + 0.009, pz);
        colors.push(0, 0, 0, 0.42 * Math.max(0, 1 - (i*i + j*j) / 4) ** 2);
        if (j < 2 && i < 2) {
          const a = start + (j + 2) * 5 + i + 2;
          indices.push(a, a + 5, a + 1, a + 1, a + 5, a + 6);
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  geo.setIndex(indices);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
  }));
}

export async function create({ scene, shore, height, rng, quality }) {
  const loader = new THREE.TextureLoader().setPath(root + 'textures/');
  const [ferns, alpha, map, alphaMap, normalMap, atlas] = await Promise.all([
    new GLTFLoader().loadAsync(root + 'fern.gltf'),
    ...['fern_02_alpha_2k', 'shrub_04_diff_1k', 'shrub_04_alpha_1k', 'shrub_04_nor_gl_1k']
      .map(file => loader.loadAsync(file + '.jpg')),
    loader.loadAsync('groves.webp'),
  ]);
  for (const texture of [alpha, map, alphaMap, normalMap]) {
    texture.flipY = false;
    texture.anisotropy = 4;
  }
  map.colorSpace = THREE.SRGBColorSpace;
  const leaves = new THREE.MeshStandardMaterial({
    map, alphaMap, normalMap, normalScale: new THREE.Vector2(0.55, 0.55),
    alphaTest: 0.39, vertexColors: true, roughness: 0.83, side: THREE.DoubleSide,
  });
  const variants = [...ferns.scene.children];
  for (const { material } of variants) {
    material.alphaMap = alpha;
    material.alphaTest = 0.31;
    material.map.anisotropy = 4;
    material.normalScale.setScalar(0.56);
  }
  const shapeRandom = rng(731128);
  variants.push(new THREE.Mesh(shrub(shapeRandom), leaves), new THREE.Mesh(shrub(shapeRandom), leaves));

  const brackenMaterial = variants[0].material.clone();
  brackenMaterial.vertexColors = true;
  variants.push(new THREE.Mesh(bracken(shapeRandom), brackenMaterial));

  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 2;
  const standMaterial = new THREE.MeshLambertMaterial({
    map: atlas, alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true,
  });
  // Each panel represents a volume of leaves lit from above on both sides.
  standMaterial.onBeforeCompile = shader => {
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_begin>',
      THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', ''));
  };
  for (let row = 0; row < 4; row++) variants.push(new THREE.Mesh(thicket(row), standMaterial));

  const random = rng(731129);
  const patches = new Map(), roots = [];
  function plant(shape, x, z, width, tall, warmth) {
    const key = [shape, Math.floor(x / 18), Math.floor(z / 18)].join(',');
    if (!patches.has(key)) patches.set(key, { shape, plants: [] });
    const rotation = random() * turn;
    const tint = warmth + 0.2 * (random() - 0.5);
    patches.get(key).plants.push({ x, z, width, tall, rotation, tint });
    if (shape <= 6) roots.push({ x, z, radius: width * (shape === 4 || shape === 5 ? 0.37 : 0.48) });
  }

  // Larger colonies inland. Along the edge let individual fronds run into
  // the meadow and leave the open gravel cove free of woodland shrubs.
  for (let i = 0; i < 2150; i++) {
    const x = random() * 110 - 55;
    const bank = 3.2 + random() * 42;
    const z = shore(x) + bank;
    const near = Math.abs(x) < 28 && z < 20;
    const clearing = Math.sin(0.39*x-0.18*z) * Math.sin(0.43*z+0.22*x);
    if (bank < 6 && Math.abs(x) < 11 && random() < 0.7) continue;
    if (clearing > 0.38 + random()*0.43) continue;
    const species = Math.floor(random() * 4);
    const size = (0.72 + 0.71 * random()) * (near ? 0.8 : 1.48);
    const warmth = random() ** 2;
    const count = 3 + Math.floor(5 * random());
    roots.push({ x, z, radius: size * 0.94 });
    for (let j = 0; j < count; j++) {
      const r = Math.sqrt(j) * size * 0.5, a = j * 2.4 + random();
      const px = x + r * Math.cos(a), pz = z + r * Math.sin(a);
      const depth = pz - shore(px);
      const scale = size * (0.74 + 0.54 * random()) * (1 - 0.32 * j / count);
      if (depth < 3.2 || Math.hypot(px - 4, pz - 5) < 2.1) continue;
      if (quality === 'low' && j % 3 === 2) continue;
      if (near && (species === 3 || j === 1)) {
        const shape = j === 0 ? i % 4 : 6;
        plant(shape, px, pz, scale * 1.45, scale * 1.43, warmth);
      } else if (near && j === 0) {
        plant(4 + i % 2, px, pz, scale * 1.7, scale * 1.76, warmth);
      } else {
        const width = scale * [1.05, 1.16, 1.1, 1.53][species];
        const tall = scale * [1.04, 0.69, 0.78, 0.65][species];
        plant(7 + species, px, pz, width, tall, warmth);
      }
    }
  }

  const group = new THREE.Group();
  group.name = 'Ferns and low shrubs';
  const pivot = new THREE.Object3D();
  const color = new THREE.Color();
  for (const { shape, plants } of patches.values()) {
    const { geometry, material } = variants[shape];
    const mesh = new THREE.InstancedMesh(geometry, material, plants.length);
    mesh.castShadow = quality !== 'low';
    mesh.receiveShadow = true;
    plants.forEach(({ x, z, width, tall, rotation, tint }, n) => {
      pivot.position.set(x, height(x, z) - (shape > 6 ? tall * 0.11 : 0.018), z);
      pivot.rotation.set(0.14 * (tint - 0.5), rotation, 0.08 * Math.cos(rotation));
      pivot.scale.set(width, tall * (0.89 + 0.28 * tint), width);
      pivot.updateMatrix();
      mesh.setMatrixAt(n, pivot.matrix);
      color.setRGB(0.87 + tint * 0.61, 1.05 - tint * 0.15, 0.73 - tint * 0.21);
      if (shape >= 7) color.multiplyScalar(shape === 8 ? 0.83 : 1.63);
      mesh.setColorAt(n, color);
    });
    group.add(mesh);
  }
  group.add(contactShadows(roots, height));
  scene.add(group);
}
