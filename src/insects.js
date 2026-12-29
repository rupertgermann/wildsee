import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const TAU = Math.PI * 2;
const up = new THREE.Vector3(0, 1, 0);

function texture(width, height, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  paint(canvas.getContext('2d'));
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  return map;
}

// One atlas for the thorax and ten abdominal plates, mirrored around the dorsal seam.
function cuticle(random) {
  return texture(512, 1024, c => {
    c.fillStyle = '#0c1e26';
    c.fillRect(0, 0, 512, 1024);
    for (const side of [-1, 1]) {
      c.save();
      c.translate(256, 0);
      c.scale(side, 1);
      const stripe = (color, path) => {
        c.fillStyle = color;
        c.fill(new Path2D(path));
      };
      stripe('#15656a', 'M7 25 Q55 8 103 47 L60 239 Q23 277 16 214 Z');
      stripe('#39b4a9', 'M18 45 Q29 23 66 40 C53 67 34 85 34 174 Q13 196 18 45');
      stripe('#348f88', 'M110 33 Q151 26 183 49 L108 219 Q73 260 65 235 Z');
      stripe('#8dc7a1', 'M130 53 L158 55 L98 199 Q79 226 80 206 Z');
      stripe('#4b9fa1', 'M197 52 Q221 57 227 91 L174 245 Q115 286 112 248 Z');
      stripe('#62bdc6', 'M49 264 L98 236 Q88 283 44 286 Z');
      for (let i = 0; i < 10; i++) {
        c.save();
        c.translate(0, 334 + 66*i);
        const width = [120,160,197,196,193,192,185,170,134,54][i];
        c.scale(width / 190, 1);
        const blue = c.createLinearGradient(0,0,180,7);
        blue.addColorStop(0,'#366d76');
        blue.addColorStop(.33,'#70c8d6');
        blue.addColorStop(.75,i<2?'#508e93':'#258aba');
        blue.addColorStop(1,'#2b5b69');
        stripe(i === 9 ? '#225664' : blue, 'M37 4 Q61 0 165 5 C199 19 181 50 174 52 Q163 58 54 54 Q51 46 23 43 L16 20 Z');
        stripe('#87dce571', 'M39 6 Q56 2 113 7 Q91 10 79 15 C70 20 85 43 32 38 L24 20 Z');
        stripe('#82d7cf96', 'M107 48 Q140 45 150 27 L169 27 L156 51 L110 52 Z');
        const notch=83+45*Math.sin(i*.89);
        stripe('#091c22', `M${notch} 0 l32 0 q-2 8 -13 10 l-10 4 2 -5 -11 2 Z`);
        stripe('#17282c', `M189 15 Q${139+34*Math.cos(i*.8)} 23 112 23 Q144 26 180 33 L183 46 L162 51 L160 43 L142 42 L137 37 Q103 36 92 44 L62 64 L194 64 Z`);
        stripe('#a0b59b', 'M142 49 Q160 48 174 44 L171 51 L146 52 Z');
        stripe('#d5ce9b9c', 'M43 56 Q94 61 167 57 L163 59 Q94 64 43 57 Z');
        c.fillStyle = '#04223589';
        for (let k=0; k<9; k++) {
          c.beginPath();
          c.ellipse(32+random()*124, 9+random()*35, random()*3.5, random()*1.9, random(), 0, TAU);
          c.fill();
        }
        stripe('#376870', 'M10 58 L184 58 L163 60 L14 60 Z');
        c.restore();
      }
      c.restore();
    }
    for (let i = 0; i < 27000; i++) {
      c.fillStyle = random() < 0.6 ? '#03121654' : '#c1e9c73a';
      c.fillRect(random()*512, random()*994, 0.5 + random()*2.5, 0.5 + random()*3.2);
    }
    c.fillStyle = 'white';
    c.fillRect(236, 1000, 40, 24);
  });
}

