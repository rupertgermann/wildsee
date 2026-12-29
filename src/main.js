import {create as birch} from './birch.js'
import {create as birds} from './birds.js'
import {create as driftwood} from './driftwood.js'
import {create as fish} from './fish.js'
import {create as flora} from './flora.js'
import {create as forest} from './forest.js'
import {create as grass} from './grass.js'
import {create as insects} from './insects.js'
import {create as pebbles} from './pebbles.js'
import {create as pines} from './pines.js'
import {create as reeds} from './reeds.js'
import {create as rocks} from './rocks.js'
import {create as terrain} from './terrain.js'
import {create as understory} from './understory.js'
import {create as water} from './water.js'
import {lens} from './lens.js'
import * as THREE from 'three'
import { controls } from './controls.js'
import { footsteps } from './footsteps.js'
import { rng, height, shore, atmosphere } from './world.js'
import { establish, film, duration, pose, shotTime } from './camera.js'

const params=new URLSearchParams(location.search)
const capture=params.has('capture')
const touch=matchMedia('(pointer: coarse)').matches
const low=params.get('quality')==='low'||(touch&&!capture&&!params.has('quality'))
const quality=low?'low':
  capture&&!window.lakeAsset&&params.get('quality')!=='high'?'film':'high'
const $=s=>document.querySelector(s)
const canvas=$('canvas'),progress=$('progress'),status=$('#status')
const hud=$('#hud'),hint=$('#hint'),guide=$('#guide')
const layers=[birch,birds,driftwood,fish,flora,forest,grass,insects,pebbles,pines,reeds,rocks,terrain,understory,water]
// Three.js loaders also pass through blob URLs and paths inside glTF files.
// Only rebase the local resources that start at the Vite public directory.
const resolve=url=>{
  if(window.lakeAsset)return window.lakeAsset(url)
  if(url.startsWith('/assets/')||url==='/credits.html')return new URL('.'+url,document.baseURI).href
  return url
}
THREE.DefaultLoadingManager.setURLModifier(resolve)
$('#credits').href=resolve('/credits.html')
if(touch)hint.textContent='Drag on the left to walk or swim · Right to look'
$('#full').hidden=!document.fullscreenEnabled
if(!window.lakeAsset&&!capture){
  $('#film').poster='./Wildsee.jpg'
  $('#loading').style.setProperty('--poster','url("'+$('#film').poster+'")')
}

