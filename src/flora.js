import * as THREE from 'three';

const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);
const radial = (a, r, y = 0) => new THREE.Vector3(r * Math.cos(a), y, -r * Math.sin(a));

export async function create({ scene, rng, height, shore }) {
  const random = rng(170483);
  const range = (a, b) => a + random() * (b - a);
  const positions = [], colors = [], indices = [], bends = [];
  const color = new THREE.Color();

  function plant(x, z, kind) {
    const bell = kind === 'bell', daisy = kind === 'daisy';
    const root = new THREE.Vector3(x, height(x, z) - 0.023, z);
    const h = range(0.27, 0.49) * (daisy ? 1.12 : 1);
    const lean = radial(random() * TAU, range(0.025, 0.14));
    const stem = t => root.clone().addScaledVector(up, h * t).addScaledVector(lean, t * t);
    const tint = range(0.72, 1.04);
    const flex = range(0.35, 0.65) * h;

    function point(p, hex, brightness) {
      positions.push(p.x, p.y, p.z);
      color.setHex(hex).multiplyScalar(brightness * tint);
      colors.push(color.r, color.g, color.b);
      const t = THREE.MathUtils.clamp((p.y - root.y) / h, 0, 1);
      bends.push(x, z, t * t * flex);
    }

    // Join adjacent rows, wrapping tubes but leaving leaf and petal edges open.
    function surface(rows, columns, closed, emit) {
      const start = positions.length / 3;
      for (let j = 0; j < rows; j++) {
        for (let i = 0; i < columns; i++) {
          emit(j, i, TAU * i / columns);
          if (!j || (!closed && i === columns - 1)) continue;
          const a = start + (j - 1) * columns + i;
          const b = i === columns - 1 ? a - i : a + 1;
          indices.push(a, b, a + columns, b, b + columns, a + columns);
        }
      }
    }

    surface(6, 4, true, (j, i, a) => {
      point(stem(j / 5).add(radial(a, 0.0016 - j * 0.00015)), 0x7d8b40, 0.32 + j * 0.14);
    });
    let azimuth = random() * TAU;
    for (let k = 0; k < 5; k++) {
      azimuth += 2.4;
      const base = stem(0.14 + k * 0.145);
      const length = range(0.06, 0.12) * (1 - 0.11 * k);
      const rise = range(0.38, 0.95);
      surface(4, 3, false, (j, i) => {
        const t = j / 3, edge = i - 1;
        const p = radial(azimuth, length * t, length * (rise * t - 0.49 * t * t));
        p.add(radial(azimuth - Math.PI / 2, length * edge * [0.012, 0.115, 0.075, 0.002][j]));
        if (edge && (j === 1 || j === 2)) p.y += 0.004;
        point(p.add(base), edge ? 0x688034 : 0x91a34f, 0.42 + k * 0.09 + t * 0.22);
      });
    }

    const tip = stem(1);
    const axis = radial(random() * TAU, 1, bell ? range(-0.9, 0.3) : range(1.1, 4)).normalize();
    const rotation = new THREE.Quaternion().setFromUnitVectors(up, axis);
    const size = range(0.8, 1.14);
    const head = p => p.multiplyScalar(size).applyQuaternion(rotation).add(tip);
    if (bell) {
      // Five lobes flare from the fused corolla. Dark folds separate the veins.
      const violet = random() < 0.5 ? 0x8980cc : 0x8074bd;
      surface(5, 20, true, (j, i, a) => {
        const lobe = 0.5 + 0.5 * Math.cos(5 * a);
        const r = [0.001, 0.006, 0.009, 0.011, 0.013 + 0.004 * lobe][j];
        const y = [0, 0.004, 0.013, 0.02, 0.022 + 0.007 * lobe][j];
        point(head(radial(a, r, y)), j ? violet : 0x718239, (0.54 + 0.15 * j) * (0.8 + 0.2 * lobe));
      });
      surface(2, 4, true, (j, i, a) => point(head(radial(a, 0.0008, j * 0.027)), 0xe9d9a1, 0.9));
      return;
    }

    const count = daisy ? Math.floor(range(15, 22)) : 5;
    const disk = daisy ? 0.007 : 0.004;
    const petal = daisy ? 0xf3efdf : 0xfac331;
    for (let k = 0; k < count; k++) {
      const a = TAU * k / count + range(-0.04, 0.04);
      const length = daisy ? range(0.015, 0.022) : range(0.008, 0.012);
      const lift = daisy ? range(-0.007, 0.004) : range(0.004, 0.008);
      surface(4, 3, false, (j, i) => {
        const t = [0, 0.5, 0.89, 1][j], edge = i - 1;
        const w = [0.25, 0.85, 1, 0.43][j] * (daisy ? 0.0031 : 0.006);
        const p = radial(a, disk * 0.72 + t * length, lift * t * t + Math.abs(edge) * w * 0.24);
        p.add(radial(a - Math.PI / 2, w * edge));
        point(head(p), petal, j ? 0.91 + t * 0.09 : 0.48);
      });
    }
    surface(4, 12, true, (j, i, a) => {
      const r = disk * [0.22, 1, 0.74, 0.02][j];
      const y = disk * [-0.46, 0.12, 0.48, 0.6][j];
      point(head(radial(a, r, y)), [0x718337, 0xc98a1c, 0xf1b41e, 0xd89014][j], range(0.78, 1.15));
    });
  }

  function patch(cx, inland, kind, n) {
    const cz = shore(cx) + inland;
    for (let i = 0; i < n; i++) {
      const offset = radial(random() * TAU, range(0.045, 0.54));
      const x = cx + offset.x, z = cz + offset.z * 0.68;
      if (z - shore(x) >= 2.5 && z - shore(x) <= 7.5) plant(x, z, kind);
    }
  }
  patch(2.15, 2.95, 'daisy', 5);
  patch(4.65, 3.18, 'bell', 6);
  for (let i = 0; i < 21; i++) {
    const x = range(-23, 23), inland = range(2.8, 7.2);
    if (x > 1 && x < 5.5 && inland < 4) continue;
    patch(x, inland, ['bell', 'daisy', 'buttercup'][i % 3], Math.floor(range(3, 10)));
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('bend', new THREE.Float32BufferAttribute(bends, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.86 });
  const time = { value: 0 };
  material.onBeforeCompile = shader => {
    shader.uniforms.floraTime = time;
    shader.vertexShader = 'uniform float floraTime; attribute vec3 bend;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      vec3 phase = vec3(1.7, 2.6, 4.5) * floraTime
        + vec3(-1.15, -2.3, -5.) * bend.x + vec3(-.48, 1.4, 7.) * bend.y;
      transformed.xz += vec2(.10, .036) * bend.z * dot(sin(phase), vec3(.6, .28, .12));`);
  };
  const flowers = new THREE.Mesh(geometry, material);
  flowers.name = 'Shore meadow wildflowers';
  flowers.receiveShadow = true;
  scene.add(flowers);
  return t => { time.value = t; };
}