function eyeMaterial(random) {
  const map = texture(768, 384, c => {
    const gradient = c.createLinearGradient(0, 0, 0, 384);
    for (const [stop, hex] of [[0,'#133042'],[.32,'#22576a'],[.48,'#499b93'],[.66,'#83ba8c'],[1,'#193124']])
      gradient.addColorStop(stop, hex);
    c.fillStyle = gradient;
    c.fillRect(0, 0, 768, 384);
    // Stagger the facets and reduce the column count toward the poles.
    for (let row = 0; row < 86; row++) {
      const cols = Math.max(6, Math.round(148*Math.sin(Math.PI*(row+.5)/86)));
      for (let col = -1; col <= cols; col++) {
        const x = (col + (row % 2)*.5)*768/cols, y = row*4.5;
        c.beginPath();
        for (let k = 0; k < 6; k++) c.lineTo(x + 435/cols*Math.sin(k*TAU/6), y + 3*Math.cos(k*TAU/6));
        c.closePath();
        c.fillStyle = random() < .47 ? '#01293724' : '#c1ffe418';
        c.strokeStyle = '#1026316a';
        c.lineWidth = .58;
        c.fill();
        c.stroke();
      }
    }
  });
  return new THREE.MeshPhysicalMaterial({
    map, roughness: 0.36, clearcoat: 0.53, clearcoatRoughness: 0.23,
    bumpMap: map, bumpScale: 0.000043,
  });
}

