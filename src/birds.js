import * as THREE from 'three';

// Local +Z points from tail to beak. Distances are in metres.
function swallow() {
  const vertices = [], colors = [], indices = [];
  function point(x, y, z, tint, joint = 0) {
    colors.push(...new THREE.Color(tint).toArray());
    return vertices.push({ x, y, z, joint }) - 1;
  }
  function quad(a, b, c, d) {
    indices.push(a, b, c, a, c, d);
  }

  // Body cross sections, including the pale belly and short bill.
  let previous;
  for (const [z, r, h] of [
    [-0.061, 0.008, 0], [-0.008, 0.021, 0], [0.026, 0.019, 0.002],
    [0.046, 0.014, 0.009], [0.058, 0.009, 0.008], [0.071, 0.001, 0.006],
  ]) {
    const ring = [
      point(-r, h, z, 0x383c43), point(0, h + r, z, 0x242934),
      point(r, h, z, 0x383c43), point(0, h - r, z, z < 0.04 ? 0xb5a795 : 0x56352c),
    ];
    if (previous) {
      for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        quad(previous[i], previous[j], ring[j], ring[i]);
      }
    }
    previous = ring;
  }

  for (const side of [-1, 1]) {
    const feather = (x, z, joint) => point(x * side, 0.005, z, 0x30353e, joint);
    // Wide inner wing, swept primaries and narrow forked tail streamers.
    const shoulder = feather(0.008, 0.026);
    const root = feather(0.008, -0.035);
    const wrist = feather(0.078, 0.047, 1);
    const elbow = feather(0.078, -0.009, 1);
    const leading = feather(0.123, 0.021, 2);
    const trailing = feather(0.123, -0.015, 2);
    const tip = feather(0.173, -0.038, 2);
    quad(root, shoulder, wrist, elbow);
    quad(elbow, wrist, leading, trailing);
    indices.push(trailing, leading, tip);
    quad(feather(0, -0.038), feather(0.011, -0.038),
      feather(0.037, -0.142), feather(0, -0.074));
  }
  return { vertices, colors, indices };
}

export async function create({ scene }) {
  const { vertices, colors, indices } = swallow();
  const geometry = new THREE.BufferGeometry();
  const positions = new THREE.BufferAttribute(new Float32Array(vertices.length * 6), 3);
  positions.setUsage(THREE.DynamicDrawUsage);
  geometry.setAttribute('position', positions);
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([...colors, ...colors], 3));
  geometry.setIndex([...indices, ...indices.map(i => i + vertices.length)]);
  geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 9, -36), 25);
  const flock = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({
    side: THREE.DoubleSide, vertexColors: true,
  }));
  flock.name = 'Barn swallows';
  scene.add(flock);

  const center = new THREE.Vector3(), forward = new THREE.Vector3();
  const across = new THREE.Vector3(), up = new THREE.Vector3(), p = new THREE.Vector3();

  function fly(t, bird) {
    const rate = 0.53 + bird * 0.041;
    const a = rate * t + 0.7 + bird * 1.15;
    const b = 2 * a + bird;
    const rx = 14 - 3 * bird, rz = 16 - 4 * bird;
    center.set(rx * Math.sin(a), 12 + 3 * bird + 4 * Math.cos(a) + 1.65 * Math.sin(b), -36 + rz * Math.cos(a));
    forward.set(rx * Math.cos(a), 3.3 * Math.cos(b) - 4 * Math.sin(a), -rz * Math.sin(a)).normalize();
    // Bank into the turn using the acceleration required along the flight path.
    up.set(-rx * Math.sin(a), -6.6 * Math.sin(b) - 4 * Math.cos(a), -rz * Math.cos(a));
    up.multiplyScalar(rate * rate);
    up.y += 9.81;
    across.crossVectors(up, forward).normalize();
    up.crossVectors(forward, across);

    // Short bursts of wingbeats on the climb, then a long glide.
    const burst = THREE.MathUtils.smoothstep(Math.cos(3 * b + 0.5) + 0.28 * Math.cos(b) - 0.3 * Math.sin(a), 0.4, 1);
    const beat = t * (36 + 2.7 * bird) + bird;
    const arm = 0.08 + burst * 0.64 * Math.sin(beat);
    const hand = 0.02 + burst * 0.86 * Math.sin(beat - 0.55);
    const ca = Math.cos(arm), sa = Math.sin(arm), ch = Math.cos(hand), sh = Math.sin(hand);
    let offset = bird * vertices.length;
    for (const v of vertices) {
      const inner = v.joint ? 0.07 : 0;
      const outer = v.joint === 2 ? Math.abs(v.x) - 0.078 : 0;
      const x = v.x + Math.sign(v.x) * (inner * (ca - 1) + outer * (ch - 1));
      const y = v.y + inner * sa + outer * sh;
      p.copy(center).addScaledVector(across, x).addScaledVector(up, y).addScaledVector(forward, v.z);
      positions.setXYZ(offset++, p.x, p.y, p.z);
    }
  }

  function update(t) {
    fly(t, 0);
    fly(t, 1);
    positions.needsUpdate = true;
  }
  update(0);
  return update;
}
