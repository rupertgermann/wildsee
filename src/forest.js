import * as THREE from 'three';
import { contactShadows } from './understory.js';

// Trim the empty sky around the crowns to keep overdraw down.
function coniferGeometry(cells) {
  const shape = new THREE.PlaneGeometry(1, 1, 1, 2);
  const { position, uv } = shape.attributes;
  for (let i = 0; i < position.count; i++) {
    const y = [0.978, 0.56, 0][i >> 1];
    const x = (i % 2 ? 1 : -1) * [0.19, 0.35, 0.39][i >> 1];
    position.setXYZ(i, x, y, 0);
    uv.setXY(i, 0.5 + x, y);
  }
  shape.setAttribute('cell', new THREE.InstancedBufferAttribute(cells, 3));
  return shape;
}

function coniferMaterial(map) {
  const material = new THREE.MeshBasicMaterial({ map, alphaTest: 0.32 });
  material.onBeforeCompile = shader => {
    // Each tree pivots around its own trunk, including in the reflected camera.
    shader.vertexShader = 'attribute vec3 cell;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `
        vec2 toward = normalize(cameraPosition.xz - instanceMatrix[3].xz);
        float side = cell.y == 0.0 ? sign(position.x) * 0.38 : position.x;
        vec3 transformed = vec3(side * toward.y, position.y, -side * toward.x);
        vMapUv.x = 0.5 + side * cell.z;
        vMapUv = (vMapUv + cell.xy) * vec2(0.25, 0.2);
        vColor.rgb *= mix(0.55, 1.22, position.y);
      `);
  };
  return material;
}

export async function create({ scene, height, shore, rng, sun }) {
  const map = await new THREE.TextureLoader().loadAsync('/assets/forest/conifers.webp');
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;

  const random = rng(329570), foliage = rng(71491);
  const trees = [], roots = [];
  function plant(x, z, width, size, tile, color, burial, shade) {
    if (tile >= 4 && Math.abs(x) > 30) {
      // The mountain backdrop has a scattering of larches turning gold.
      const larch = size > 7 && foliage() < 0.095;
      color.multiply(larch ? new THREE.Color(2.64, 1.06, 0.51) : new THREE.Color(1.24, 0.82, 0.74));
      width *= larch ? 0.75 : 0.92;
    }
    const mirror = sun.x * (5 - z) + sun.z * x < 0 ? -1 : 1;
    const matrix = new THREE.Matrix4().makeScale(width, size, width)
      .setPosition(x, height(x, z) - burial, z);
    if (shade) roots.push({ x, z, radius: shade });
    trees.push({ matrix, color, mirror, tile, distance: Math.hypot(x, z - 6) });
  }

  for (let row = -53.85; row < 79; row += 3.45) {
    for (let col = -89; col < 89; col += 3.45) {
      const x = col + random() * 2.95;
      const z = row + random() * 2.95;
      const depth = Math.max(z - 22, Math.abs(x) - 31);
      const bank = z - shore(x);
      if (depth < random() * 3 || bank < 1.6 + random() * 4 || z >= 80 || x >= 90) continue;

      const patch = Math.sin(0.21 * x + 0.15 * z) * Math.sin(0.17 * z - 0.09 * x);
      if (random() < 0.09 + patch * 0.13) continue;
      const sapling = random() < (depth < 6 ? 0.34 : 0.16);
      const size = sapling ? 4 + random() * 7 : 13 + 3 * patch + random() * 11;
      const width = size * (0.41 + 0.24 * random());
      const light = (0.71 + 0.58 * random()) * (sapling ? 0.8 : 1) * (z < 1 ? 0.7 : 1);
      const hue = 0.8 + 0.39 * random();
      const color = new THREE.Color(hue, 1, 1.86 - hue).multiplyScalar(light);
      plant(x, z, width, size, 4 + Math.floor(random() * 16), color,
        0.4, depth < 24 || bank < 9 ? 0.75 + 0.105 * size : 0);
    }
  }

  // The headlands have a wind-pruned fringe of alder thickets and young firs.
  for (const sign of [-1, 1]) {
    for (let d = 30; d < 89; d += 0.84) {
      const patch = Math.sin(d * 0.58 + sign) + 0.5 * Math.cos(d * 1.24);
      const x = sign * d;
      if (random() < 0.59 + 0.18 * patch || d > 86) {
        const size = 3.5 + random() * 7.5;
        const tint = 0.56 + random() * 0.45;
        plant(x, shore(x) + 2.4 + random() * 4.7, size * (0.57 + random() * 0.32), size,
          [12, 14, 16, 5][Math.floor(random() * 4)], new THREE.Color(tint, tint, tint * 0.74),
          0.42, 0.95 + 0.17 * size);
      }
      if (patch < -0.75 && d < 85) continue;
      for (let j = 0; j < 1.8 + patch; j++) {
        const px = x + random() * 1.45 - 0.72;
        const bank = 1.05 + random() * 3.9;
        const size = (0.63 + 0.45 * bank) * (0.54 + random() * 1.1 + patch * 0.36);
        const light = 0.27 + random() * 0.44;
        plant(px, shore(px) + bank, size * (1.05 + 0.9 * random()), size, Math.floor(random() * 4),
          new THREE.Color(light * 0.83, light * 0.88, light * 1.54), size * 0.24, size * 0.91);
      }
    }
  }

  trees.sort((a, b) => a.distance - b.distance);
  const cells = new Float32Array(trees.length * 3);
  const forest = new THREE.InstancedMesh(coniferGeometry(cells), coniferMaterial(map), trees.length);
  forest.name = 'Inland conifer forest';
  trees.forEach(({ matrix, color, mirror, tile }, i) => {
    cells.set([tile % 4, Math.floor(tile / 4), mirror], i * 3);
    forest.setMatrixAt(i, matrix);
    forest.setColorAt(i, color);
  });
  const shadows = contactShadows(roots, (x, z) => height(x, z) + 0.068);
  shadows.name = 'Forest contact shadows';
  scene.add(forest, shadows);
}