async function start(){
  const renderer=new THREE.WebGLRenderer({canvas,antialias:false,powerPreference:'high-performance',preserveDrawingBuffer:capture})
  renderer.outputColorSpace=THREE.SRGBColorSpace
  renderer.toneMapping=THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure=.92
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=THREE.PCFShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  renderer.info.autoReset=false
  const scene=new THREE.Scene()
  const camera=new THREE.PerspectiveCamera(50,innerWidth/innerHeight,.038,2200)
  establish(camera)
  const sun=new THREE.Vector3(-.816,.485,-.315).normalize()
  const wakes=Array.from({length:6},()=>new THREE.Vector4(0,0,-10,0))
  const ctx={scene,camera,renderer,sun,quality,rng,height,shore,waterLevel:0,colliders:[],wakes}
  const resize=()=>{
    const pixels=quality==='low'? 1000000:2850000
    renderer.setPixelRatio(capture?1:Math.min(devicePixelRatio,Math.sqrt(pixels/(innerWidth*innerHeight))))
    renderer.setSize(innerWidth,innerHeight,false)
    camera.aspect=innerWidth/innerHeight
    camera.updateProjectionMatrix()
    if(ctx.videoFit)ctx.videoFit=getComputedStyle($('#film')).objectFit
  }
  resize()
  window.addEventListener('resize',resize)
  progress.value=.07
  const render=lens(ctx)
  await atmosphere(ctx)
  status.textContent='Growing the forest'
  progress.value=.31
  let done=0
  const updates=await Promise.all(layers.map(async create=>{
    const update=await create(ctx)
    progress.value=.31+.55*(++done/layers.length)
    return update
  }))
  status.textContent='Lighting the lake'
  await new Promise(resolve=>requestAnimationFrame(resolve))
  const walk=controls(ctx)
  const tick=(t,dt,shot=null,index=0,count=1,visible=true)=>{
    for(const update of updates)if(update)update(t,dt)
    if(shot!==null)film(ctx,shot)
    if(!visible)return
    if(count>1){
      // Low-discrepancy subpixel positions integrate fine grass and specular highlights.
      camera.projectionMatrix.elements[8]+=2*((index*.7548776662+.5/count)%1-.5)/canvas.width
      camera.projectionMatrix.elements[9]+=2*((index*.5698402910+.5/count)%1-.5)/canvas.height
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
    }
    renderer.info.reset()
    render(t,index,count)
  }
  const expose=(t,count=1,fps=24)=>{
    const shutter=(t>=12&&t<16)?.34:.51
    for(let i=0;i<count;i++){
      const clock=t+(.5+shutter*((i+.5)/count-.5))/fps
      film(ctx,clock)
      tick(shotTime(clock),1/(fps*count),clock,i,count)
    }
  }
  const sample=(t,view)=>{
    if(view)pose(camera,...view)
    else film(ctx,t)
    tick(view?t:shotTime(t),1/24,view?null:t)
    return {...renderer.info.render}
  }
  if(capture)sample(0)
  else tick(0,0)
  progress.value=1
  $('#loading').style.opacity=0
  setTimeout(()=>$('#loading')?.remove(),650)
  if(capture){
    $('#loading').remove()
    window.wildsee={ctx,sample,tick,film,establish,duration,pose,expose}
    return
  }
  let now=0,playing=false,elapsed=0,idle
  let step=0,stride=.67
  const steps=footsteps(resolve('/assets/sound/steps.wav'))
  const sound=$('#sound')
  const video=$('#film'),intro=$('#screening')
  let useVideo=params.has('watch')||(!window.lakeAsset&&!params.has('film'))
  const chooser=useVideo&&!params.has('walk')
  if(useVideo){
    video.muted=true
    video.preload='none'
    video.onerror=()=>{
      useVideo=false
      ctx.videoFit=null
      video.hidden=true
      $('#watch').textContent='Play film'
    }
  }
  const track=new Audio(resolve('/assets/sound/lakeside.wav'))
  track.loop=true
  track.volume=.73
  let muted=false
  function ambience(on){
    muted=!on
    steps.enable(on)
    if(on)track.play().catch(()=>{})
    else track.pause()
  }
  function showSound(){
    sound.setAttribute('aria-pressed',String(!track.paused))
    sound.setAttribute('aria-label',track.paused?'Enable sound':'Mute sound')
  }
  track.addEventListener('play',showSound)
  track.addEventListener('pause',showSound)
  sound.onclick=()=>ambience(track.paused)
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){track.pause();steps.enable(false);video.pause()}
    else {
      if(!muted&&navigator.userActivation?.hasBeenActive)ambience(true)
      if(playing&&useVideo)playVideo()
    }
  })
  function playVideo(){
    // Load the movie only after the visitor chooses to watch it.
    if(!video.hasAttribute('src'))video.src='./Wildsee.mp4'
    video.play().catch(error=>{
      if(error.name==='AbortError')return
      useVideo=false
      ctx.videoFit=null
      video.hidden=true
    })
  }
  const wake=()=>{
    if(document.pointerLockElement)return
    document.body.classList.remove('idle')
    clearTimeout(idle)
    idle=setTimeout(()=>{if(guide.hidden)document.body.classList.add('idle')},3600)
  }
  function toggle(on,key){
    intro.hidden=true
    hud.hidden=false
    playing=on
    ctx.videoFit=playing&&useVideo?getComputedStyle(video).objectFit:null
    ctx.optics.automatic.value=!on
    stride=.67
    if(playing){
      walk.disable()
      for(const wake of wakes)wake.z=-10
      guide.hidden=hint.hidden=true
      elapsed=0
      track.volume=.73
      track.currentTime=0
      if(!muted)ambience(true)
      film(ctx,elapsed)
      if(useVideo){
        video.currentTime=0
        video.style.opacity=1
        video.hidden=false
        playVideo()
      }
    }else{
      video.pause()
      video.hidden=true
      ctx.optics.focus.value=6.5
      ctx.optics.aperture.value=.00225
      ctx.optics.exposure.value=1.04
      walk.enable(key)
    }
    $('#mode').textContent=on?'Walk here':'Play film'
    wake()
    if(playing)document.body.classList.add('idle')
  }
  function home(){
    walk.disable()
    for(const wake of wakes.slice(1))wake.z=-10
    establish(camera)
    toggle(false)
  }
  function help(){
    guide.hidden=!guide.hidden
    hint.hidden=true
    document.body.classList.remove('hide')
    wake()
  }
  function fullscreen(){
    if(document.fullscreenElement)document.exitFullscreen()
    else document.documentElement.requestFullscreen().catch(()=>{})
  }
  toggle(!useVideo&&params.has('film'))
  if(chooser){
    intro.hidden=false
    hud.hidden=true
    $('#watch').onclick=()=>toggle(true)
    $('#skip').onclick=()=>{toggle(false);hint.hidden=false}
  }
  hint.hidden=playing||chooser
  $('#mode').onclick=()=>toggle(!playing)
  $('#home').onclick=home
  $('#help').onclick=help
  $('#full').onclick=fullscreen
  window.addEventListener('mousemove',wake)
  canvas.addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch')wake()
    if(!muted&&track.paused)ambience(true)
    guide.hidden=hint.hidden=true
    if(playing||!intro.hidden)toggle(false)
  })
  document.addEventListener('pointerlockchange',()=>{
    if(document.pointerLockElement)document.body.classList.add('idle')
    else wake()
  })
  window.addEventListener('keydown',e=>{
    if(e.ctrlKey||e.metaKey||e.altKey||e.repeat)return
    if(e.code==='Space'){e.preventDefault();toggle(!playing)}
    if(e.code==='KeyM')ambience(track.paused)
    if(e.code==='KeyR')home()
    if(e.code==='KeyF')fullscreen()
    if(e.code==='KeyH')document.body.classList.toggle('hide')
    if(e.key==='?')help()
    if(e.code==='Escape'){guide.hidden=true;wake()}
    if(['KeyW','KeyS','KeyA','KeyD','ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.code)){
      if(!muted&&track.paused)ambience(true)
      if(playing||!intro.hidden)toggle(false,e.code)
      hint.hidden=true
    }
  })
  let last=performance.now()
  const contact=new THREE.Vector3(),up=new THREE.Vector3(0,1,0)
  function explore(dt){
    const p=camera.position
    const x=p.x,z=p.z
    const swim=walk.update(dt,now)
    const travel=Math.hypot(p.x-x,p.z-z)
    const bank=p.z-shore(p.x)
    const distance=THREE.MathUtils.smoothstep(bank,0,15)
    const volume=THREE.MathUtils.damp(track.volume,.83-.47*distance,3,dt)
    if(Math.abs(volume-track.volume)>.0001)track.volume=volume
    if(travel<.001||travel>4.5*dt)return
    const speed=travel/dt
    stride+=travel/THREE.MathUtils.lerp(.49+.195*Math.min(4.4,speed),1.12,swim)
    const entering=bank<.025 && z-shore(x)>=.025
    if(stride<1&&!entering)return
    stride=entering?0:stride-1
    const side=step%2?1:-1
    step++
    if(!track.paused)steps.play(bank,speed,side,swim)
    if(bank<.025){
      // Hands reach farther out than feet. Looking down shouldn't move the stroke.
      contact.set(side*(.13+.16*swim),0,-.17-.48*swim).applyAxisAngle(up,camera.rotation.y)
      wakes[1+(step%5)].set(p.x+contact.x,p.z+contact.z,now,.095+.105*swim)
    }
  }
  function frame(ts){
    const dt=THREE.MathUtils.clamp((ts-last)*.001,0,.085)
    last=ts
    now+=dt
    if(playing){
      elapsed=useVideo?video.currentTime:elapsed+dt
      film(ctx,elapsed)
      now=shotTime(elapsed)
      if(useVideo){
        // Blend the last half-second into the matching real-time camera.
        video.style.opacity=1-THREE.MathUtils.smoothstep(elapsed,duration-.5,duration)
      }
      if(elapsed>=duration||(useVideo&&video.ended)){
        toggle(false)
        hint.hidden=false
      }
    }else explore(dt)
    // Keep the live subjects in sync even when the 4K video covers the canvas.
    const visible=!playing||!useVideo||elapsed>duration-.65
    tick(now,dt,playing?elapsed:null,0,1,visible)
    requestAnimationFrame(frame)
  }
  requestAnimationFrame(frame)
  if(params.has('debug'))window.wildsee={ctx,sample,tick,pose,walk,film,track,get playing(){return playing}}
}
start().catch(e=>{
  console.error(e)
  status.textContent='Could not load the lake. '+e.message
  if(!window.lakeAsset||params.has('watch')){
    progress.hidden=true
    $('#direct').hidden=false
  }
  window.bootError=String(e)
})
