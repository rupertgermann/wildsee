import * as THREE from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'

// Composite sky, stones, and water in linear light before lens and exposure.
export function lens(ctx){
  const {renderer,camera,scene,quality}=ctx
  const size=renderer.getDrawingBufferSize(new THREE.Vector2())
  const target=ctx.target=new THREE.WebGLRenderTarget(size.x,size.y,{
    type:THREE.HalfFloatType,
    samples:quality==='low'?0:4,
    depthTexture:new THREE.DepthTexture(size.x,size.y,THREE.UnsignedIntType),
    generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter
  })
  target.texture.name='Linear scene'
  const uniforms={
    frame:{value:target.texture},
    depthMap:{value:target.depthTexture},
    resolution:{value:size},
    planes:{value:new THREE.Vector2(camera.near,camera.far)},
    time:{value:0},
    phase:{value:0},
    focus:{value:6.5},
    aperture:{value:.00225},
    exposure:{value:1.04},
    occlusion:{value:.74},
    sunlight:{value:new THREE.Vector3()},
    focal:{value:1},
    automatic:{value:false},
    meter:{value:null},
  }
  ctx.optics=uniforms
  const pass=new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,
    defines:{PAIRS:quality==='film'?10:quality==='high'?5:0,TAPS:quality==='film'?22:10},
    vertexShader:`
      varying vec2 uv0;
      void main(){
        uv0=uv;
        gl_Position=vec4(position.xy,0.,1.);
      }`,
    fragmentShader:`
      varying vec2 uv0;
      uniform sampler2D frame,depthMap,meter;
      uniform bool automatic;
      uniform vec2 resolution,planes;
      uniform float time,focus,aperture,exposure,occlusion,focal,phase;
      uniform vec3 sunlight;
      float linearDepth(vec2 p){
        float z=texture2D(depthMap,p).r;
        return planes.x*planes.y/(planes.y-z*(planes.y-planes.x));
      }
      float grain(vec2 p){
        return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715))));
      }
      // Horizon pairs cancel the slope of a flat surface. Prefer very local
      // occluders, such as a cleft in the rock, to avoid dark object outlines.
      float ambient(vec2 coord,float z,float seed){
        #if PAIRS > 0
        if(z>38.)return 1.;
        float radius=min(.33,.096*z);
        float px=focal/z;
        float angle=seed*3.14159;
        vec2 axis=vec2(cos(angle),sin(angle));
        float sum=0.;
        for(int i=0;i<PAIRS;i++){
          float q=(float(i)+.38+.48*fract(seed*7.2))/float(PAIRS);
          float r=max(1.75/px,radius*q*q);
          vec2 offset=axis*px*r/resolution;
          vec2 h=z-vec2(linearDepth(coord+offset),linearDepth(coord-offset));
          vec2 slope=h*inversesqrt(h*h+r*r);
          slope*=1.-smoothstep(.42*radius,3.*radius,abs(h));
          sum+=clamp(slope.x+slope.y-.13,0.,1.);
          axis=mat2(-.73737,-.67549,.67549,-.73737)*axis;
        }
        return max(.48,1.-occlusion*sum/float(PAIRS)*(1.-smoothstep(20.,38.,z)));
        #else
        return 1.;
        #endif
      }
      // Lens radius in metres. Only defocus points beyond a half pixel.
      vec3 lensColor(vec2 uv,float z,float seed,float diopters){
        vec3 base=textureLod(frame,uv,0.).rgb;
        float radius=min(resolution.y*.042,abs(diopters-1./max(z,.07))*focal*aperture);
        if(radius<.52)return base;
        float lod=max(0.,log2(radius*.49));
        float angle=seed*6.283185;
        vec2 dir=vec2(cos(angle),sin(angle));
        vec3 sum=vec3(0.);
        float weight=0.;
        for(int i=0;i<TAPS;i++){
          float r=sqrt((float(i)+.5)/float(TAPS));
          vec2 sampleUv=uv+dir*r*radius/resolution;
          float d=linearDepth(sampleUv);
          float w=smoothstep(.33,.91,d/z);
          sum+=w*textureLod(frame,sampleUv,lod).rgb;
          weight+=w;
          dir=mat2(-.73737,-.67549,.67549,-.73737)*dir;
        }
        return mix(base,sum/max(weight,.01),smoothstep(.52,1.4,radius)*smoothstep(0.,2.,weight));
      }
      void main(){
        vec2 uv=uv0;
        vec2 sensor=uv-.5;
        float vignette=dot(sensor,sensor);
        float seed=grain(gl_FragCoord.xy+phase);
        float z=linearDepth(uv);
        vec2 settings=automatic?texelFetch(meter,ivec2(0),0).rg:vec2(1./focus,1.);
        vec3 radiance=lensColor(uv,z,seed,settings.x)*ambient(uv,z,seed);
        // Bloom from the broadest highlights and weak scattering within the lens.
        vec3 nearGlow=textureLod(frame,uv,3.8).rgb;
        vec3 broadGlow=textureLod(frame,uv,6.1).rgb;
        vec3 scatter=max(vec3(0.),nearGlow-.48)*.095+broadGlow*.027;
        radiance+=scatter*vec3(1.,.945,.84);
        vec2 solar=(uv-sunlight.xy)*vec2(resolution.x/resolution.y,1.);
        float glow=exp(-length(solar)*3.3)*sunlight.z;
        radiance+=vec3(.09,.072,.054)*glow;
        radiance*=exposure*settings.y*(1.-.52*vignette);
        gl_FragColor=vec4(radiance,1.);
        #ifdef TONE_MAPPING
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 c=gl_FragColor.rgb;
        float lum=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(lum),c,.94);
        c=vec3(.009,.013,.018)+c*vec3(.994,.987,.975);
        float dither=grain(gl_FragCoord.xy+floor(time*24.)*vec2(4.21,6.51));
        gl_FragColor.rgb=c+.012*(dither-.5);

        #endif
      }`
  }))
  const screenShader = pass.material.vertexShader
  // Meter just one pixel on the GPU. A trimmed mean rejects individual blades
  // of grass passing the centre. Focus responds faster than exposure.
  const history=Array.from({length:2},()=>new THREE.WebGLRenderTarget(1,1,{
    type:THREE.HalfFloatType,depthBuffer:false
  }))
  const elapsed={value:0}
  const metering=new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms:{frame:uniforms.frame,depthMap:uniforms.depthMap,planes:uniforms.planes,
      previous:uniforms.meter,elapsed},
    depthTest:false,depthWrite:false,vertexShader:screenShader,
    fragmentShader:`
      uniform sampler2D frame,depthMap,previous;
      uniform vec2 planes;
      uniform float elapsed;
      void main(){
        float furthest=20.,closest=0.,sum=0.,light=0.;
        for(int i=0;i<9;i++){
          vec2 offset=vec2(i%3-1,i/3-1);
          float z=textureLod(depthMap,vec2(.5)+offset*.012,0.).r;
          // A swimmer can look straight down at the surface from 20 cm.
          float f=clamp((planes.y-z*(planes.y-planes.x))/(planes.x*planes.y),.04,5.25);
          sum+=f;
          furthest=min(furthest,f);
          closest=max(closest,f);
          vec3 c=textureLod(frame,vec2(.5)+offset*vec2(.245,.205),6.).rgb;
          light+=log2(clamp(dot(c,vec3(.2126,.7152,.0722)),.003,.36));
        }
        float focus=(sum-furthest-closest)/7.;
        float gain=1.+.56*(1.-smoothstep(.012,.061,exp2(light/9.)));
        vec2 target=vec2(focus,gain);
        vec2 last=elapsed==0.?vec2(.154,1.):texelFetch(previous,ivec2(0),0).rg;
        gl_FragColor=vec4(mix(last,target,1.-exp(-vec2(9.,1.7)*max(.001,elapsed))),0.,1.);
      }`
  }))
  let lastTime=null, indexMeter=0
  const raw={value:null}
  const grade=new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms:{image:raw,time:uniforms.time},depthTest:false,depthWrite:false,
    vertexShader:screenShader,
    fragmentShader:`
      varying vec2 uv0;
      uniform sampler2D image;
      uniform float time;
      float grain(vec2 p){return fract(52.982 * fract(dot(p,vec2(.06711056,.00583715))));}
      void main(){
        gl_FragColor=vec4(texture2D(image,uv0).rgb,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 c=gl_FragColor.rgb;
        float lum=dot(c,vec3(.2126,.7152,.0722));
        c=mix(vec3(lum),c,.94);
        c=vec3(.009,.013,.018)+c*vec3(.994,.987,.975);
        float dither=grain(gl_FragCoord.xy+floor(time*24.)*vec2(4.21,6.51));
        gl_FragColor.rgb=c+.012*(dither-.5);

      }`
  }))
  const weight={value:1}
  const sum=new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms:{image:raw,weight},transparent:true,blending:THREE.AdditiveBlending,
    depthTest:false,depthWrite:false,vertexShader:screenShader,
    fragmentShader:`
      varying vec2 uv0;
      uniform sampler2D image;
      uniform float weight;
      void main(){gl_FragColor=vec4(texture2D(image,uv0).rgb,weight);}
    `
  }))
  const layer=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,samples:quality==='film'?0:4})
  const exposure=new THREE.WebGLRenderTarget(1,1,{type:THREE.HalfFloatType,depthBuffer:false})
  const dir=new THREE.Vector3()
  return (t,index=0,count=1)=>{
    renderer.getDrawingBufferSize(size)
    if(target.width!==size.x||target.height!==size.y)target.setSize(size.x,size.y)
    uniforms.time.value=t
    uniforms.phase.value=index*5.31
    uniforms.focal.value=.5*size.y*camera.projectionMatrix.elements[5]
    // The thin, translucent wings need an in-focus pass. Their alpha cannot be
    // inferred from the background's depth texture.
    const macro=uniforms.focus.value<.7
    camera.layers.mask=macro?1:3
    renderer.setRenderTarget(target)
    renderer.render(scene,camera)
    if(uniforms.automatic.value){
      elapsed.value=lastTime===null?0:THREE.MathUtils.clamp(t-lastTime,.001,.1)
      lastTime=t
      renderer.setRenderTarget(history[indexMeter])
      metering.render(renderer)
      uniforms.meter.value=history[indexMeter].texture
      indexMeter=1-indexMeter
    }else lastTime=null
    dir.copy(ctx.sun).transformDirection(camera.matrixWorldInverse)
    const visibility=THREE.MathUtils.smoothstep(-dir.z,.1,.6)
    dir.applyMatrix4(camera.projectionMatrix)
    uniforms.sunlight.value.set(dir.x*.5+.5,dir.y*.5+.5,visibility)
    if(!macro&&count===1){
      renderer.setRenderTarget(null)
      pass.render(renderer)
      return
    }
    layer.setSize(size.x,size.y)
    renderer.setRenderTarget(layer)
    pass.render(renderer)
    if(macro){
      camera.layers.set(1)
      renderer.autoClear=false
      renderer.render(scene,camera)
      renderer.autoClear=true
      camera.layers.mask=3
    }
    raw.value=layer.texture
    if(count>1){
      exposure.setSize(size.x,size.y)
      renderer.setRenderTarget(exposure)
      renderer.autoClear=index===0
      weight.value=1/count
      sum.render(renderer)
      renderer.autoClear=true
      if(index+1<count)return
      raw.value=exposure.texture
    }
    renderer.setRenderTarget(null)
    grade.render(renderer)
  }
}
