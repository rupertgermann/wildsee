import {launch,diagnostic} from './browser.mjs'
import {spawn} from 'node:child_process'
import {once} from 'node:events'
import {writeFile,mkdir} from 'node:fs/promises'
import path from 'node:path'

const width=Number(process.env.WIDTH||3840)
const height=Math.round(width*9/16)
const fps=Number(process.env.FPS||30)
const samples=Number(process.env.SAMPLES||16)
const start=Number(process.env.START||0)
const length=Number(process.env.DURATION||24)
const file=process.env.MOVIE||'renders/Wildsee.mp4'
const host=process.env.HOST||'http://127.0.0.1:5187'
await mkdir('renders',{recursive:true})
await mkdir(path.dirname(file),{recursive:true})
const browser=await launch()
let ff
try{
  const page=await browser.newPage({viewport:{width,height}})
  let fault=''
  page.on('console',m=>{if(['warning','error'].includes(m.type())){
    console.log(m.type(),m.text().slice(-1000))
    if(m.type()==='error')fault=m.text()
  }})
  page.on('pageerror',m=>{console.error(m);fault=m.toString()})
  console.log(await diagnostic(page))
  await page.goto(host+'/?capture&quality=film')
  await page.waitForFunction(()=>window.wildsee||window.bootError,null,{timeout:85000})
  const err=await page.evaluate(()=>window.bootError)
  if(err||fault)throw Error(err||fault)
  const frames=Math.round(length*fps)
  ff=spawn('ffmpeg',[
    '-hide_banner','-loglevel','error','-n','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),'-i','pipe:0',
    '-ss',String(start),'-t',String(length),'-i','public/assets/sound/lakeside.wav',
    '-map','0:v','-map','1:a','-c:v','libx264','-preset',process.env.PRESET||'fast','-crf',process.env.CRF||'15',
    '-vf','scale=in_range=full:out_range=tv:in_color_matrix=bt601:out_color_matrix=bt709,format=yuv420p',
    '-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709',
    '-c:a','aac','-b:a','256k','-af','afade=t=in:d=0.25,afade=t=out:st='+Math.max(0,length-.6)+':d=0.6',
    '-metadata','title=Wildsee','-metadata','comment=Three.js scene with the mirrored, reoriented and graded Pragser Wildsee panorama by Stiftung Südtiroler Sparkasse and 3D Pixel. https://commons.wikimedia.org/wiki/File:Pragser_Wildsee_(3D_S%C3%BCdtirol).jpg · Film and panorama licensed CC BY-SA 4.0 https://creativecommons.org/licenses/by-sa/4.0/',
    '-movflags','+faststart',file
  ],{stdio:['pipe','ignore','inherit']})
  const finished=once(ff,'close')
  ff.stdin.on('error',e=>{fault=e.message})
  const then=Date.now()
  console.log({file,width,height,fps,frames,samples,start})
  for(let i=0;i<frames;i++){
    const t=start+i/fps
    const n=(t>=12&&t<16)?Math.max(samples,Number(process.env.MACRO||40)):samples
    const data=await page.evaluate(({t,n,fps})=>{
      window.wildsee.expose(t,n,fps)
      return document.querySelector('canvas').toDataURL('image/jpeg',.985).split(',')[1]
    },{t,n,fps})
    if(fault||!data)throw Error(fault||'Missing frame')
    const bytes=Buffer.from(data,'base64')
    if(!ff.stdin.write(bytes))await once(ff.stdin,'drain')
    if(i===0||i===frames-1||[4,10,14,20].includes(t)){
      await writeFile(path.join('renders',path.parse(file).name+'-'+i+'.jpg'),bytes)
    }
    if(i===0||i%fps===fps-1||i===frames-1){
      const seconds=(Date.now()-then)/1000
      console.log(i+1+'/'+frames,'elapsed',seconds.toFixed(1),'s, ETA',Math.round(seconds*(frames-i-1)/(i+1)),'s')
    }
  }
  ff.stdin.end()
  const [code]=await finished
  if(code)throw Error('ffmpeg exited '+code)
  console.log('Saved',file)
}finally{
  if(ff?.stdin.writable)ff.stdin.end()
  await browser.close()
}
