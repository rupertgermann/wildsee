import * as THREE from 'three';

const TAU = 2 * Math.PI;

function minnowGeometry() {
  const pos = [], colors = [], indices = [];
  function vertex(x, y, z, tint) {
    pos.push(x, y, z);
    colors.push(...new THREE.Color(tint).toArray());
  }

  // Cross sections along a unit-length minnow from snout to tail stem.
  const profile = [
    [.4, .012, .012], [.365, .042, .034], [.30, .072, .056],
    [.23, .087, .062], [.17, .095, .063], [.115, .098, .062],
    [.06, .096, .059], [0, .09, .055], [-.06, .082, .049],
    [-.12, .071, .042], [-.18, .058, .034], [-.24, .047, .027],
    [-.31, .035, .019], [-.385, .027, .013]
  ];
  profile.forEach(([x, h, w], i) => {
    for (let j = 0; j < 12; j++) {
      const a = j * TAU / 12;
      const y = Math.cos(a);
      let color = 0x354539;
      if (y < -.25) color = 0xb7bba2;
      else if (y < .25) color = 0x28342f;
      else if (y < .75) color = i % 2 ? 0x879382 : 0x495341;
      vertex(x, y * h, Math.sin(a) * w, color);
      if (i) {
        const k = i * 12 + j, next = i * 12 + (j + 1) % 12;
        indices.push(k - 12, k, next, next, next - 12, k - 12);
      }
    }
  });
  const tail = (profile.length - 1) * 12;
  for (let j = 2; j < 12; j++) {
    indices.push(0, j - 1, j, tail, tail + j, tail + j - 1);
  }

  function fin(...points) {
    const n = pos.length / 3;
    points.forEach(([x, y, z = 0]) => vertex(x, y, z, 0x626548));
    for (let i = 2; i < points.length; i++) indices.push(n, n + i - 1, n + i);
  }
  fin([-.36, .024], [-.6, .115], [-.52, .006], [-.6, -.10], [-.36, -.024]);
  fin([.03, .083], [-.045, .158], [-.154, .06]);
  fin([-.16, -.05], [-.25, -.104], [-.27, -.033]);
  for (const side of [-1, 1]) {
    fin([.24, -.01, .054 * side], [.105, -.058, .125 * side], [.14, -.04, .048 * side]);
    const n = pos.length / 3;
    for (let j = 0; j < 8; j++) {
      vertex(.303 + .017 * Math.cos(j * TAU / 8), .016 + .017 * Math.sin(j * TAU / 8), .057 * side, 0x111811);
      if (j >= 2) indices.push(n, n + j - 1, n + j);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export async function create(ctx) {
  const { scene, height, shore, rng, waterLevel = 0 } = ctx;
  const rand = rng(15371);
  const fish = [];
  for (const [centerX, start, count, rise] of [[2, -.8, 9, 4], [-11, 2, 7, 11], [14, 4, 6, 18]]) {
    let centerZ = Math.min(-3, shore(centerX) - 2.8);
    // Keep the entire swimming lane below the waterline on uneven banks.
    for (let x = centerX - 2; x <= centerX + 2; x += .2) {
      while (centerZ > -10 && height(x, centerZ + 1.15) > waterLevel - .36) centerZ -= .2;
    }
    for (let i = 0; i < count; i++) {
      fish.push({
        centerX, centerZ, start: start - Math.floor(i / 3) * .47 - rand() * .11 - (i % 3 === 1 ? 0 : .19),
        lane: (i % 3 - 1) * .21, depth: .12 + rand() * .16,
        size: .13 + rand() * .085, phase: rand() * TAU, rise: i === 1 ? rise : null
      });
    }
  }

  const geo = minnowGeometry();
  const clock = { value: 0 };
  geo.setAttribute('beat', new THREE.InstancedBufferAttribute(new Float32Array(fish.map(f => f.phase)), 1));
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = shader => {
    shader.uniforms.seconds = clock;
    shader.vertexShader = 'uniform float seconds; attribute float beat;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `
        vec3 transformed = position;
        float aft = .4 - position.x;
        float angle = seconds * (16. + beat * .8) + beat - aft * 5.;
        transformed.z += (.009 + .12 * aft * aft * aft) * sin(angle);
      `);
  };

  const shoal = new THREE.InstancedMesh(geo, mat, fish.length);
  shoal.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  shoal.frustumCulled = false;
  shoal.name = 'Lake minnows';
  const ring = new THREE.Vector3();
  scene.add(shoal);
  const pose = new THREE.Object3D();

  function swim(f, t, age) {
    const a = f.start + .22 * t + .045 * Math.sin(.88 * t + f.phase);
    const rx = 1.62 + f.lane, rz = .66 + f.lane;
    const x = f.centerX + rx * Math.sin(a), z = f.centerZ + rz * Math.cos(a);
    const lift = Math.exp(-age * age * 3);
    const depth = f.depth + .026 * Math.sin(t + f.phase);
    const surface = ctx.waterHeight?.(x, z, t) ?? waterLevel;
    pose.position.set(x, THREE.MathUtils.lerp(waterLevel - depth, surface - .009, lift), z);
    pose.rotation.set(0, Math.atan2(rz * Math.sin(a), rx * Math.cos(a)), (.12 - .55 * age) * lift, 'YXZ');
    pose.scale.setScalar(f.size);
    pose.updateMatrix();
  }

  function update(t) {
    clock.value = t;
    ctx.wakes[0].z = -10;
    fish.forEach((f, i) => {
      const age = f.rise === null ? 10 : THREE.MathUtils.euclideanModulo(t - f.rise + 11, 22) - 11;
      swim(f, t, age);
      shoal.setMatrixAt(i, pose.matrix);
      if (age >= 0 && age < 2.8) {
        swim(f, t - age, 0);
        ring.set(.4, 0, 0).applyMatrix4(pose.matrix);
        ctx.wakes[0].set(ring.x,ring.z,t-age,.069);
      }
    });
    shoal.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return update;
}
