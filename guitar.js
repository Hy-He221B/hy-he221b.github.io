'use strict';
function makeGuitar($,tr,motion){
  // Shapes are written from low E to high E. The neck displays the first string on top.
  const chords=[
    ['Em9', 'x7577x'],['A13','5x567x'],['Dmaj9','x5465x'],['B7♯9','x2123x'],['E9','x76777']
  ].map(([name,shape])=>({name,frets:shape.split('').reverse().map(f=>f==='x'?0:Number(f))}));
  const tuning=[64,59,55,50,45,40], names=['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
  const pads=[],strings=[],voices=new Set(),samples=new Map();
  let selected=0, wah=false, running=false, ctx, amp, step=0, beat, timer, raf;
  const tick=60/104/4;
  function localize(){
    $('groove').textContent=running?tr('■  Stop','■  停止'):tr('▶  Play four bars','▶  试听四小节');
    $('groove').setAttribute('aria-pressed',String(running));
    $('chuck').setAttribute('aria-label',tr('Muted strum, X','切音扫弦，X'));
    show(selected);
  }
  function show(index){
    selected=index;
    const {name,frets}=chords[index];
    $('playing-chord').textContent=name;
    pads.forEach((p,i)=>p.setAttribute('aria-pressed',String(index===i)));
    strings.forEach(({button,dot},i)=>{
      const fret=frets[i],note=names[(tuning[i]+fret)%12];
      button.classList.toggle('muted',!fret);
      button.firstChild.textContent=fret?names[tuning[i]%12]:'×';
      dot.hidden=!fret;
      dot.style.setProperty('--fret',((fret-.5)*12.5)+'%');
      dot.dataset.note=note;
      button.setAttribute('aria-label',tr('String '+(i+1)+', ','第 '+(i+1)+' 弦，')+
        (fret?tr('fret '+fret,'第 '+fret+' 品')+' '+note:tr('muted','闷音')));
    });
  }
  function power(){
    if(!ctx){
      const Audio=window.AudioContext||window.webkitAudioContext;
      if(!Audio){$('playing-chord').textContent=tr('Audio unavailable','无法播放音频');return false}
      ctx=new Audio({latencyHint:'interactive'});
      const filter=(type,hz,q)=>{
        const f=ctx.createBiquadFilter();f.type=type;f.frequency.value=hz;f.Q.value=q;return f;
      };
      amp=filter('highpass',95,.62);
      const pre=filter('peaking',2050,.8);pre.gain.value=3.5;
      const drive=ctx.createWaveShaper();
      drive.curve=Float32Array.from({length:2049},(_,n)=>Math.tanh((n/1024-1)*1.65));
      drive.oversample='2x';
      const comp=ctx.createDynamicsCompressor();
      comp.threshold.value=-17;comp.knee.value=9;comp.ratio.value=4;
      comp.attack.value=.005;comp.release.value=.105;
      const out=ctx.createGain();out.gain.value=.74;
      amp.connect(pre).connect(drive).connect(filter('lowpass',5400,.78)).connect(comp).connect(out).connect(ctx.destination);
      // Short spring-like reflections keep the dry attack up front.
      const room=ctx.createConvolver(), impulse=ctx.createBuffer(2,Math.floor(ctx.sampleRate*.29),ctx.sampleRate);
      for(let channel=0;channel<2;channel++){
        const y=impulse.getChannelData(channel);
        for(let i=0;i<y.length;i++)if(i>ctx.sampleRate*.012)y[i]=(Math.random()*2-1)*Math.exp(-i/(ctx.sampleRate*.05));
      }
      room.buffer=impulse;
      const wet=ctx.createGain();wet.gain.value=.095;
      comp.connect(room).connect(wet).connect(out);
    }
    if(ctx.state!=='running')ctx.resume();
    return true;
  }
  // Model a plucked string at the pick and pickup positions. Higher partials
  // decay faster. A short filtered pick transient carries the muted stroke.
  function sample(i,fret){
    const key=i+'-'+fret;
    if(samples.has(key))return samples.get(key);
    const rate=ctx.sampleRate,hz=440*2**((tuning[i]+fret-69)/12);
    const buffer=ctx.createBuffer(1,Math.ceil(rate*(fret?1.25:.095)),rate);
    const y=buffer.getChannelData(0);
    if(fret){
      const pickup=.18*2**(fret/12),pick=.102+.003*i;
      for(let h=1;h*hz<6700;h++){
        const angle=Math.PI*2*hz*h*Math.sqrt(1+.000018*h*h)/rate;
        const loss=3.9+.25*h+.018*h*h;
        const rad=Math.exp(-loss/rate),a=2*Math.cos(angle)*rad,b=rad*rad;
        const gain=.54*Math.sin(Math.PI*pick*h)*Math.sin(Math.PI*pickup*h)/h;
        let prior=0,cur=gain*Math.sin(angle);
        for(let j=1;j<Math.min(y.length,rate*7/loss);j++){
          y[j]+=cur;const next=a*cur-b*prior;prior=cur;cur=next;
        }
      }
    }
    let prev=0,lp=0;
    for(let j=0;j<y.length;j++){
      const time=j/rate;
      lp+=.38*((Math.random()*2-1)-lp);
      const noise=(lp-prev)*(fret?.19:.32)*Math.exp(-time*(fret?225:68));
      prev=lp;
      if(!fret)y[j]+=.08*Math.sin(time*2*Math.PI*(hz*2.4+180))*Math.exp(-time*87);
      y[j]=(y[j]+noise)*Math.min(1,time*(fret?600:1800));
    }
    samples.set(key,buffer);return buffer;
  }
  function damp(when,only){
    for(const v of voices){
      if(only!==undefined&&v.i!==only)continue;
      if(v.end<=when)continue;
      v.gain.gain.setTargetAtTime(0,when,.006);
      v.end=when+.035;
      v.source.stop(v.end);
    }
  }
  function strike(index,kind,when,hold,velocity=1,only){
    const frets=chords[index].frets;
    const scratch=kind==='chuck';
    const order=only!==undefined?[only]:kind==='up'?[0,1,2,3,4,5]:[5,4,3,2,1,0];
    const notes=order.filter(i=>only!==undefined||scratch||frets[i]);
    const buffers=notes.map(i=>sample(i,scratch?0:frets[i]));
    when=Math.max(ctx.currentTime+.004,when);
    damp(when,only);
    const sweep=ctx.createBiquadFilter();
    sweep.type='lowpass';sweep.Q.value=wah?7:0;
    sweep.frequency.value=6400;
    if(wah){
      const freq=sweep.frequency;
      freq.setValueAtTime(540,when);freq.exponentialRampToValueAtTime(2550,when+.023);
      freq.exponentialRampToValueAtTime(520,when+.195);
    }
    sweep.connect(amp);
    notes.forEach((i,n)=>{
      const start=when+n*(scratch?.004:kind==='up'?.007:.009);
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      source.buffer=buffers[n];source.detune.value=(Math.random()-.5)*4;
      gain.gain.value=velocity*(only!==undefined?1.3:scratch?.74:.86)*(.95+Math.random()*.1);
      gain.gain.setTargetAtTime(0,when+hold,.012);
      const v={source,gain,i,end:when+hold+.07};
      source.connect(gain).connect(sweep);
      voices.add(v);source.onended=()=>{voices.delete(v);source.disconnect();gain.disconnect()};
      source.start(start);source.stop(v.end);
      lights.push({i,start,index,kind:only===undefined?kind:null});
    });
    if(!raf)raf=requestAnimationFrame(paint);
  }
  let lights=[];
  function paint(){
    raf=0;
    const now=ctx.currentTime;
    lights=lights.filter(hit=>{
      if(hit.start>now)return true;
      if(selected!==hit.index)show(hit.index);
      strings[hit.i].start=hit.start;
      if(hit.kind){
        const key=$(hit.kind);key.classList.add('hit');
        clearTimeout(key.blink);key.blink=setTimeout(()=>key.classList.remove('hit'),95);
      }
      return false;
    });
    let active=!!lights.length;
    strings.forEach(({button,path,start},i)=>{
      const age=now-start,ring=age<.35;
      button.classList.toggle('playing',ring);
      active=active||ring;
      const y=!motion.matches&&ring?17*Math.exp(-age*10)*Math.sin(age*(160-i*11)):0;
      path.setAttribute('d','M0 18 Q400 '+(18+y)+' 800 18');
    });
    if(active)raf=requestAnimationFrame(paint);
  }
  function stop(){
    running=false;clearInterval(timer);lights=[];
    if(ctx)damp(ctx.currentTime);
    localize();
  }
  function manual(index,kind,only){
    if(!power())return;
    if(running)stop();
    show(index);
    strike(index,kind,ctx.currentTime,only!==undefined?.86:kind==='chuck'?.06:kind==='up'?.12:.32,1,only);
  }
  // One original four-bar groove. Sixteenth notes are scheduled against the audio clock.
  const rhythm=['D.xu..xD.xu.x.u.','D..ux.xD..ux.xu.','D.xu..xD.xu.x.u.','D.xu.x.D..u.x.xD'];
  function schedule(){
    while(step<64&&beat<ctx.currentTime+.09){
      const bar=Math.floor(step/16),hit=rhythm[bar][step%16];
      if(hit!=='.'){
        const kind=hit==='D'?'down':hit==='u'?'up':'chuck';
        strike(bar,kind,beat,step===63?.52:hit==='D'?.17:.062,hit==='D'?1:hit==='u'?.83:.61);
      }
      beat+=tick;step++;
    }
    if(step===64&&ctx.currentTime>beat+.5)stop();
  }
  $('groove').onclick=()=>{
    if(running){stop();return}
    if(!power())return;
    running=true;step=0;beat=ctx.currentTime+.035;localize();
    schedule();timer=setInterval(schedule,25);
  };
  $('wah').onclick=()=>{wah=!wah;$('wah').setAttribute('aria-pressed',String(wah))};
  chords.forEach(({name},i)=>{
    const el=document.createElement('button');
    el.innerHTML='<kbd>'+(i+1)+'</kbd>'+name;
    el.onclick=()=>manual(i,'down');
    $('pads').append(el);pads.push(el);
  });
  ['down','up','chuck'].forEach(kind=>$(kind).onclick=()=>manual(selected,kind));
  tuning.forEach((midi,i)=>{
    const button=document.createElement('button');
    button.innerHTML='<span></span><svg aria-hidden="true" viewBox="0 0 800 36" preserveAspectRatio="none"><path fill="none" stroke="currentColor" vector-effect="non-scaling-stroke" stroke-width="'+(.75+i*.34)+'" d="M0 18 H800"/></svg><i aria-hidden="true"></i>';
    $('strings').append(button);
    strings.push({button,dot:button.querySelector('i'),path:button.querySelector('path'),start:-Infinity});
    button.onclick=e=>{if(!e.detail)manual(selected,'down',i)};
  });
  const neck=$('strings');
  let last=null;
  function brush(e){
    const r=neck.getBoundingClientRect();
    const i=Math.max(0,Math.min(5,Math.floor((e.clientY-r.top)*6/r.height)));
    if(last===null)last=i-1;
    while(last!==i){last+=Math.sign(i-last);manual(selected,'down',last)}
  }
  neck.onpointerdown=e=>{
    if(e.button!==0||!e.isPrimary)return;
    neck.setPointerCapture(e.pointerId);brush(e);
  };
  neck.onpointermove=e=>{if(neck.hasPointerCapture(e.pointerId))brush(e)};
  neck.onlostpointercapture=()=>last=null;
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&ctx)stop()});
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&running){stop();return}
    if(e.repeat||e.metaKey||e.altKey||e.ctrlKey||e.target.matches('input,select,textarea,[contenteditable]'))return;
    const r=neck.getBoundingClientRect();
    if(r.top>=innerHeight||r.bottom<=0)return;
    if(/^[1-5]$/.test(e.key))manual(Number(e.key)-1,'down');
    if(e.key.toLowerCase()==='x')manual(selected,'chuck');
  });
  return {localize};
}
