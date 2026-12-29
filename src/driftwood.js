import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const path = '/assets/driftwood/';

// Drape each atlas patch over the bank. The contact tiles were projected
// from the undersides of the eight scans, in the same order as the models.
function patches(height, columns, rows) {
  const positions = [], uvs = [], indices = [];
  function add(x, z, yaw, width, length, tile, curl = 0) {
    const nx = Math.max(2, Math.ceil(width / 0.1));
    const nz = Math.max(2, Math.ceil(length / 0.1));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    for (let j = 0; j <= nz; j++) {
      for (let i = 0; i <= nx; i++) {
        const u = i / nx, v = j / nz;
        const dx = (u - 0.5) * width, dz = (v - 0.5) * length;
        const px = x + c * dx + s * dz, pz = z + c * dz - s * dx;
        const h = height(px, pz) + 0.004 + curl * (0.25 + 4 * (v - 0.5) ** 2 + u * u);
        const a = positions.length / 3;
        positions.push(px, h, pz);
        uvs.push((tile % columns + u) / columns, (Math.floor(tile / columns) + v) / rows);
        if (i < nx && j < nz) indices.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
      }
    }
  }
  function geometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    return geo;
  }
  return { add, geometry };
}

function floatingLeaves(ctx, map) {
  const {scene, shore, rng} = ctx;
  const random = rng(918);
  const layer = patches(() => 0, 4, 4);
  // Sparse clusters just off the reed beds. Each patch has a curled tip.
  const leaves = [
    [1.32, 1.14, 14], [1.67, 1.65, 4], [2.67, 2.45, 1],
    [5.26, 0.63, 5], [5.04, 0.65, 12], [7.6, 1.25, 0],
    [-1.76, 2.3, 10], [-6.65, 1.2, 6], [-8.15, 2, 0],
    [12, 0.97, 2], [12.4, 0.86, 7], [16, 1.4, 11], [-17, 1.53, 5],
  ].map(([x, depth, tile]) => {
    const size = .106 + random() * .043;
    layer.add(0, 0, 0, size, size, tile, .0037);
    return {x, z: shore(x) - depth, phase: random() * 6.28};
  });
  const geometry = layer.geometry();
  const position = geometry.attributes.position;
  const local = position.array.slice();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    map, alphaTest: .38, roughness: .34, color: 0xcbbba1, side: THREE.DoubleSide,
  }));
  mesh.name = 'Leaves in the shallows';
  mesh.receiveShadow = true;
  mesh.frustumCulled = false;
  scene.add(mesh);
  return t => {
    const count = position.count / leaves.length;
    leaves.forEach(({x, z, phase}, i) => {
      const yaw = phase + .34 * Math.sin(t * .19 + phase);
      const c = Math.cos(yaw), s = Math.sin(yaw);
      const px = x + .19 * Math.sin(t * .105 + phase) + .008 * Math.cos(t * 3 - z);
      const pz = z + .064 * Math.sin(t * .32 - phase) + .011 * Math.cos(t * 2.9 - z);
      for (let j = i * count; j < (i + 1) * count; j++) {
        const k = j * 3;
        const u = px + c * local[k] + s * local[k + 2];
        const v = pz + c * local[k + 2] - s * local[k];
        position.setXYZ(j, u, ctx.waterHeight(u, v, t) + local[k + 1] - .003, v);
      }
    });
    position.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}

