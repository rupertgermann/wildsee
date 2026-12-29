import {launch,diagnostic} from './browser.mjs'
import {writeFile,mkdir} from 'node:fs/promises'
import {dirname} from 'node:path'
const browser=await launch()
try {
 const width=+(process.env.WIDTH||1440)
 const page=await browser.newPage({viewport:{width,height:Math.round(width*9/16)}})
 console.log(await diagnostic(page))
 page.on('console',msg=>{if(!['debug','info'].includes(msg.type()))console.log(msg.type(),msg.text().slice(-3000))})
 page.on('pageerror',msg=>console.error(msg))
 const start=Date.now()
 await page.goto((process.env.HOST||'http://127.0.0.1:5187')+'/?capture&quality='+(process.env.Q||'high'))
 await page.waitForFunction(()=>window.wildsee||window.bootError,null,{timeout:65000})
 console.log('load',Date.now()-start)
 if(await page.evaluate(()=>window.bootError))throw Error(await page.evaluate(()=>window.bootError))
 const list=JSON.parse(process.env.VIEWS||'[0,12,24,[4,1.9,5,160,-6,57],[4,1.9,5,57,-6,57],[4,1.9,5,-70,-7,57]]')
 const out=process.env.OUT||'renders/view'
 await mkdir(dirname(out),{recursive:true})
 if(process.env.INIT)await page.evaluate(process.env.INIT)
 for(const [i,view] of list.entries()){
   const t=Date.now()
   const [stats,data]=await page.evaluate(v=>{
     const api=window.wildsee
     const stats=typeof v==='number'?api.sample(v):api.sample(4.5,v)
     return [stats,api.ctx.renderer.domElement.toDataURL('image/jpeg',.965).split(',')[1]]
   },view)
   console.log(i,view,stats.calls,stats.triangles,Date.now()-t)
   await writeFile(out+i+'.jpg',Buffer.from(data,'base64'))
 }
}finally{await browser.close()}
