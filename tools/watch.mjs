import {launch} from './browser.mjs'
import {mkdir} from 'node:fs/promises'
import {strict as assert} from 'node:assert'
import {pathToFileURL} from 'node:url'

await mkdir('renders',{recursive:true})
const browser=await launch()
try {
  const page=await browser.newPage({viewport:{width:1536,height:960}})
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(-300))})
  const url=process.env.OFFLINE ? pathToFileURL('Wildsee/Watch.html') : new URL(process.env.HOST||'http://127.0.0.1:4187/')
  if(url.protocol!=='file:'&&!url.pathname.endsWith('/'))url.pathname+='/'
  url.search='?debug'
  const startup={timeout:120000}
  page.on('request',req=>{if(process.env.OFFLINE&&/^https?:/.test(req.url()))errors.push(req.url())})
  page.on('response',res=>{if(res.status()>=400)errors.push(res.status()+' '+res.url().slice(0,200))})
  page.on('requestfailed',req=>{
    const reason=req.failure().errorText
    // Chromium cancels media range requests on seek and reload.
    if(req.resourceType()==='media'&&reason==='net::ERR_ABORTED')return
    errors.push(reason+' '+req.url().slice(0,200))
  })
  const screenshot=name=>process.env.NO_SHOTS ? undefined : page.screenshot({path:'renders/screening-'+name+'.jpg',quality:94})
  if(process.env.OFFLINE)await page.context().setOffline(true)
  await page.goto(url.href,{waitUntil:'domcontentloaded',...startup})
  await page.waitForFunction(()=>window.bootError||(window.wildsee&&!document.querySelector('#loading')),null,startup)
  assert.equal(await page.evaluate(()=>window.bootError),undefined)
  await page.locator('#watch').waitFor({state:'visible'})
  assert(await page.locator('#hud').isHidden())
  await screenshot('intro')
  await page.locator('#watch').click()
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>.25,null,startup)
  const state=()=>page.evaluate(()=>{
    const video=document.querySelector('#film')
    const {ctx,track,playing}=window.wildsee
    const {x,y,z}=ctx.camera.position
    return {t:video.currentTime,width:video.videoWidth,height:video.videoHeight,paused:video.paused,
      source:video.currentSrc,ended:video.ended,hidden:video.hidden,
      sound:!track.paused, playing, x,y,z, fov:ctx.camera.fov, above:y-ctx.height(x,z),
      dropped:video.getVideoPlaybackQuality().droppedVideoFrames}
  })
  const start=await state()
  console.log('Playing',start)
  assert.deepEqual([start.width,start.height],[3840,2160])
  if(!process.env.OFFLINE)assert.equal(start.source,new URL('Wildsee.mp4',url).href)
  assert(start.playing&&!start.paused&&!start.hidden&&start.sound)
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>=8,null,startup)
  await screenshot('gravel')
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>=13,null,startup)
  await screenshot('hawker')
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>=23.67,null,startup)
  await screenshot('blend')
  await page.waitForFunction(()=>!window.wildsee.playing)
  const handoff=await state()
  await page.waitForTimeout(1000)
  const standing=await state()
  console.log('Handoff',handoff,'Standing',standing)
  assert(standing.ended&&standing.hidden&&standing.sound)
  assert(await page.locator('#hud').isVisible())
  assert(Math.abs(standing.above-1.58)<.02)
  assert(Math.abs(standing.x-3.98)<.03&&Math.abs(standing.z-.97)<.03)
  await screenshot('live')
  await page.keyboard.down('w')
  await page.waitForFunction(()=>{
    const {camera,waterLevel,height}=window.wildsee.ctx,p=camera.position
    return waterLevel-height(p.x,p.z)>1.6 && p.y<waterLevel+.26
  })
  await page.keyboard.up('w')
  const swimmer=await state()
  assert(swimmer.y>.14 && swimmer.z<standing.z-4)
  await screenshot('swim')
  await page.keyboard.press('Space')
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>.1&&window.wildsee.playing)
  await page.evaluate(()=>{document.querySelector('#film').currentTime=8.5})
  await page.waitForFunction(()=>document.querySelector('#film').currentTime>8.6)
  const low=await state()
  await page.keyboard.press('Space')
  await page.waitForTimeout(100)
  const middle=await state()
  assert(!middle.playing && middle.hidden && middle.y<low.y+.52)
  await page.waitForTimeout(850)
  assert(Math.abs((await state()).above-1.58)<.02)
  await page.reload({waitUntil:'domcontentloaded',...startup})
  await page.locator('#skip').click(startup)
  assert(await page.locator('#hud').isVisible())
  assert(await page.locator('#screening').isHidden())
  assert(!(await state()).playing)
  assert.deepEqual(errors,[])
  console.log('4K screening and walk passed')
} finally {
  await browser.close()
}
