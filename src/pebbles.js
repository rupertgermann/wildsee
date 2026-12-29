import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';

const palette = [
  0x89857c, 0x726c60, 0x806f5e, 0x665c53, 0x91857a, 0x7d7770,
  0x5e6060, 0x605e58, 0x494949, 0xa39e8f, 0x977762, 0xb9b4a7,
];

function cobble(detail, chipped, random) {
  const geo = new THREE.IcosahedronGeometry(1, detail);
  const position = geo.attributes.position;
  const point = new THREE.Vector3();
  const colors = [];
  const phase = random() * 6.28;
  const cut = new THREE.Vector3(1, random() - 0.4, random() - 0.5).normalize();
  for (let i = 0; i < position.count; i++) {
    point.fromBufferAttribute(position, i);
    const { x, y, z } = point;
    point.multiplyScalar(1 + 0.08 * Math.sin(4*x + 2*z + phase) + 0.06 * Math.sin(5*y - 3*z));
    if (chipped) {
      point.addScaledVector(cut, -Math.max(0, point.dot(cut) - 0.66));
      point.y = Math.min(point.y, 0.78 - point.z * 0.18);
    }
    position.setXYZ(i, point.x, point.y, point.z);
    const ao = 0.45 + 0.55 * THREE.MathUtils.smoothstep(point.y, -0.5, 0.55);
    colors.push(ao, ao, ao);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return toCreasedNormals(geo, chipped ? 0.87 : 1.65);
}

function stoneMaterial(grain, waterLevel) {
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  // The grain image is a linear multiplier around 0.52, tinted per instance.
  const mat = new THREE.MeshStandardMaterial({
    map: grain, bumpMap: grain, bumpScale: 0.00115, vertexColors: true,
  });
  mat.onBeforeCompile = shader => {
    shader.uniforms.lakeY = { value: waterLevel };
    shader.vertexShader = 'uniform float lakeY; varying float wet, immersed;\n' + shader.vertexShader.replace(
      '#include <uv_vertex>', `#include <uv_vertex>
      vec3 center = instanceMatrix[3].xyz;
      vec2 offsetUV = fract(center.xz * vec2(3.21, 4.77));
      float sizeUV = clamp(length(instanceMatrix[0].xyz) * 5.0, 0.14, 0.9);
      vMapUv = vMapUv * sizeUV + offsetUV;
      vBumpMapUv = vMapUv;
      float elevation = (instanceMatrix * vec4(position, 1.0)).y - lakeY;
      immersed = 1.0 - smoothstep(-0.035,0.008,elevation);
      wet = 1.0 - smoothstep(0.018, 0.11 + 0.05 * offsetUV.x, elevation);`);
    shader.fragmentShader = 'varying float wet, immersed;\n' + shader.fragmentShader.replace(
      '#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      diffuseColor.rgb *= mix(1.0, 0.54, wet);
      float mica = clamp(texture2D(map, vMapUv).g * 1.7, 0., 1.);
      roughnessFactor = mix(0.92-.18*mica, 0.49-.205*mica + 0.40 * immersed, wet);`);
  };
  return mat;
}

// Scatter from large to small so gravel can fill the gaps in the cobble beds.
function beds(shore, random, low) {
  const patches = Array.from({ length: 95 }, () => ({
    x: random() * 54 - 27, d: (random() - 0.47) * 3.65, radius: 0.25 + 0.95 * random(),
  }));
  const cells = new Map();
  const stones = [];
  for (const [attempts, min, max] of [[620, 0.145, 0.3], [1830, 0.07, 0.145], [7100, 0.02, 0.07]]) {
    for (let i = 0; i < attempts * (low ? 0.52 : 1); i++) {
      const patch = patches[Math.floor(random() * patches.length)];
      const spread = () => (random() + random() - 1) * patch.radius;
      const clustered = random() < 0.75;
      const x = clustered ? patch.x + spread() * 1.9 : random() * 54 - 27;
      const d = clustered ? patch.d + spread() : (random() - 0.5) * 6;
      const z = shore(x) + d;
      const r = (min + (max - min) * random() ** 1.5) * 0.5;
      const key = Math.floor(x * 3) * 1000 + Math.floor(z * 3);
      let clear = true;
      for (let k = -1; k <= 1 && clear; k++) {
        for (let j = -1; j <= 1 && clear; j++) {
          const bucket = cells.get(key + k * 1000 + j);
          if (bucket?.some(s => (x-s.x)**2 + (z-s.z)**2 < (0.79 * (r+s.r))**2)) clear = false;
        }
      }
      if (!clear) continue;
      const stone = { x, z, r };
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(stone);
      stones.push(stone);
    }
  }
  return stones;
}

export async function create({ scene, height, shore, rng, waterLevel = 0, quality }) {
  const loader = new THREE.TextureLoader().setPath('/assets/pebbles/');
  const [grain, contact] = await Promise.all(['gneiss.jpg', 'contact.png'].map(file => loader.loadAsync(file)));
  const random = rng(731109);
  const low = quality === 'low';
  const stones = beds(shore, random, low);
  const mat = stoneMaterial(grain, waterLevel);
  const shadows = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      color: 0x17130e, alphaMap: contact, transparent: true, opacity: 0.72,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1,
    }), stones.length,
  );
  shadows.name = 'Pebble contact shadows';
  shadows.renderOrder = -2;
  scene.add(shadows);
  const up = new THREE.Vector3(0, 1, 0);
  const normal = new THREE.Vector3();
  const pose = new THREE.Object3D();
  const groups = Array.from({ length: 8 }, () => []);
  for (const stone of stones) {
    const start = stone.r < 0.035 ? 0 : stone.r < 0.0725 ? 2 : 5;
    groups[start + Math.floor(random() * (start === 0 ? 2 : 3))].push(stone);
  }
  let shadowIndex = 0;
  groups.forEach((group, index) => {
    const detail = index < 2 || (low && index < 5) ? 0 : quality === 'film' && index >= 5 ? 2 : 1;
    const mesh = new THREE.InstancedMesh(cobble(detail, index % 2 === 1, random), mat, group.length);
    mesh.name = 'Shoreline stones ' + index;
    mesh.receiveShadow = true;
    mesh.castShadow = index >= 5;
    group.forEach(({ x, z, r }, i) => {
      const y = height(x, z);
      const width = r * (0.55 + random() * 0.44);
      const h = width * (0.37 + random() * 0.58);
      const step = Math.max(0.06, r);
      normal.set(height(x-step,z) - height(x+step,z), 2*step, height(x,z-step) - height(x,z+step)).normalize();
      pose.quaternion.setFromUnitVectors(up, normal);
      pose.rotateY(random() * Math.PI * 2);
      pose.position.set(x, y + 0.002, z);
      pose.scale.set(3.4*r, 1, 3.4*width);
      pose.updateMatrix();
      shadows.setMatrixAt(shadowIndex++, pose.matrix);
      pose.position.y = y + h * (0.42 * random() - 0.17);
      pose.scale.set(r, h, width);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      const color = new THREE.Color(palette[Math.floor(random() * palette.length)]);
      mesh.setColorAt(i, color.multiplyScalar(1.6 + random() * 0.58));
    });
    scene.add(mesh);
  });
}
