// Five variations each on gravel, forest floor and water, in 800 ms slots.
export function footsteps(url) {
  let context, output, samples, previous=-1
  function enable(on) {
    if (!window.AudioContext) return
    if (on && !context) {
      context=new AudioContext()
      output=context.createGain()
      output.connect(context.destination)
      fetch(url).then(r=>r.arrayBuffer()).then(raw=>context.decodeAudioData(raw))
        .then(buffer=>{ samples=buffer })
        .catch(()=>console.warn('Footstep sounds unavailable'))
    }
    if (!context) return
    if (on && context.state==='suspended') context.resume().catch(()=>{})
    output.gain.setTargetAtTime(on ? 1 : 0, context.currentTime, .02)
  }
  function play(bank,speed,side,swim) {
    if (!samples || context.state!=='running') return
    const surface=bank<.025 ? 2 : bank<2.8 ? 0 : 1
    const variant=(previous + 1 + Math.floor(Math.random()*4)) % 5
    previous=variant
    const source=context.createBufferSource()
    source.buffer=samples
    const level=context.createGain()
    const pan=context.createStereoPanner()
    const pace=Math.min(1,speed/4.4)
    source.playbackRate.value=.88 + pace*.16 + Math.random()*.1 - swim*.2
    level.gain.value=(surface===0 ? .4 : surface===1 ? .57 : .49) * (.53+pace*.62)
    pan.pan.value=side*(.16+swim*.26)
    source.connect(level).connect(pan).connect(output)
    source.start(0,(5*surface+variant)*.8,.795)
  }
  return {enable,play}
}
