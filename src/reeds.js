import * as THREE from 'three'

// Centre along the bank, offset from the waterline, spread, tussocks, mature height.
const stands = [
  [-26, -0.3, 2.4, 17, 0.79],
  [-20, 0.05, 0.7, 5, 0.54],
  [-15, -0.42, 1.6, 12, 0.91],
  [-9.3, -0.12, 1.2, 8, 0.62],
  [-4.6, -0.26, 0.55, 5, 0.43],
  [-0.32, -0.69, 0.66, 12, 0.6],
  [0.72, 0.08, 0.26, 3, 0.38],
  [7.34, -0.46, 0.57, 13, 0.73],
  [8.2, -0.54, 0.59, 5, 0.47],
  [12.4, -0.18, 1.4, 13, 0.65],
  [19.9, -0.31, 2.1, 16, 0.86],
  [24.7, -0.1, 0.85, 7, 0.57],
]

export async function create({ scene, shore, height, rng, quality }) {
  const rand = rng(131753)
  const between = (lo, hi) => lo + (hi - lo) * rand()
  const positions = [], colors = [], flex = [], indices = []
  const green = new THREE.Color(0x515f27)
  const pale = new THREE.Color(0xa6a54a)
  const straw = new THREE.Color(0xba904e)

  function vertex(x, y, z, color, light, bend) {
    positions.push(x, y, z)
    colors.push(color.r * light, color.g * light, color.b * light)
    flex.push(bend)
  }

  function joinRows(n, closed = false) {
    const start = flex.length - 2 * n
    for (let i = 0; i < (closed ? n : n - 1); ++i) {
      const a = start + i, b = start + (i + 1) % n
      indices.push(a, a + n, b, b, a + n, b + n)
    }
  }

  // Integrate an arc of constant curvature. Outer leaves bend back toward the water.
  function blade(x, y, z, length, angle, spread, color, dry) {
    const dx = Math.cos(angle), dz = Math.sin(angle)
    const lean = 0.04 + 0.46 * spread
    const curve = between(0.23, 0.7) + spread ** 2 * (dry ? 1.95 : 1.46)
    const radius = length / curve
    const width = between(0.004, 0.009)
    const twist = between(-1.3, 1.3)
    const rows = quality === 'low' ? 4 : 7
    for (let j = 0; j <= rows; ++j) {
      const t = j / rows, a = lean + curve * t
      const out = radius * (Math.cos(lean) - Math.cos(a))
      const h = radius * (Math.sin(a) - Math.sin(lean))
      const w = width * (1 - 0.97 * t ** 1.7)
      const light = 0.27 + 0.86 * Math.sqrt(t)
      for (let side = -1; side <= 1; ++side) {
        const across = side * w * Math.cos(twist * t)
        const fold = w * (side * Math.sin(twist * t) + (side === 0 ? 0.36 : 0))
        const radial = out + fold * Math.cos(a)
        vertex(x + dx * radial - dz * across, y + h - fold * Math.sin(a),
          z + dz * radial + dx * across, color, side === 0 ? light * 1.14 : light, length * t * t)
      }
      if (j) joinRows(3)
    }
  }

  function culm(x, y, z, length, color) {
    const angle = rand() * Math.PI * 2, drift = between(0.03, 0.24) * length
    const dx = Math.cos(angle) * drift, dz = Math.sin(angle) * drift
    function ring(t, radius, pigment, light, ox = 0, oz = 0) {
      for (let k = 0; k < 4; ++k) {
        const a = k * Math.PI / 2
        vertex(x + dx * t * t + ox + radius * Math.cos(a), y + length * t,
          z + dz * t * t + oz + radius * Math.sin(a), pigment, light, length * t * t)
      }
    }
    for (let i = 0; i <= 5; ++i) {
      ring(i / 5, 0.0035 - i * 0.00036, color, 0.34 + i * 0.14)
      if (i) joinRows(4, true)
    }
    const seeds = straw.clone().multiplyScalar(between(0.46, 1.17))
    const count = rand() < 0.5 ? 2 : 3
    for (let i = 0; i < count; ++i) {
      const a = angle + i * 2.4
      const base = 0.94 - i * 0.067
      const size = between(0.06, 0.092)
      const tilt = i ? 0.018 : 0
      for (let j = 0; j <= 6; ++j) {
        const u = j / 6
        const radius = 0.0006 + between(0.006, 0.009) * Math.sin(Math.PI * u) ** 0.6
        ring(base + u * size, radius, seeds, between(0.7, 1.2),
          Math.cos(a) * tilt * u, Math.sin(a) * tilt * u)
        if (j) joinRows(4, true)
      }
    }
  }

  for (const [cx, offset, spread, count, size] of stands) {
    for (let i = 0; i < count; ++i) {
      const x = cx + between(-spread, spread)
      const z = shore(x) + offset + between(-0.33, 0.32)
      const root = height(x, z)
      if (root < -size * 0.4 || root > 0.18) continue
      const mature = size * between(0.68, 1.12)
      const tint = between(0, 0.45)
      const leaves = Math.floor(between(14, 29))
      for (let k = 0; k < leaves; ++k) {
        const angle = rand() * Math.PI * 2, layer = rand()
        const bx = x + Math.cos(angle) * layer * 0.086
        const bz = z + Math.sin(angle) * layer * 0.086
        const dry = rand() < layer * 0.26
        const color = dry ? straw : green.clone().lerp(pale, tint + rand() * 0.38)
        blade(bx, height(bx, bz) - 0.035, bz, mature * between(0.62, 1.06), angle, layer, color, dry)
      }
      if (rand() < 0.57) culm(x, root - 0.025, z, mature * between(1.02, 1.39), pale)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3))
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3))
  geometry.setAttribute('flex', new THREE.Float32BufferAttribute(flex, 1))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()

  const time = { value: 0 }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })
  material.onBeforeCompile = shader => {
    shader.uniforms.reedTime = time
    shader.vertexShader = 'uniform float reedTime; attribute float flex;\n' +
      shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        float phase = reedTime * 1.52 - position.x * 1.17 - position.z * 0.72;
        float breeze = 0.021 * sin(phase) + 0.008 * sin(2.4 * phase + position.z * 3.0);
        transformed.xz += flex * vec2(breeze, breeze * 0.44 + 0.005 * sin(phase * 1.8));
      `)
  }
  const reeds = new THREE.Mesh(geometry, material)
  reeds.name = 'Shoreline sedges'
  reeds.castShadow = reeds.receiveShadow = true
  scene.add(reeds)
  return t => { time.value = t }
}
