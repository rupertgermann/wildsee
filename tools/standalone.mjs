import {readFile,writeFile,mkdir,readdir,copyFile,constants} from 'node:fs/promises'
import path from 'node:path'

const files={}
const types={
  jpg:'image/jpeg',webp:'image/webp',png:'image/png',hdr:'application/octet-stream',
  gltf:'model/gltf+json',glb:'model/gltf-binary',bin:'application/octet-stream',
  html:'text/html;charset=UTF-8',wav:'audio/wav'
}
for(const name of (await readdir('public/assets',{recursive:true})).sort()){
  if(!types[path.extname(name).slice(1)] || /-full\.|_4k\.jpg/.test(name))continue
  files['/assets/'+name]=(await readFile('public/assets/'+name)).toString('base64')
}
files['/credits.html']=(await readFile('public/credits.html')).toString('base64')
let html=await readFile('dist/index.html','utf8')
const main=html.match(/<script [^>]+src="([^"]+)"><\/script>/)
const css=html.match(/<link rel="stylesheet" [^>]*href="([^"]+)"[^>]*>/)
const js=await readFile(path.join('dist',main[1]),'utf8')
if(js.includes('import("./'))throw Error('Standalone build requires one JavaScript file')
const styles=await readFile(path.join('dist',css[1]),'utf8')
const boot=`
const data = ${JSON.stringify(files)}
const types = ${JSON.stringify(types)}
const cache=new Map()
window.lakeAsset=url=>{
  if(cache.has(url))return cache.get(url)
  if(!data[url])return url
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(data[url]):Uint8Array.from(atob(data[url]),c=>c.charCodeAt(0))
  const blob=URL.createObjectURL(new Blob([bytes],{type:types[url.split('.').pop()]}))
  cache.set(url,blob)
  delete data[url]
  return blob
}`
html=html.replace(main[0],'').replace(css[0],()=>'<style>'+styles+'</style>')
html=html.replace('</body>',()=>'<script type="module">\n'+boot+'\n</script>\n<script type="module">\n'+js.replaceAll('</script','<\\/script')+'\n</script>\n</body>')
await mkdir('Wildsee',{recursive:true})
await writeFile('Wildsee/Wildsee.html',html)
console.log('Packed',Object.keys(files).length,'local resources into Wildsee/Wildsee.html')

// A local high-bitrate master takes precedence over the web encode.
try {
  await copyFile('public/Wildsee.mp4','Wildsee/Wildsee.mp4',constants.COPYFILE_EXCL)
} catch (error) {
  if(error.code!=='EEXIST')throw error
}
await writeFile('Wildsee/Watch.html',`<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Wildsee</title>
<style>body{background:#101815;color:#fff;font:18px system-ui}a{color:inherit}</style>
<a href="Wildsee.html?watch">Watch Wildsee, then walk the shore</a>
<script>
const lake=new URL('Wildsee.html',location.href)
lake.search=location.search
lake.searchParams.set('watch','')
location.replace(lake)
</script></html>`)