// Profiles run from front to back. Each row gives z, half-width, half-height, centre y and atlas row.
function carapace(rows) {
  const positions = [], uv = [], indices = [];
  const n = 32;
  rows.forEach(([z, w, h, y, v], j) => {
    for (let i = 0; i <= n; i++) {
      const a = TAU * (i/n - .5);
      positions.push(w*Math.sin(a), y+h*Math.cos(a), z);
      uv.push(i/n, 1-v/1024);
      if (j && i) {
        const b = j*(n+1)+i;
        indices.push(b-n-2,b-n-1,b, b-n-2,b,b-1);
      }
    }
  });
  const geo = new THREE.BufferGeometry();
  geo.setIndex(indices);
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

// Build the anatomy in millimetres. The wing roots sit at the origin, head toward +Z.
function anatomy(random) {
  const chest = [], tail = [], eyes = [];
  function add(parts, geometry, hex, x, y, z) {
    geometry.translate(x, y, z);
    const color = new THREE.Color(hex ?? 0xffffff);
    const colors = new THREE.BufferAttribute(new Float32Array(geometry.attributes.position.count * 3), 3);
    for (let i = 0; i < colors.count; i++) {
      colors.setXYZ(i, color.r, color.g, color.b);
      if (hex !== null) geometry.attributes.uv.setXY(i, .5, 12/1024);
    }
    geometry.setAttribute('color', colors);
    parts.push(geometry);
  }
  function oval(parts, color, x, y, z, w, h, d, tilt = 0) {
    const n = w > 1 ? 18 : 8;
    add(parts, new THREE.SphereGeometry(1, n, n/2).scale(w, h, d).rotateX(tilt), color, x, y, z);
  }
  function limb(parts, color, a, b, r1, r2) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b);
    const delta = end.clone().sub(start);
    const tube = new THREE.CylinderGeometry(r2, r1, delta.length(), r1 < .12 ? 3 : 7, 1, r1 < .12);
    tube.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(up, delta.normalize()));
    add(parts, tube, color, ...start.lerp(end, 0.5).toArray());
  }
  const dark = 0x101c20;
  add(chest, carapace([
    [8.6,1.9,1.9,.2,0],[6.8,3.8,3.75,.4,32],[5,4.7,4.6,.6,61],
    [2,5.1,5.2,.6,118],[-1.3,5.3,5.3,.16,192],[-4.8,4.68,4.5,-.4,259],
    [-6.5,3.9,3.6,-.36,294],[-8.9,2.1,2,-.25,321],
  ]), null, 0, 0, 0);
  oval(chest, dark, 0, 0, 10.1, 5.3, 4.1, 4.2);
  oval(chest, 0x9ec593, 0, -.85, 13.4, 3.1, 2.3, 1.8);
  oval(chest, 0x1d3831, 0, .66, 14.6, 2.25, .48, .57);
  oval(chest, 0x849e6c, 0, -.84, 14.7, 2.04, .81, .74);
  for (const s of [-1, 1]) {
    eyes.push(new THREE.SphereGeometry(1, 32, 22).scale(3.35,3.91,3.77)
      .rotateZ(-s*.23).translate(s*3.13,1.8,10.62));
    oval(chest, 0x26301f, s*1.1,-2.62,13.65,1.25,1.09,1.1);
    oval(chest, 0x080f12, s*.6,3.55,13.1,.38,.42,.45);
    oval(chest, 0x39251a, s*1.76,-1.7,14.17,.82,.62,1.08,-.32);
    oval(chest, 0xa39d6f, s*2.35,-1.36,13.87,.49,.5,.75);
    limb(chest, dark, [s*.91,1.59,14.01], [s*1.5,3.4,15.2], .16,.088);
    limb(chest, dark, [s*1.5,3.4,15.2], [s*1.85,4.05,15.45], .088,.028);
    for (const z of [-3,3]) {
      oval(chest, 0x18272a, s*2.7, 3.88, z, 1.37,1.14,1.9);
      oval(chest, 0x699e89, s*2.9, 4.54, z, .72,.57,1.29);
    }
    for (let i = 0; i < 3; i++) {
      const knee = [s*(4.4+i), -6.5-i*.45, 7.8-i*4.25];
      const foot = [s*(3+i), -8.7, 3.9-i*6.65];
      limb(chest, dark, [s*2,-2.6,4-i*3], knee,.57,.34);
      oval(chest, 0x1a2321, ...knee,.39,.39,.39);
      limb(chest, dark, knee, foot,.29,.15);
      const toe = [foot[0]-.65*s, foot[1]-.76, foot[2]-2.35];
      limb(chest, dark, foot, toe,.18,.09);
      limb(chest, dark, toe, [toe[0]-.2*s,toe[1]+.28,toe[2]-.42],.105,.028);
      for (let k = 0; k < 10; k++) {
        const f = .08+.084*k;
        const p = knee.map((v, j) => v+(foot[j]-v)*f);
        const length = .5+random()*.7;
        limb(chest, dark, p, [p[0]+s*(k%2 ? .4 : -.4),p[1]-length,p[2]-.42], .057,.006);
      }
    }
    for (let i = 0; i < 220; i++) {
      const z = random()*8-4, angle = random()*2.83;
      const x = s*5.12*Math.sin(angle), y = .28+5.12*Math.cos(angle);
      const len = 1.07 + random()*.14;
      limb(chest, random()<.45 ? 0x4d402b : 0xbba676, [x*.91,y*.91,z], [x*len,y*len,z-random()*1.78],.029,.001);
    }
    for(let i=0;i<38;i++){
      const a=random()*2.05;
      const x=s*2.98*Math.sin(a),z=13.4+1.86*Math.cos(a),y=-2+random()*1.74;
      limb(chest, 0x554732, [x*.94,y,z-.19], [x*1.14,y-.26,z+.32],.022,.001);
    }
  }
  // Continuous, slightly arched shell. The waists at the posterior rims articulate the plates.
  const radii = [3.65,3.25,2.23,1.88,1.77,1.8,1.88,2.08,2.13,1.89,1.14];
  const rows = [];
  let z = 0;
  [5,6,8,8,8,8,7,6,4,3].forEach((length, i) => {
    for (const [f, swell] of [[0,.94],[.065,1.02],[.47,1.01],[.86,.99],[.94,1.01]]) {
      const r = THREE.MathUtils.lerp(radii[i], radii[i+1], f)*swell;
      const p = z - f*length;
      rows.push([p, r, r*.94, -.38 + 1.4*Math.sin(p*.052), 334+66*(i+f)]);
    }
    z -= length;
  });
  rows.push([z, .9, .8,-.25,994],[z-.5,.01,.01,-.25,994]);
  add(tail, carapace(rows), null, 0,0,0);
  for (const s of [-1,1]) {
    limb(tail, dark, [s*.6,0,z+.75],[s*.88,.06,z-1.6],.42,.25);
    limb(tail, dark, [s*.88,.06,z-1.6],[s*.48,-.17,z-2.37],.26,.04);
  }
  return [mergeGeometries(chest), mergeGeometries(tail), mergeGeometries(eyes)];
}

