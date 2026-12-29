import * as THREE from 'three'

const V = THREE.Vector3
const tau = Math.PI * 2
const polar = (a, r, y) => new V(Math.cos(a) * r, y, Math.sin(a) * r)

// Each square starts with a bare petiole at the top center. Broad leaves on
// spur shoots alternate along the finer, hanging shoots of a silver birch.
function leafAtlas(random) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 1024
  const c = canvas.getContext('2d')
  function leaf(x, y, angle, size) {
    c.save()
    c.translate(x, y)
    c.rotate(angle)
    c.scale(size * (.37 + .45 * random()), size)
    const hue = 66 + 20 * random(), light = 25 + random() * 23
    for (const side of [-1, 1]) {
      c.scale(side, 1)
      c.beginPath()
      c.moveTo(0, 0)
      c.lineTo(.38, .12)
      c.lineTo(.48, .33)
      for (let k = 1; k <= 6; k++) {
        const d = k / 7
        c.lineTo(.48 * (1 - d) + .04, .33 + d * .67)
        c.lineTo(.48 * (1 - d) - .035, .33 + d * .67 - .018)
      }
      c.lineTo(0, 1)
      c.fillStyle = `hsl(${hue} 44% ${light + side * 3}%)`
      c.fill()
      c.scale(side, 1)
    }
    c.restore()
  }
  function twig(x, y, dx, dy, count, main) {
    let sign = random() < .5 ? 1 : -1
    for (let i = 0; i < count; i++) {
      const px = x, py = y
      x += dx / count + (random() - .5) * 13
      y += dy / count
      c.beginPath()
      c.moveTo(px, py)
      c.lineTo(x, y)
      c.lineWidth = main ? 3.5 - 2 * i / count : 1.8
      c.strokeStyle = '#635033'
      c.stroke()
      sign *= -1
      if (main && i >= 1 && i <= 6) {
        twig(x, y, sign * (80 + random() * 78), Math.min(442 - y, 80 + 115 * random()), 6, false)
      }
      if (!main || i > 5) leaf(x, y, sign * (.4 + random() * .95) - Math.atan2(dx, dy), 33 + random() * 37)
    }
  }
  for (let i = 0; i < 4; i++) {
    c.save()
    c.translate((i % 2) * 512, (i >> 1) * 512)
    c.beginPath()
    c.rect(3, 3, 506, 506)
    c.clip()
    twig(256, 4, (random() - .5) * 92, 428, 12, true)
    c.restore()
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return map
}

function batch() {
  const pos = [], norm = [], uv = [], color = [], indices = []
  return {
    add(p, n, u, v, tint) {
      pos.push(p.x, p.y, p.z)
      norm.push(n.x, n.y, n.z)
      uv.push(u, v)
      color.push(tint.r, tint.g, tint.b)
      return pos.length / 3 - 1
    },
    quad(i, stride) {
      indices.push(i, i + 1, i + stride, i + stride, i + 1, i + stride + 1)
    },
    mesh(mat) {
      const geo = new THREE.BufferGeometry()
      geo.setIndex(indices)
      for (const [name, data, size] of [['position', pos, 3], ['normal', norm, 3], ['uv', uv, 2], ['color', color, 3]]) {
        geo.setAttribute(name, new THREE.Float32BufferAttribute(data, size))
      }
      const mesh = new THREE.Mesh(geo, mat)
      mesh.castShadow = mesh.receiveShadow = true
      return mesh
    },
  }
}

