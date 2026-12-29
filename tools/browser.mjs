import {chromium} from 'playwright'
import { existsSync } from 'node:fs'

export async function launch(){
  const local='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  const executablePath = process.env.BROWSER || (existsSync(local) ? local : chromium.executablePath())
  const browser=await chromium.launch({executablePath,headless:true,args:[
    '--enable-gpu','--ignore-gpu-blocklist',...(process.platform==='darwin'?['--use-angle=metal']:[]),'--no-default-browser-check',
    '--disable-background-timer-throttling','--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows','--disable-gpu-watchdog','--enable-unsafe-swiftshader',
    '--mute-audio'
  ]})
  return browser
}
export async function diagnostic(page){
  return page.evaluate(()=>{
    let gl=document.createElement('canvas').getContext('webgl2')
    if(!gl)return false
    return [gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL),gl.getParameter(gl.MAX_TEXTURE_SIZE)]
  })
}
