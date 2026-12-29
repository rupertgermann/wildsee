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
   return {x:p.x,y:p.y,z:p.z,yaw:c.rotation.y,fov:c.fov,above:p.y-ctx.height(p.x,p.z),water:p.z-ctx.shore(p.x),ripples:ctx.wakes.slice(1).filter(w=>w.z>=0).length,locked:!!document.pointerLockElement,sound:!track.paused,playing,calls:ctx.renderer.info.render.calls}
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
 await page.keyboard.down('Shift')
 await hold('w',1830)
 await page.keyboard.up('Shift')
 await page.waitForTimeout(420)
 const edge=await state()
 console.log('Wading',edge)
 assert(edge.water>=-1.0001)
 assert(edge.water<-.1 && edge.ripples>0)
 const heard=await page.evaluate(()=>window.steps)
 console.log('Steps by surface',heard)
 assert([0,1,2].every(i=>heard.includes(i)))
 await screenshot('water')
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
