import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// x, distance inland from the water's edge, long dimension, scan, yaw
const shoreline = [
  [-2.4, -1.6, 1.86, 5, 0.4], [-1.25, -1.55, 0.94, 1, -0.5],
  [-2.98, -2.54, 0.85, 3, 0.9], [-3.34, -0.84, 0.56, 6, 0.8],
  [0.14, 0.32, 1.56, 2, -0.67], [0.96, 0.53, 0.69, 4, 0.5],
  [0.05, 1.05, 0.52, 0, 0.1], [1.32, 0.03, 0.33, 2, 0.75],
  [1.42, 1.88, 0.61, 6, -0.3], [1.78, 1.79, 0.31, 1, 0.1],
  [4.87, -0.82, 0.86, 0, -0.7], [5.26, -0.45, 0.48, 3, 0.3],
  [6.28, 0.66, 1.57, 5, 2.12], [6.93, 1.24, 0.88, 4, -0.2],
  [5.62, 1.35, 0.58, 1, -0.9], [5.89, 1.62, 0.35, 0, 0.45],
  [7.94, -3.5, 1.81, 3, 0.72], [8.34, -2.63, 1.12, 6, 0.12],
  [5.66, 0.87, 0.67, 1, 0.39], [6.86, 0.32, 0.57, 0, 0.9],
  [6.51, 1.42, 0.27, 2, 1.9], [6.4, 1.44, 0.38, 4, 2.25],
]

// Each contact patch follows the ground so the edges disappear on slopes.
function contactGeometry(stones, height) {
  const vertices = [], colors = [], indices = []
  const segments = 16
  for (const { x, z, width, depth, yaw } of stones) {
    const cos = Math.cos(yaw), sin = Math.sin(yaw)
    for (const [radius, opacity] of [[0, 0.73], [0.32, 0.67], [0.46, 0.37], [0.7, 0]]) {
      const first = vertices.length / 3
      for (let i = 0; i < segments; i++) {
        const angle = 2 * Math.PI * i / segments
        const dx = radius * width * Math.cos(angle), dz = radius * depth * Math.sin(angle)
        const px = x + dx * cos + dz * sin, pz = z + dz * cos - dx * sin
        vertices.push(px, height(px, pz) + 0.009, pz)
        colors.push(0.022, 0.019, 0.014, opacity)
        if (radius) {
          const a = first + i, b = first + (i + 1) % segments
          indices.push(a - segments, b, a, a - segments, b - segments, b)
        }
      }
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3))
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4))
  geo.setIndex(indices)
  return geo
}

function weatherStone(material, waterLevel) {
  material.map.anisotropy = 4
  material.normalMap.anisotropy = 4
  material.onBeforeCompile = shader => {
    shader.uniforms.lakeY = { value: waterLevel }
    shader.vertexShader = 'varying float rockY;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       rockY = (modelMatrix * instanceMatrix * vec4(position, 1.0)).y;`
    )
    shader.fragmentShader = 'varying float rockY; uniform float lakeY;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        float grain = dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1));
        float wet = 1.0 - smoothstep(0.018, 0.115, rockY - lakeY + 0.12 * (grain - 0.16));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(grain), 0.32);
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.43, 0.49, 0.53), wet);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(max(0.62, roughnessFactor), 0.39+.38*(1.-smoothstep(-.02,.01,rockY)), wet);`)
  }
}

export async function create(ctx) {
  const { scene, height, shore, rng, waterLevel, colliders } = ctx
  const rand = rng(76493)
  const { scene: scans } = await new GLTFLoader().loadAsync(ctx.quality === 'film' ? '/assets/rocks/rocks-full.gltf' : '/assets/rocks/rocks.gltf')
  const groups = scans.children.map(({ geometry }) => {
    geometry.center()
    return { geometry, size: geometry.boundingBox.getSize(new THREE.Vector3()), stones: [] }
  })
  const material = scans.children[0].material
  weatherStone(material, waterLevel)
  const stones = []
  function place(x, inland, length, scan, yaw) {
    const z = shore(x) + inland
    const base = height(x, z)
    const { size, stones: batch } = groups[scan]
    const scale = length / Math.max(size.x, size.z)
    const width = size.x * scale, depth = size.z * scale, h = size.y * scale * (0.8 + rand() * 0.32)
    const stone = { x, z, width, depth, yaw }
    stones.push(stone)
    const transform = new THREE.Object3D()
    transform.rotation.set(rand() * 0.24 - 0.12, yaw, rand() * 0.32 - 0.16, 'YXZ')
    transform.position.set(x, base + h * (0.18 + rand() * 0.14), z)
    transform.scale.set(scale, h / size.y, scale)
    transform.updateMatrix()
    batch.push(transform.matrix)
    if (h > 0.36 && base + h * 0.75 > waterLevel) {
      colliders.push({ x, z, r: 0.43 * Math.sqrt(width * depth) })
    }
  }
  for (const row of shoreline) place(...row)
  for (const [cx, inland, length] of [
    [-26, -1, 1.9], [-21, 2, 1.1], [-17, -2.8, 2], [-14, -0.2, 1.6],
    [-10, 4, 1.7], [-8, -0.6, 1.2], [-6, 1.3, 0.95], [-3, 7, 1.55],
    [1, 11, 0.8], [9, 6, 1.1], [12, -0.4, 1.65], [16, -1.8, 1.86],
    [18, 3.4, 1.4], [23, 0.1, 1.6], [26, -2, 1.9],
  ]) {
    const count = 3 + Math.floor(rand() * 4)
    for (let i = 0; i < count; i++) {
      const angle = rand() * 2 * Math.PI
      const d = i ? length * (0.46 + rand() * 0.86) : 0
      const size = i ? 0.3 + length * rand() * 0.4 : length
      place(cx + Math.cos(angle) * d, inland + Math.sin(angle) * d, size,
        Math.floor(rand() * groups.length), rand() * 2 * Math.PI)
    }
  }
  for (const { geometry, stones: batch } of groups) {
    const mesh = new THREE.InstancedMesh(geometry, material, batch.length)
    mesh.name = 'Shore boulders'
    mesh.castShadow = mesh.receiveShadow = true
    batch.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix)
      mesh.setColorAt(i, new THREE.Color(1, 1, 1.03).multiplyScalar(0.85 + rand() * 0.47))
    })
    scene.add(mesh)
  }
  const contacts = new THREE.Mesh(contactGeometry(stones, height), new THREE.MeshBasicMaterial({
    vertexColors: true, transparent: true, depthWrite: false,
  }))
  contacts.name = 'Rock contact shadows'
  scene.add(contacts)
}
