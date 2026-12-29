import * as THREE from 'three'
import {height} from './world.js'

export const duration = 24
const radians = THREE.MathUtils.degToRad

export function pose(camera,x,y,z,yaw,pitch,fov,roll=0) {
  camera.position.set(x,y,z)
  camera.rotation.set(radians(pitch),radians(-yaw),radians(roll),'YXZ')
  camera.fov=fov
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
}

export function establish(camera){
  pose(camera,4.52,height(4.52,5.9)+1.58,5.9,-9,2,55)
}
export function shotTime(t) {
  if(t>=12 && t<16) return 15.26+(t-14)*.282
  return t
}

const {sin,cos} = Math
const aim = new THREE.Vector3()
const ease = t => t * (.45+.55*t*(3-2*t))

// All shots are in the same cove. The insect insert uses a shorter shutter
// and runs in slow motion. No camera movement is baked into the environment.
export function film(ctx,t) {
  const {camera,optics,hawker}=ctx
  let focus=8, aperture=.0025, exposure=1.03
  if(t<7){
    const u=ease(t/7)
    pose(camera,4.88-1.11*u,1.86-.48*u,6.12-2.37*u,-4.5-12*u,1.75+2.55*u,54.2,-.18+.21*u)
    focus=5.1+u*4.8
    aperture=.0035
  }else if(t<12){
    const u=ease((t-7)/5)
    pose(camera,3.54-1.32*u,.49-.105*u,.98-.79*u,-64+19*u,-10.7+11*u,39.5,.32-.48*u)
    focus=1.24+u*3.85
    aperture=.0058
  }else if(t<16){
    const u=(t-12)/4
    const a=hawker || aim.set(4,1.36,1.5)
    camera.position.set(4.05-.059*u,1.435+.021*u,1.874-.068*u)
    aim.set(4.02-.045*u,1.36,1.5).lerp(a,.44)
    aim.x+=.004
    camera.lookAt(aim)
    // Keep both wingtips in frame in a narrower browser window.
    camera.fov=ctx.videoFit?27:THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(radians(13.5))*Math.max(1,(16/9)/camera.aspect)))
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    focus=a.distanceTo(camera.position)
    aperture=.006
    exposure=1.14
  }else {
    const u=ease((t-16)/8)
    pose(camera,2.4+1.58*u,.51+.74*u,-.09+1.06*u,-49+18*u,5.2+6*u,56.5,.21-.27*u)
    focus=4.5+u*10
    aperture=.0028
    exposure=1.01
  }
  // Match the encoded frame's angular size through the dissolve, accounting
  // for either letterboxing or cropping in a non-16:9 window.
  if(ctx.videoFit){
    const ratio=camera.aspect/(16/9)
    const scale=ctx.videoFit==='contain'?Math.min(1,ratio):Math.max(1,ratio)
    camera.fov=THREE.MathUtils.radToDeg(2*Math.atan(Math.tan(radians(camera.fov*.5))/scale))
    camera.updateProjectionMatrix()
  }
  // Imperceptible roll and pan from hands supporting a stabilised camera.
  camera.rotateZ(.00062*sin(1.05*t)+.00031*cos(1.63*t))
  camera.rotateX(.00046*cos(1.94*t)+.0002*sin(3.21*t))
  camera.rotateY(.00073*sin(1.4*t))
  camera.updateMatrixWorld()
  optics.focus.value=focus
  optics.aperture.value=aperture
  optics.exposure.value=exposure
}