function membrane(hind, random) {
  const map = texture(1024, 320, c => {
    c.scale(2, 2);
    c.beginPath();
    c.moveTo(0, 51);
    c.bezierCurveTo(127, 35, 361, 5, 463, 23);
    c.bezierCurveTo(555, 40, 481, 89, 395, 100);
    if (hind) c.bezierCurveTo(205, 107, 46, 218, 0, 57);
    else c.bezierCurveTo(180, 118, 101, 82, 0, 57);
    c.closePath();
    const sheen = c.createLinearGradient(0, 48, 475, 120);
    sheen.addColorStop(0, 'rgba(147,92,26,.48)');
    sheen.addColorStop(.14, 'rgba(193,187,136,.20)');
    sheen.addColorStop(.42, 'rgba(159,216,230,.16)');
    sheen.addColorStop(.82, 'rgba(212,191,229,.13)');
    sheen.addColorStop(1, 'rgba(175,213,224,.22)');
    c.fillStyle = sheen;
    c.fill();
    c.strokeStyle = '#312d21e8';
    c.lineWidth = 2.3;
    c.stroke();
    c.clip();

    // Irregular cell walls following the fan of the radial and anal veins.
    const warp = (x, y) => y - .125*x + .00014*x*x +
      (hind ? 16 : 8) * Math.sin(x*.009) * Math.min(1, (y-47)/70);
    c.beginPath();
    const cols = 55;
    let last = [];
    for (let j = 0; j < 19; j++) {
      const row = [];
      for (let i = 0; i < cols; i++) {
        const x = (i-1)*10 + 5*(j%2) + random()*3.2;
        const y = warp(x, 39 + 8.6*j + random()*3);
        const a = [x, y], b = [x+random()*1.7-.85, y+3+random()*1.5];
        row.push([a,b]);
        c.moveTo(...a);
        c.lineTo(...b);
        if (j) {
          c.moveTo(...last[i][1]);
          c.lineTo(...a);
          const neighbor = last[i + (j%2 ? 1 : -1)];
          if (neighbor) c.lineTo(...neighbor[1]);
        }
      }
      last = row;
    }
    c.lineWidth = .58;
    c.strokeStyle = '#382e1f9c';
    c.stroke();

    c.lineCap = 'round';
    for (const [width, path] of [
      [2.4,'M0 53 Q270 21 302 24 Q402 12 478 29'],
      [1.65,'M0 54 C95 41 221 36 302 24 L311 34 C391 32 455 19 504 52'],
      [1.55,'M0 55 Q60 40 122 55 C248 62 400 9 503 59'],
      [1.15,'M0 56 Q98 48 129 63 C242 89 411 8 499 67'],
      [1.1,'M122 55 L99 76 Q132 116 425 97'],
      [1.35,'M0 57 Q66 71 99 76 L130 63 Q246 99 349 72 Q444 46 480 78'],
      [1.05,'M99 76 C145 78 261 107 373 84 L442 92'],
      [.95,'M302 24 L305 41 L318 50 Q377 66 431 49 L489 75'],
      [1.15, hind ? 'M0 56 Q83 73 66 145 M99 76 Q86 98 136 135 M122 90 L236 125' : 'M13 57 L66 87 M75 72 L101 93'],
    ]) {
      c.lineWidth = width;
      c.strokeStyle = '#302e21ce';
      c.stroke(new Path2D(path));
    }
    for (let x = 25; x < 298; x += 11+random()*8) {
      c.lineWidth = .95;
      c.beginPath();
      c.moveTo(x, 45-.116*x);
      c.lineTo(x+4, 53-.065*x);
      c.stroke();
    }
    c.fillStyle = '#462916';
    c.fill(new Path2D('M402 19 L437 19 L445 30 L410 31 Z'));
  });
  return new THREE.MeshPhysicalMaterial({
    map, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    forceSinglePass: true, roughness: 0.21, metalness: 0.16, iridescence: .36,
  });
}

