/* Motion studies. All coordinates are local to a transparent 360 × 300 canvas. */
const {PI,sin,cos,sqrt,atan2,hypot,abs,min,max,exp,floor,round,pow}=Math, TAU=PI*2;
const ink='#181618', maroon='#962014', verm='#de421c', gold='#e89634', ivory='#f8e4c4',
 navy='#0a103a', blue='#1c3eaa', sky='#5c84c8', rose='#ec7094', blush='#fab8ca',
 plum='#bc2c5c', leaf='#26544a', white='#fffcf1', jade='#559489', water='#edf6f8';
const clip01=t=>max(0,min(1,t)), lerp=(a,b,u)=>a+(b-a)*u;
const ease=t=>(t=clip01(t), t*t*(3-2*t));
const smooth=(a,b,x)=>ease((x-a)/(b-a));
const cycle=(n,d=1)=>((n%d)+d)%d;
const noise=i=>cycle(sin(i*345.17+489.8)*9243.736);
export let ctx;
export const useContext=c=>{ctx=c};
const hold=()=>ctx.save(), back=()=>ctx.restore();
function at(x,y,theta=0,sx=1,sy=sx){
  hold(); ctx.translate(x,y);if(theta)ctx.rotate(theta);if(sx!==1||sy!==1)ctx.scale(sx,sy);
}
function fade(alpha){ctx.globalAlpha*=clip01(alpha)}
function colorStops(g,list){list.forEach((c,i)=>g.addColorStop(i/(list.length-1),c));return g}
function grad(x0,y0,x1,y1,...colors){return colorStops(ctx.createLinearGradient(x0,y0,x1,y1),colors)}
function linear(y1,y2,...colors){return grad(0,y1,0,y2,...colors)}
function paint(p,c,line,w=1){
  if(c){ctx.fillStyle=c;ctx.fill(p)}
  if(line){ctx.strokeStyle=line;ctx.lineWidth=w;ctx.stroke(p)}
}
function path(text,c,line,w){const p=new Path2D(text);paint(p,c,line,w);return p}
function outline(text,c,w){return path(text,null,c,w)}
function oval(x,y,rx,ry,c,theta=0,stroke,w){
  if(c && !stroke){ctx.beginPath();ctx.ellipse(x,y,rx,ry,theta,0,TAU);ctx.fillStyle=c;ctx.fill();return}
 const p=new Path2D();p.ellipse(x,y,rx,ry,theta,0,TAU);paint(p,c,stroke,w);return p;
}
function dot(x,y,r,c){return oval(x,y,r,r,c)}
function chain(points,c,w){
  const p=new Path2D();p.moveTo(...points[0]);
  for(let j=1;j<points.length;j++)p.lineTo(...points[j]);
  paint(p,null,c,w);
}
function fill(points,c,stroke,width){
  const p=new Path2D();p.moveTo(...points[0]);for(let i=1;i<points.length;i++)p.lineTo(...points[i]);
  p.closePath();paint(p,c,stroke,width);return p;
}
function interp(a,b,t){return a.map((n,i)=>lerp(n,b[i],t))}
function cubic(a,b,c,d,u){
  const v=1-u;
  return a.map((x,i)=>v*v*v*x+3*v*v*u*b[i]+3*v*u*u*c[i]+u*u*u*d[i]);
}
// Catmull–Rom centerline with independent, smoothly varying brush width.
function spline(nodes,n=7){
  const out=[];
  for(let k=0;k<nodes.length-1;k++){
    const a=nodes[k-1]||nodes[k],b=nodes[k],c=nodes[k+1],d=nodes[k+2]||c;
    for(let i=0;i<n;i++){
      const u=i/n;
      out.push(b.map((v,j)=>v+u*.5*(c[j]-a[j]+u*(2*a[j]-5*v+4*c[j]-d[j]+u*(3*(v-c[j])+d[j]-a[j])))));
    }
  }
  return [...out,nodes.at(-1)];
}
function edge([x,y,r],a,b,side){
 const dx=b[0]-a[0],dy=b[1]-a[1],len=hypot(dx,dy)||1;
 return [x-side*dy*r/len,y+side*dx*r/len]
}
function ribbon(nodes,color,stroke,width){
 const a=[],b=[];
 for(let i=0;i<nodes.length;i++){
   const L=nodes[max(i-1,0)],R=nodes[min(nodes.length-1,i+1)];
   a.push(edge(nodes[i],L,R,1));b.push(edge(nodes[i],L,R,-1));
 }
 return fill([...a,...b.reverse()],color,stroke,width);
}
function brush(nodes,c,edge,w){return ribbon(spline(nodes),c,edge,w)}
function leafBlade(x,y,ang,len,w,col,vein){
 at(x,y,ang,len/24,w/5);
 path('M0 0 Q9 -9 24 0 Q12 8 0 0Z',col);
 if(vein)outline('M1 0 Q11 -1 21 0',vein,.7);back();
}
// Mixed washes are resolved to a small set of inks only at the very end.
const fog='#969296',silk='#f6eee2';
const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16));
const mix=(a,b,k)=>'#'+interp(rgb(a),rgb(b),k).map(x=>round(x).toString(16).padStart(2,'0')).join('');
const tint=(c,a)=>c+round(255*clip01(a)).toString(16).padStart(2,'0');
function spot(x,y,r,...cs){return colorStops(ctx.createRadialGradient(x,y,0,x,y,r),cs)}
function wash(x,y,w,h,color,power=1,theta=0){
 at(x,y,theta,w,h);
 dot(0,0,1,spot(0,0,1,tint(color,power),tint(color,power*.59),tint(color,0)));
 back();
}
function cachePaint(width,height,fn){
 let sheet;
 return function(...args){
  if(!sheet){
   sheet=document.createElement('canvas');
   sheet.width=width;sheet.height=height;
   const orig=ctx;
   ctx=sheet.getContext('2d');
   ctx.lineCap=ctx.lineJoin='round';
   fn();ctx=orig;
  }
  ctx.drawImage(sheet,...args);
 }
}
function random(seed){
 return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
}
// Draw tufts of fur or fine fibers following a locally straight filament field.
function fibers(seed,x,y,w,h,angle,N,len,c,opacity){
 const rng=random(seed);
 hold();fade(opacity);
 const p=new Path2D();
 for(let i=0;i<N;i++){
  const a=x+w*rng(),b=y+h*rng(),ang=angle+.74*(rng()-.5),r=len*(.3+.7*rng());
  p.moveTo(a,b);p.lineTo(a+r*cos(ang),b+r*sin(ang));
 }
 paint(p,null,c,.55);back();
}
export {back,hold,PI,TAU,abs,at,atan2,blue,blush,brush,cachePaint,clip01,cos,cubic,cycle,dot,ease,exp,fade,fibers,fill,floor,fog,gold,grad,hypot,ink,interp,ivory,leaf,lerp,linear,maroon,max,min,mix,navy,noise,outline,oval,paint,path,plum,pow,random,rgb,ribbon,rose,round,silk,sin,sky,smooth,spline,spot,sqrt,tint,verm,wash,white};
