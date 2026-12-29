import {launch} from './browser.mjs'
import {pathToFileURL} from 'node:url'
import {strict as assert} from 'node:assert'
import {mkdir} from 'node:fs/promises'

await mkdir('renders',{recursive:true})
const browser=await launch()
try{
 const page=await browser.newPage({viewport:{width:1600,height:900}})
 await page.addInitScript(()=>{
   window.steps=[]
   const play=AudioBufferSourceNode.prototype.start
   AudioBufferSourceNode.prototype.start=function(...args){
     window.steps.push(Math.floor(Math.round(args[1]/.8)/5))
     return play.apply(this,args)
   }
 })
 const url=process.env.HOST ? new URL(process.env.HOST) : pathToFileURL('Wildsee/Wildsee.html')
 const offline=url.protocol==='file:'
 if(!offline&&!url.pathname.endsWith('/'))url.pathname+='/'
 url.search=offline?'?debug':'?walk&debug'
 const startup={timeout:120000}
 const failures=[]
 let filmRequested=false
 if(offline)await page.context().setOffline(true)
 page.on('console',m=>{if(['warning','error'].includes(m.type())){console.log(m.type(),m.text().slice(-600));if(m.type()==='error')failures.push(m.type())}})
 page.on('request',req=>{
   if(offline&&/^https?:/.test(req.url()))failures.push(req.url())
   if(req.url().endsWith('/Wildsee.mp4'))filmRequested=true
 })
 page.on('response',res=>{if(res.status()>=400)failures.push(res.status()+' '+res.url().slice(0,200))})
 page.on('requestfailed',req=>{
   const reason=req.failure().errorText
   if(req.resourceType()==='media'&&reason==='net::ERR_ABORTED')return
   failures.push(reason+' '+req.url().slice(0,200))
 })
 page.on('pageerror',err=>{console.log(err);failures.push(err.message)})
 const began=Date.now()
 await page.goto(url.href,{waitUntil:'domcontentloaded',...startup})
 await page.waitForFunction(()=>window.bootError||(window.wildsee&&!document.querySelector('#loading')),null,startup)
 assert.equal(await page.evaluate(()=>window.bootError),undefined)
 console.log('Ready in',(Date.now()-began)/1000,'s',offline?'offline':'served')
 assert(await page.locator('#hud').isVisible())
 assert(await page.locator('#screening').isHidden())
 assert(!await page.evaluate(()=>window.wildsee.playing))
 const screenshot=name=>page.screenshot({path:'renders/'+(process.env.PREFIX||'walk')+'-'+name+'.jpg',quality:94})
 const state=()=>page.evaluate(()=>{
   const {ctx,track,playing}=window.wildsee,c=ctx.camera,p=c.position
   const bed=ctx.height(p.x,p.z)
   return {x:p.x,y:p.y,z:p.z,yaw:c.rotation.y,fov:c.fov,above:p.y-bed,water:p.z-ctx.shore(p.x),depth:ctx.waterLevel-bed,locked:!!document.pointerLockElement,sound:!track.paused,playing,calls:ctx.renderer.info.render.calls}
 })
 const hold=async(key,ms)=>{await page.keyboard.down(key);await page.waitForTimeout(ms);await page.keyboard.up(key)}
 const first=await state()
 await screenshot('home')
 await page.mouse.move(800,450)
 await page.locator('#help').click()
 await page.locator('#guide').waitFor({state:'visible'})
 await page.locator('#help').click()
 if(await page.evaluate(()=>document.fullscreenEnabled)){
   await page.locator('#full').click()
   await page.waitForFunction(()=>!!document.fullscreenElement)
   await page.keyboard.press('f')
   await page.waitForFunction(()=>!document.fullscreenElement)
 }
 await page.mouse.click(790,440)
 await page.waitForTimeout(300)
 const clicked=await state()
 console.log('Click',clicked)
 assert(clicked.sound)
 await hold('w',1000)
 const moved=await state()
 console.log('Walk',moved)
 assert(moved.z<first.z-.5)
 assert((await page.evaluate(()=>window.steps)).includes(1))
 await hold('c',500)
 const crouched=await state()
 assert(crouched.above<1.14)
 await page.mouse.wheel(0,-320)
 await page.waitForTimeout(400)
 const zoom=await state()
 assert(zoom.fov<first.fov-2)
 await page.keyboard.press('m')
 assert(!(await state()).sound)
 if(clicked.locked){
   await page.mouse.move(900,450,{steps:4})
   assert(Math.abs((await state()).yaw-first.yaw)>.05)
   await page.evaluate(()=>document.exitPointerLock())
   await page.waitForFunction(()=>!document.pointerLockElement)
 }
 await page.keyboard.press('r')
 await page.waitForTimeout(250)
 await page.mouse.move(700,300)
 await page.mouse.down()
 await page.mouse.move(1080,330,{steps:8})
 await page.mouse.up()
 const dragged=await state()
 console.log('Drag',dragged)
 assert(Math.abs(dragged.yaw-first.yaw)>.45)
 await screenshot('shore')
 await hold('ArrowLeft',1120)
 await screenshot('woods')
 await page.keyboard.press('r')
 const mutedSteps=await page.evaluate(()=>window.steps.length)
 await hold('a',470)
 assert.equal(await page.evaluate(()=>window.steps.length),mutedSteps)
 await page.keyboard.press('r')
 await page.keyboard.press('m')
 assert((await state()).sound)
 // Wake slots rotate. Compare their timestamps and project onto camera right
 // to check alternating sides even when walking at an angle to the shore.
 const ripples=()=>page.evaluate(()=>{
   const {camera,wakes}=window.wildsee.ctx
   const p=camera.position,right=camera.matrixWorld.elements
   return wakes.slice(1).filter(w=>w.z>=0&&w.w>0).sort((a,b)=>a.z-b.z)
     .map(w=>({time:w.z,side:(w.x-p.x)*right[0]+(w.y-p.z)*right[2]}))
 })
 assert.equal((await ripples()).length,0)
 await page.keyboard.down('Shift')
 await page.keyboard.down('w')
 await page.waitForFunction(()=>{
   const {camera,shore}=window.wildsee.ctx,p=camera.position
   return p.z-shore(p.x)<-2
 })
 const wading=await state()
 console.log('Wading',wading)
 assert(wading.depth>0&&wading.depth<1.6&&wading.y>.2)
 assert((await ripples()).length>0)
 await page.waitForFunction(()=>{
   const {camera,height,waterLevel}=window.wildsee.ctx,p=camera.position
   return waterLevel-height(p.x,p.z)>1.6&&Math.abs(p.y-waterLevel-.2)<.06
 })
 // Count only strokes made after both feet have left the lake bed.
 const lastStep=(await ripples()).at(-1).time
 await page.waitForFunction(time=>window.wildsee.ctx.wakes.slice(1).filter(w=>w.z>time).length>=3,lastStep)
 await page.keyboard.up('w')
 await page.keyboard.up('Shift')
 const swimming=await state()
 console.log('Swimming',swimming)
 const fresh=(await ripples()).filter(w=>w.time>lastStep).slice(-3)
 assert(fresh.length===3&&fresh.every((w,i)=>Math.abs(w.side)>.2&&(!i||w.side*fresh[i-1].side<0)),JSON.stringify(fresh))
 const heard=await page.evaluate(()=>window.steps)
 console.log('Steps by surface',heard)
 assert([0,1,2].every(i=>heard.includes(i)))
 await screenshot('water')
 // Let the last stroke coast to a stop before checking for phantom steps.
 await page.waitForFunction(async()=>{
   const p=window.wildsee.ctx.camera.position
   const {x,z}=p
   await new Promise(requestAnimationFrame)
   return Math.hypot(p.x-x,p.z-z)<.001
 })
 const resting=await page.evaluate(()=>window.steps.length)
 await page.keyboard.down('c')
 const minimum=await page.evaluate(async()=>{
   const {camera,waterLevel}=window.wildsee.ctx
   const until=performance.now()+700
   let lowest=Infinity
   do{
     await new Promise(requestAnimationFrame)
     lowest=Math.min(lowest,camera.position.y-waterLevel)
   }while(performance.now()<until)
   return lowest
 })
 assert(minimum>0,'C submerged the swimming camera')
 await page.keyboard.up('c')
 assert.equal(await page.evaluate(()=>window.steps.length),resting)
 await page.keyboard.down('Shift')
 await page.keyboard.down('s')
 await page.waitForFunction(()=>{
   const {camera,shore,height}=window.wildsee.ctx,p=camera.position
   return p.z-shore(p.x)>.5&&Math.abs(p.y-height(p.x,p.z)-1.58)<.1
 })
 await page.keyboard.up('s')
 await page.keyboard.up('Shift')
 await page.setViewportSize({width:1280,height:720})
 await page.mouse.move(600,280)
 assert(!filmRequested,'The walk should load without downloading the film')
 await page.locator('#mode').click()
 await page.waitForFunction(()=>window.wildsee.playing)
 await page.waitForTimeout(450)
 const inFilm=await state()
 assert(inFilm.playing)
 await hold('w',260)
 const exit=await state()
 assert(!exit.playing && exit.z<inFilm.z-.17)
 await page.keyboard.press('Space')
 await page.waitForFunction(()=>window.wildsee.playing)
 if(process.env.FULL){
   await page.waitForFunction(()=>window.wildsee.ctx.optics.focus.value<.7,null,{timeout:35000})
   await screenshot('dragonfly')
   await page.waitForFunction(()=>!window.wildsee.playing,null,{timeout:35000})
   await page.waitForTimeout(700)
   const finish=await state()
   console.log('Ended',finish)
   assert(Math.abs(finish.above-1.58)<.05)
 }else await page.keyboard.press('Space')
 assert(!(await state()).playing)
 await page.keyboard.press('r')
 await page.waitForTimeout(600)
 const reset=await state()
 assert(Math.abs(first.x-reset.x)<.001&&Math.abs(first.z-reset.z)<.001)
 if(!process.env.QUICK){
   const timings=await page.evaluate(async()=>{
     const intervals=[]
     const next=()=>new Promise(requestAnimationFrame)
     let t=await next()
     for(let i=0;i<80;i++){let f=await next();intervals.push(f-t);t=f}
     return intervals.sort((a,b)=>a-b)
   })
   console.log('fps',Math.round(1000*timings.length/timings.reduce((a,b)=>a+b)),'median/p95 ms',timings[40],timings[76])
 }
 assert.equal(await page.evaluate(()=>window.wildsee.ctx.renderer.getContext().getError()),0)
 assert.deepEqual(failures,[])
 console.log('Walkthrough passed')
}finally{await browser.close()}