export async function create(ctx) {
  const {scene, height, shore, rng, colliders} = ctx;
  const gltf = new GLTFLoader().setPath(path);
  const texture = new THREE.TextureLoader().setPath(path);
  const [log, branches, bark, contact, leaves] = await Promise.all([
    gltf.loadAsync('log.glb'), gltf.loadAsync('branches.glb'), gltf.loadAsync('bark.glb'),
    texture.loadAsync('contact.png'), texture.loadAsync('leaves.webp'),
  ]);
  const random = rng(45913);
  const shadows = patches(height, 4, 2);
  const litter = patches(height, 4, 4);
  const scans = [log, branches, bark].flatMap(model => model.scene.children);
  const batches = scans.map(() => []);
  const transform = new THREE.Object3D();

  function place(scan, x, inland, yaw, scale) {
    const z = shore(x) + inland;
    const { geometry, userData } = scans[scan];
    const size = geometry.boundingBox.getSize(new THREE.Vector3()).multiplyScalar(scale);
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const dx = s * size.z * 0.38, dz = c * size.z * 0.38;
    const near = height(x - dx, z - dz), far = height(x + dx, z + dz);
    const pitch = Math.atan2(near - far, size.z * 0.76);
    const roll = Math.atan2(height(x + c * 0.1, z - s * 0.1) - height(x - c * 0.1, z + s * 0.1), 0.2);
    transform.position.set(x, (near + far) * 0.5, z);
    transform.rotation.set(pitch, yaw, roll, 'YXZ');
    transform.scale.setScalar(scale);
    transform.updateMatrix();
    batches[scan].push(transform.matrix.clone());
    shadows.add(x, z, yaw, size.x * 1.6, size.z * 1.16, userData.tile);
    if (scan === 0 && colliders) {
      for (let i = -2; i <= 2; i++) colliders.push({ x: x + dx * i / 2, z: z + dz * i / 2, r: 0.17 });
    }
  }

  place(0, -0.46, 2.02, 1.32, 0.74);
  place(3, 1.35, 0.97, 1.93, 0.63);
  place(2, 0.54, 2.81, 0.71, 0.46);
  place(1, 6.85, 2.05, 2.1, 0.77);
  // Wrack collects in pockets along the high-water mark.
  for (const x0 of [-22, -19, -15, -12, -9, -5, -2.2, 0.5, 1.3, 6.9, 8.6, 11, 14, 19, 22]) {
    const line = 0.35 + random() * 1.35;
    for (let i = 0; i < 13; i++) {
      const x = x0 + (random() - 0.5) * 2.8;
      if (x > 1.65 && x < 6.35) continue;
      const d = line + (random() - 0.5) * (0.35 + random());
      const yaw = 0.65 + random() * 1.8;
      if (i < 2) place(1 + Math.floor(random() * 3), x, d, yaw, 0.12 + random() * 0.38);
      else if (i < 5) place(4 + Math.floor(random() * 4), x, d, yaw, 0.14 + random() * 0.31);
      else {
        const length = 0.06 + random() * 0.09;
        litter.add(x, shore(x) + d, random() * 6.28, length, length, Math.floor(random() * 16), 0.008);
      }
    }
  }
  for (const [x, d, angle, tile] of [
    [0.26, 2.62, 1.8, 1], [0.16, 2.8, 3.2, 8], [0.52, 2.69, 0.7, 3],
    [1.08, 2.48, 0.9, 5], [1.19, 2.61, 2.5, 6], [1.5, 2.35, 3.7, 13],
    [2.27, .32, .35, 8], [2.13, .3, -.24, 4], [2.62, .53, 1.84, 6],
    [4.85, .18, 2.4, 5], [5.26, .36, 1.3, 10], [4.09, 1.43, 2.8, 11],
  ]) {
    litter.add(x, shore(x) + d, angle, 0.135, 0.135, tile, 0.008);
  }
  scans.forEach(({ geometry, material }, i) => {
    const batch = batches[i];
    material.map.anisotropy = 4;
    const mesh = new THREE.InstancedMesh(geometry, material, batch.length);
    mesh.name = i === 0 ? 'Fallen trunk' : i < 4 ? 'Driftwood' : 'Bark chips';
    mesh.receiveShadow = true;
    mesh.castShadow = i < 4;
    batch.forEach((matrix, j) => {
      mesh.setMatrixAt(j, matrix);
      mesh.setColorAt(j, new THREE.Color().setScalar(i ? 0.56 + random() * 0.45 : 1));
    });
    scene.add(mesh);
  });
  contact.flipY = leaves.flipY = false;
  leaves.anisotropy = 4;
  leaves.colorSpace = THREE.SRGBColorSpace;
  const leafBed = new THREE.Mesh(litter.geometry(), new THREE.MeshStandardMaterial({
    map: leaves, alphaTest: 0.41, roughness: 0.94, color: 0xb5b3ac,
  }));
  leafBed.name = 'Oak litter';
  leafBed.receiveShadow = true;
  const shade = new THREE.Mesh(shadows.geometry(), new THREE.MeshBasicMaterial({
    alphaMap: contact, color: 0x171411, opacity: 0.69, transparent: true, depthWrite: false,
  }));
  shade.name = 'Wood contact shadows';
  scene.add(leafBed, shade);
  return floatingLeaves(ctx, leaves);
}
