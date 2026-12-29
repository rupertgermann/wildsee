import * as THREE from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'

export function rng(seed) {
  return () => {
    seed |= 0
    seed = seed + 0x6D2B79F5 | 0
    let x = Math.imul(seed ^ seed >>> 15, 1 | seed)
    x = x + Math.imul(x ^ x >>> 7, 61 | x) ^ x
    return ((x ^ x >>> 14) >>> 0) / 4294967296
  }
}

const {sin, cos, abs, max, min} = Math
const {smoothstep} = THREE.MathUtils

// A small gravel cove between two wooded spurs. All placements use this profile.
export function shore(x) {
  const d = max(0, abs(x) - 13)
  return .69*sin(x*.32-.2) + .42*cos(.63*x+.56) + .12*sin(1.59*x) + .05*sin(3.1*x) - d*(.15+.0065*d)
}

export function height(x,z) {
  const b = z - shore(x)
  const rough = sin(.7*x+1.4*z)*sin(1.41*x-.51*z)*.064 + cos(x*2.15+.51*z)*sin(z*2.34)*.028 +
    sin(x*4.77+z*3.13)*cos(x*3.14-z*3.61)*.012
  if(b <= 0) return max(-12,.126*b-.019*b*b*smoothstep(-b,1,7)+rough*smoothstep(-b,0,1.8))
  const slope = .114*b + rough*smoothstep(b,0,1.3) + .17*sin(.58*x+.27*z)*sin(.49*z)*smoothstep(b,1.4,6)
  const hill = max(0,b-6.5)
  return slope + hill*(.13 + .065*sin(x*.21+z*.22) + .13*smoothstep(b,12,31)) +
    (.65*cos(.426*x+.155*z)+.61*sin(.331*z-.199*x))*smoothstep(b,6,18)
}

export async function atmosphere(ctx) {
  const {scene,renderer,quality,sun}=ctx
  const panorama = quality==='film' && renderer.capabilities.maxTextureSize>10732 ? 'pragser-full' : 'pragser'
  const [photo, light] = await Promise.all([
    new THREE.TextureLoader().loadAsync('/assets/panorama/'+panorama+'.jpg'),
    new HDRLoader().loadAsync('/assets/hdri/alpine.hdr')
  ])
  photo.colorSpace = THREE.SRGBColorSpace
  photo.wrapS = THREE.RepeatWrapping
  photo.anisotropy = 4
  light.mapping=THREE.EquirectangularReflectionMapping
  ctx.env=scene.environment=light
  scene.environmentRotation.y=2.93
  scene.environmentIntensity=.34
  scene.fog=new THREE.FogExp2(0x839bb0,.0036)
  const dome=new THREE.Mesh(new THREE.SphereGeometry(1600,64,32),new THREE.ShaderMaterial({
    side:THREE.BackSide,depthWrite:false,
    uniforms:{pano:{value:photo},uOffset:{value:.633},elevation:{value:.002},sunDir:{value:sun}},
    vertexShader:`
      varying vec3 vRay;
      void main(){
        vRay=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
        gl_Position.z=gl_Position.w*.9999999;
      }`,
    fragmentShader:`
      uniform sampler2D pano;
      uniform float uOffset,elevation;
      uniform vec3 sunDir;
      varying vec3 vRay;
      void main(){
        vec3 d=normalize(vRay);
        float a=atan(d.x,-d.z)/6.28318530718;
        float h=asin(clamp(d.y,-1.,1.))/3.14159265359;
        vec2 uv=vec2(uOffset-a, .5+h+elevation);
        vec3 c=texture2D(pano,uv).rgb;
        float glow=max(0.,dot(d,sunDir));
        c=c*.94+vec3(.008,.013,.022);
        c+=vec3(1.,.88,.64)*(.98*pow(glow,1500.)+4.*pow(glow,28000.));
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }))
  dome.name='Dolomites • Pragser Wildsee'
  dome.renderOrder=10
  dome.frustumCulled=false
  scene.add(dome)
  const key = new THREE.DirectionalLight(0xffe9c9,3.95)
  const fill = new THREE.HemisphereLight(0xc2dcff,0x99805f,.82)
  const film=quality==='film', low=quality==='low'
  const shadowSize=film? 6144:low?2048:4096
  key.castShadow=true
  key.shadow.mapSize.setScalar(shadowSize)
  const frustum=film? 16: 28
  Object.assign(key.shadow.camera,{left:-frustum,right:frustum,top:frustum,bottom:-frustum,near:1,far:115})
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.bias=-.000047
  key.shadow.normalBias=.012
  key.shadow.radius=1.6
  key.target.position.set(3,1,5)
  key.position.copy(key.target.position).addScaledVector(sun,60)
  key.layers.enable(1)
  fill.layers.enable(1)
  scene.add(key,key.target,fill)
  Object.assign(ctx,{dome,key,fill})
}