export async function create(ctx) {
  const random = ctx.rng(1958201)
  const loader = new THREE.TextureLoader()
  const [map, normalMap] = await Promise.all(['diffuse', 'normal'].map(name => loader.loadAsync('/assets/birch/' + name + '.jpg')))
  map.colorSpace = THREE.SRGBColorSpace
  for (const texture of [map, normalMap]) {
    texture.wrapS = texture.wrapT = THREE.RepeatWrapping
    texture.anisotropy = 4
  }
  const wood = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(.68, .68), vertexColors: true, roughness: .88 })
  const foliage = new THREE.MeshLambertMaterial({
    map: leafAtlas(random), vertexColors: true, side: THREE.DoubleSide, alphaTest: .31,
  })
  const wind = { value: 0 }
  foliage.onBeforeCompile = shader => {
    shader.uniforms.birchTime = wind
    shader.vertexShader = 'uniform float birchTime;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
      #include <begin_vertex>
      float bend = 1.0 - fract(uv.y * 2.0);
      float gust = sin(position.x * .91 + position.z * .6 + birchTime * 1.7);
      float flutter = sin(birchTime * 4.1 + dot(position, vec3(3.2, 1.8, 2.6)));
      transformed.xz += bend * vec2(.037 * gust + .011 * flutter, .021 * flutter);
    `)
    // Thin leaves pass some of the morning light through to the reverse side.
    shader.fragmentShader = shader.fragmentShader.replace('#include <lights_lambert_fragment>', `
      #include <lights_lambert_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vec3(.24, .21, .11);
    `)
  }
  const bark = batch(), leaves = batch()
  function branch(points, radius, tip, sides, root = false) {
    let radial = new V(1, 0, .3)
    let v = random()
    const offset = random()
    for (let i = 0; i < points.length; i++) {
      const p = points[i], t = i / (points.length - 1)
      const axis = points[Math.min(i + 1, points.length - 1)].clone().sub(points[Math.max(0, i - 1)]).normalize()
      radial.addScaledVector(axis, -axis.dot(radial)).normalize()
      const cross = axis.clone().cross(radial)
      const r = tip + (radius - tip) * (1 - t) ** .86
      if (i) v += p.distanceTo(points[i - 1]) / Math.max(.39, 5.2 * r)
      const tint = new THREE.Color(0x594334).lerp(new THREE.Color(0xf5f2ea), THREE.MathUtils.smoothstep(r, .022, .095))
      if (root) tint.multiplyScalar(.26 + .74 * THREE.MathUtils.smoothstep(p.y - points[0].y, .2, 1))
      for (let j = 0; j <= sides; j++) {
        const a = tau * j / sides
        const n = radial.clone().multiplyScalar(Math.cos(a)).addScaledVector(cross, Math.sin(a))
        const flare = root ? Math.exp(-t * 27) * (.8 + .32 * Math.sin(5 * a)) : 0
        const q = p.clone().addScaledVector(n, r * (1 + flare + .04 * Math.sin(3 * a + t * 7)))
        const idx = bark.add(q, n, offset + j / sides, v + .026 * Math.sin(a * 2 + t * 10), tint)
        if (j < sides && i + 1 < points.length) bark.quad(idx, sides + 1)
      }
    }
  }
  function spray(p, angle, length, drop, value, extra = false) {
    const tile = Math.floor(random() * 4)
    const across = polar(angle + 1 + random() * 1.2, .5 * length, 0)
    const shade = new THREE.Color(1, .99, .87).multiplyScalar(value * (.62 + .61 * random()))
    // Keep the random sequence and branch silhouettes identical across presets.
    if (extra && ctx.quality === 'low') return
    const n = polar(angle, .75, .65).normalize()
    for (let j = 0; j <= 2; j++) {
      const t = j / 2
      const center = p.clone().add(polar(angle, length * (1 - .66 * drop) * t, length * t * (.37 - drop - .41 * t)))
      for (let k = 0; k < 2; k++) {
        const pos = center.clone().addScaledVector(across, k * 2 - 1)
        const idx = leaves.add(pos, n, .5 * (tile % 2 + .01 + k * .98), .5 * ((tile >> 1) + .99 - t * .98), shade)
        if (!k && j < 2) leaves.quad(idx, 2)
      }
    }
  }

  function tree(x, inland, h, lean, drift, hero = false) {
    const z = ctx.shore(x) + inland, y = ctx.height(x, z)
    const radius = h * .016
    ctx.colliders.push({ x, z, r: radius + .07 })
    const base = new V(x, y - .18, z)
    const trunk = []
    const phase = random() * tau
    for (let i = 0; i <= 32; i++) {
      const t = i / 32
      trunk.push(base.clone().add(new V(
        lean * t + .17 * Math.sin(13 * t + phase) * t + .026 * Math.sin(i * 1.3),
        h * t, drift * t + .27 * Math.sin(9 * t) * t + .04 * Math.sin(i * .9),
      )))
    }
    branch(trunk, radius, .008, 14, true)
    for (let i = 0; i < 6; i++) {
      const a = i * tau / 6 + random() * .4
      const root = [trunk[1]]
      for (let k = 1; k <= 4; k++) {
        const q = base.clone().add(polar(a + random() * .23, radius * 1.25 * k, 0))
        q.y = ctx.height(q.x, q.z) + radius * (.61 - k * .29)
        root.push(q)
      }
      branch(root, radius * .59, .014, 7)
    }
    for (let i = 7; i <= 32; i++) {
      const first = hero && i === 7
      const angle = first ? 3.7 : phase + i * 2.4 + random() * .5
      const t = i / 32
      const reach = first ? 4.3 : h * (.09 + .24 * (1 - t)) * (.68 + random() * .56)
      const rise = first ? 1.12 : h * (.09 + random() * .18) * (1.14 - t ** 3)
      const arm = [trunk[i]]
      const crook = (random() - .5) * (first ? .28 : .8)
      for (let j = 1; j <= 9; j++) {
        const f = j / 9
        const a = angle + f * crook + .08 * Math.sin(j * 1.7) / j
        const dy = rise * f + (.47 - t * .33) * Math.sin(f * Math.PI) + random() * .104
        arm.push(trunk[i].clone().add(polar(a, f * reach, dy)))
      }
      branch(arm, radius * (.42 - .31 * t), .004, 6)
      const light = .74 + t * .3 - .15 * Math.cos(angle)
      for (let j = 2; j <= 9; j++) {
        const a = angle + crook + (j % 2 ? 1 : -1) * (.46 + random())
        const len = (.27 + random() * .25) * Math.min(reach, 2.1)
        const shoot = [arm[j]]
        const lift = .09 + random() * .61
        for (let k = 1; k <= 4; k++) {
          const s = k / 4
          const p = arm[j].clone().add(polar(a + .12 * Math.sin(k * 2), s * len, lift * s - .32 * s ** 2))
          shoot.push(p)
          const b = a + (k % 2 ? 1 : -1) * random() * 1.65
          spray(p, b, .48 + random() * .39, .22 + random() * .77, light)
          if (k === 4 || k === 2) spray(p, a - (b - a), .55 + random() * .48, .6 + random() * .49, light, k === 2)
        }
        branch(shoot, .011, .002, 3)
      }
    }
  }
  tree(9.8, 1.5, 9.7, -1.72, -2.52, true)
  tree(10.47, 1.94, 7.3, 1.37, -.92)
  tree(-14, 1.85, 8.6, .99, -1.98)
  tree(20, 2.3, 10.1, -1.14, -.84)
  ctx.scene.add(bark.mesh(wood), leaves.mesh(foliage))
  return t => { wind.value = t }
}