function wingGeometry() {
  const geo = new THREE.PlaneGeometry(55, 17, 15, 20).translate(27.5, -2.7, 0).rotateX(Math.PI / 2);
  const position = geo.attributes.position;
  for (let i = 0; i < position.count; i++) {
    const u = position.getX(i)/55, z = position.getZ(i);
    position.setY(i, u*(.72 - .019*z*z + .095*Math.sin(z*1.95 + 2.7*u)) - 1.65*u*u*u);
  }
  geo.computeVertexNormals();
  return geo;
}

function gnats(ctx, random) {
  const geometry = new THREE.BufferGeometry();
  const centers = [], phases = [];
  for (const x of [-16, -7, -1.6, 5.8, 11, 18]) {
    const z = ctx.shore(x) + 0.35;
    const y = Math.max(0, ctx.height(x, z)) + 0.65 + random() * 0.6;
    for (let j = 0; j < (ctx.quality === 'low' ? 10 : 23); j++) {
      centers.push(x + (random() - 0.5) * 1.2, y + random() - 0.5, z + random() - 0.5);
      phases.push(random() * TAU, random() * TAU, random());
    }
  }
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(centers, 3));
  geometry.setAttribute('phase', new THREE.Float32BufferAttribute(phases, 3));
  const size = new THREE.Vector2();
  const uniforms = { time: { value: 0 }, pixels: { value: 1 }, sun: { value: ctx.sun } };
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms,
    vertexShader: `
      attribute vec3 phase;
      uniform float time, pixels;
      uniform vec3 sun;
      varying float glint;
      void main() {
        float t = time * (1.45 + phase.z);
        vec3 p = position + vec3(0.21*sin(t+phase.x), 0.17*cos(1.7*t+phase.y), 0.18*sin(1.3*t+phase.y));
        p += 0.042 * sin(vec3(4.3, 6.1, 3.7)*t + phase);
        vec4 mv = modelViewMatrix * vec4(p,1.);
        gl_Position = projectionMatrix * mv;
        float diameter = pixels * projectionMatrix[1][1] * (0.0014+phase.z*0.0013) / max(0.1,-mv.z);
        gl_PointSize = clamp(diameter,1.4,6.);
        float scatter = max(0.,dot(normalize(p-cameraPosition),sun));
        glint = min(1., diameter*diameter*0.65) * (0.18+0.68*scatter)
          * (0.64+0.36*sin(3.8*t+phase.x)) * smoothstep(0.14,0.55,-mv.z);
      }`,
    fragmentShader: `
      varying float glint;
      void main() {
        float r = length(gl_PointCoord - 0.5);
        gl_FragColor = vec4(2.5,1.97,1.19,glint * (1.-smoothstep(0.11,0.5,r)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const points = new THREE.Points(geometry, material);
  points.name = 'Midges above the reed beds';
  ctx.scene.add(points);
  return t => {
    uniforms.time.value = t;
    uniforms.pixels.value = ctx.renderer.getDrawingBufferSize(size).y;
  };
}

export async function create(ctx) {
  const random = ctx.rng(149841);
  const updateGnats = gnats(ctx, random);
  ctx.hawker = new THREE.Vector3();
  const patrols = [
    [[4,1.36,1.5],[2.5,1.4,1.7],[1.3,0.98,0.3],[0,0.54,-2.5],[3.4,0.45,-4],[6,0.7,-2.2],[6.5,1.05,0.4]],
    [[-6,0.6,-1],[-3,0.77,-2],[-2,1.12,0],[-5,0.79,1.1],[-9,0.57,-1.3],[-7,0.67,-3]],
    [[11,1.03,1],[9,0.51,-2],[12,0.38,-3],[15,0.73,-1],[14,1.05,0.6]],
  ].map((route, i) => new THREE.CatmullRomCurve3(route.map(([x, y, z]) => {
    if (i) z += ctx.shore(x);
    return new THREE.Vector3(x, Math.max(y, ctx.height(x, z) + 0.46), z);
  }), true));
  const [chest, tail, eyes] = anatomy(random);
  const shellMap=cuticle(random);
  const shell = new THREE.MeshPhysicalMaterial({
    map: shellMap, bumpMap: shellMap, bumpScale: .000019,
    vertexColors: true, metalness: 0.11, roughness: 0.42,
    iridescence: 0.46, iridescenceThicknessMinimum: 270, iridescenceThicknessMaximum: 370,
  });
  function batch(name, geo, mat, count = 1) {
    const mesh = new THREE.InstancedMesh(geo, mat, patrols.length * count);
    mesh.name = name;
    mesh.layers.set(1);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    ctx.scene.add(mesh);
    return mesh;
  }
  const bodies = batch('Hawkers', chest, shell);
  const lenses = batch('Compound eyes', eyes, eyeMaterial(random));
  const tails = batch('Hawker abdomens', tail, shell);
  const foil = wingGeometry();
  const wings = [false, true].map(hind =>
    batch(hind ? 'Hindwings' : 'Forewings', foil, membrane(hind, random), 2));
  const root = new THREE.Object3D(), part = new THREE.Object3D();
  const direction = new THREE.Vector3(), ahead = new THREE.Vector3();
  const matrix = new THREE.Matrix4();
  function pose(mesh, index) {
    part.updateMatrix();
    mesh.setMatrixAt(index, matrix.multiplyMatrices(root.matrix, part.matrix));
  }
  function update(t) {
    updateGnats(t);
    patrols.forEach((path, i) => {
      // Slow to a hover at each waypoint before accelerating toward the next.
      const clock = t / (2.18 + i * 0.24) + i * 1.31;
      const f = clock % 1;
      const u = ((Math.floor(clock) + f - 0.93 * Math.sin(TAU*f) / TAU) / path.points.length) % 1;
      path.getPoint(u, root.position);
      path.getTangent(u, direction);
      path.getTangent((u + 0.035) % 1, ahead);
      root.position.y += 0.026 * Math.sin(5.1*t + i) + 0.013 * Math.sin(8.9*t);
      root.position.x += 0.04 * Math.sin(3*t + i);
      if (i === 0) ctx.hawker.copy(root.position);
      const turn = direction.z * ahead.x - ahead.z * direction.x;
      root.rotation.set(-0.4 * direction.y, Math.atan2(direction.x, direction.z), -0.55 * turn, 'YXZ');
      root.scale.setScalar(0.001 - i * 0.00008);
      root.updateMatrix();
      bodies.setMatrixAt(i, root.matrix);
      lenses.setMatrixAt(i, root.matrix);
      part.position.set(0, 0, -6);
      part.rotation.set(-0.09 + 0.04*Math.sin(t*5+i), 0.23*turn, 0);
      pose(tails, i);
      for (let j = 0; j < 2; j++) {
        const phase = TAU * (31.7 + 1.8*i) * t + 0.74*Math.sin(t*4.3+i) + j*1.25;
        for (let side = 0; side < 2; side++) {
          const s = side ? -1 : 1;
          part.position.set(s*2.7, 3.7, j ? -3 : 3);
          part.rotation.set(0.32*Math.cos(phase), s*(j ? 0.26 : -0.13),
            (side ? Math.PI : 0) + s*(0.2 + 0.56*Math.sin(phase)), 'YZX');
          pose(wings[j], 2*i + side);
        }
      }
    });
    for (const mesh of [bodies, lenses, tails, ...wings]) mesh.instanceMatrix.needsUpdate = true;
  }
  update(0);
  return update;
}
