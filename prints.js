function drawRSI(step=0) {
  const c=document.getElementById('rsi-art').getContext('2d');
  if (!c) return;
  const w=960,h=420,tau=Math.PI*2;
  const ground=c.createLinearGradient(0,0,w,h);
  ground.addColorStop(0,'#20293c');ground.addColorStop(1,'#393047');c.fillStyle=ground;c.fillRect(0,0,w,h);
  c.fillStyle='rgba(209,205,229,.37)';
  for(let x=17;x<w;x+=22)for(let y=15;y<h;y+=22)c.fillRect(x,y,1.4,1.4);
  // A single evolving orbit, drawn as a ribbon across four revolutions.
  function orbit(t, filament){
    const a=t*tau*3.7-.35, r=80+21*Math.sin(t*4.2);
    return [74+805*t+(r+filament)*.82*Math.cos(a),220-38*t+(r+filament)*Math.sin(a)+22*Math.sin(t*8)];
  }
  for(let strand=0;strand<=66;strand++){
    const f=strand/66, spread=(f-.5)*62;
    c.beginPath();
    for(let j=0;j<=1300;j++){
      const t=j/1300,[x,y]=orbit(t,spread);
      if(j===0)c.moveTo(x,y);else c.lineTo(x,y);
    }
    c.strokeStyle=strand%8===0?'#eee0f0':('rgba('+Math.round(145+65*f)+','+Math.round(139+53*f)+',230,.8)');
    c.lineWidth=strand%8===0?1.65:.8;c.stroke();
  }
  for(const [i,t] of [.07,.34,.61,.88].entries()){
    const [x,y]=orbit(t,0);
    if(i===step){
      c.fillStyle='#ff925750'; c.beginPath();c.arc(x,y,39,0,tau); c.fill();
      c.strokeStyle='#ffc397';c.lineWidth=3;c.stroke();
    }
    c.strokeStyle=i===step?'#fff':'#f7a278';c.lineWidth=1.4;c.beginPath();c.arc(x,y,10.5,0,tau);c.stroke();
    c.fillStyle='#ffb18d';c.beginPath();c.arc(x,y,4.5,0,tau);c.fill();
  }
}
