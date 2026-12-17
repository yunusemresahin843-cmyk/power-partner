// Liverpool Concert marquee logo, rebuilt as vector from the agency's poster (geometry measured on the
// 420x170 crop: bulb centre-line 364.5 x 118.5, corner r 34, 58 bulbs, band 17; script = Merienda 900, +8deg slant, 2-unit outline for weight)
window.LOGO=(function(){
  const X0=40.5,Y0=25.7,W=364.5,H=118.5,RR=34,N=58;
  // bulb centres by equal arc length around the rounded rectangle, starting top-left after the corner
  function bulbs(){const segs=[];const L=W-2*RR,V=H-2*RR,q=Math.PI*RR/2;const P=2*L+2*V+4*q;const out=[];
    for(let i=0;i<N;i++){let s=(i+.98)*P/N;let x,y;
      if(s<L){x=X0+RR+s;y=Y0}else if((s-=L)<q){const a=-Math.PI/2+s/RR;x=X0+W-RR+RR*Math.cos(a);y=Y0+RR+RR*Math.sin(a)}
      else if((s-=q)<V){x=X0+W;y=Y0+RR+s}else if((s-=V)<q){const a=s/RR;x=X0+W-RR+RR*Math.cos(a);y=Y0+H-RR+RR*Math.sin(a)}
      else if((s-=q)<L){x=X0+W-RR-s;y=Y0+H}else if((s-=L)<q){const a=Math.PI/2+s/RR;x=X0+RR+RR*Math.cos(a);y=Y0+H-RR+RR*Math.sin(a)}
      else if((s-=q)<V){x=X0;y=Y0+H-RR-s}else{s-=V;const a=Math.PI+s/RR;x=X0+RR+RR*Math.cos(a);y=Y0+RR+RR*Math.sin(a)}
      out.push([x,y])}return out}
  const B=bulbs();
  const rr=(x,y,w,h,r)=>`M${x+r},${y}H${x+w-r}A${r},${r} 0 0 1 ${x+w},${y+r}V${y+h-r}A${r},${r} 0 0 1 ${x+w-r},${y+h}H${x+r}A${r},${r} 0 0 1 ${x},${y+h-r}V${y+r}A${r},${r} 0 0 1 ${x+r},${y}Z`;
  // svg(): opts.on = per-bulb brightness array (0..1) or number; opts.text = 0..1 text brightness
  function svg(o={}){const on=o.on===undefined?1:o.on, tx=o.text===undefined?1:o.text, id=o.id||'lg';
    const bo=i=>typeof on==='number'?on:on[i];
    const band=rr(X0,Y0,W,H,RR);
    let s=`<svg viewBox="18 4 410 162" xmlns="http://www.w3.org/2000/svg" style="overflow:visible;display:block;width:100%;height:100%">
    <defs>
      <radialGradient id="${id}bulb"><stop offset="0" stop-color="#fffdf2"/><stop offset=".45" stop-color="#ffe9b8"/><stop offset=".8" stop-color="#f6b97a"/><stop offset="1" stop-color="#d98a5c"/></radialGradient>
      <radialGradient id="${id}glow"><stop offset="0" stop-color="#ffd7a0" stop-opacity=".9"/><stop offset=".35" stop-color="#ff9a5a" stop-opacity=".35"/><stop offset="1" stop-color="#ff7040" stop-opacity="0"/></radialGradient>
      <linearGradient id="${id}fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6a0d12"/><stop offset="1" stop-color="#4c070b"/></linearGradient>
    </defs>
    <path d="${rr(X0-11,Y0-11,W+22,H+22,RR+11)}" fill="url(#${id}fill)"/>
    <path d="${band}" fill="none" stroke="#b9675a" stroke-width="17"/>
    <path d="${rr(X0-8.5,Y0-8.5,W+17,H+17,RR+8.5)}" fill="none" stroke="#e2a092" stroke-opacity=".55" stroke-width="1.3"/>
    <path d="${rr(X0+8.5,Y0+8.5,W-17,H-17,RR-8.5)}" fill="none" stroke="#e8aa9b" stroke-opacity=".7" stroke-width="1.3"/>`;
    B.forEach(([x,y],i)=>{const b=bo(i);
      s+=`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4.3" fill="#8a4a3e"/>`;
      if(b>0.001)s+=`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="11" fill="url(#${id}glow)" opacity="${(b*.85).toFixed(3)}"/><circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="4.3" fill="url(#${id}bulb)" opacity="${b.toFixed(3)}"/>`;});
    const tf=`skewX(-8)`;
    s+=`<g transform="translate(-2.6,-1.5)" style="font-family:'Merienda';font-weight:900" fill="#f4ebe6" stroke="#f4ebe6" stroke-width="2" stroke-linejoin="round" opacity="${(0.28+0.72*tx).toFixed(3)}">
      <text x="223" y="82.5" text-anchor="middle" font-size="47.5" transform="${tf}" transform-origin="223 82.5">Liverpool</text>
      <text x="225.5" y="132.5" text-anchor="middle" font-size="47.5" transform="${tf}" transform-origin="225 132.5">Concert</text></g>`;
    return s+'</svg>'}
  return {svg,bulbs:B,N};
})();
