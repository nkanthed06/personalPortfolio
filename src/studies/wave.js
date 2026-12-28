import {PI,TAU,abs,at,back,blue,brush,cachePaint,clip01,cos,ctx,cubic,cycle,dot,exp,fade,floor,fog,gold,hold,ink,interp,ivory,lerp,linear,max,min,navy,noise,oval,paint,path,pow,random,ribbon,silk,sin,sky,smooth,spline,tint,wash} from './shared.js';
import {flight,sunDisc,vapor} from './sky.js';
const mountain=cachePaint(780,420,()=>{
 ctx.scale(3,3);ctx.translate(127,15);
 const base='M-125 94 Q-72 72 -42 40 L-34 33 L-13 7 L-9 5 L-7 2 L-2 3 L1 1 L7 2 L13 8 L24 23 Q68 76 123 90 L109 120 L-121 120Z';
 const p=path(base,linear(0,98,navy,'#2c4980',sky,'#bac6cc','#c9caca'));
 ctx.clip(p);
 path('M-9 3 L16 0 L67 66 L-4 27 L-39 66Z',silk);
 const rng=random(244);
 for(let i=0;i<124;i++){
  const a=(rng()-.53)*1.94,h=rng(),b=a*115,top=a*11;
  const line=[[top,3+h*6,.01],[a*37+3*rng(),26+3*h,.45+1.6*rng()],[a*67,46+8*rng(),1+3*rng()],[b,88+16*h,.28]];
  const dark=i%6===0||a<.09;
  brush(line,linear(10,78,tint(dark?navy:sky,.4),tint(dark?blue:silk,.78),tint(dark?navy:fog,0)));
 }
 for(let i=0;i<88;i++){
  const x=(rng()-.5)*2,ry=23+rng()*26;
  waterBrush([[x*12,5+rng()*8,1.63],[x*21,13,1.92],[x*ry*.83,ry*.74,1.17],[x*ry*1.19,ry,.1]],tint(x<-.09?'#b1b6c5':silk,rng()*.65+.35));
 }
 path('M-32 30 L-12 6 L-6 3 L4 1 L11 6 L28 25 L3 14 L-5 25 L-2 14 L-19 26 L-14 16Z','#e6ded2');
 wash(-51,66,54,46,navy,.6);wash(44,27,52,39,silk,.66);
 // The foot of the mountain dissolves into mist instead of ending on an edge.
 ctx.globalCompositeOperation='destination-out';
 ctx.fillStyle=linear(66,97,tint(ink,0),ink);ctx.fillRect(-127,66,254,60);
});
function waterBrush(points,color){ribbon(spline(points,4),color)}
// Phase is in seconds since the shoulder passed the left edge. In the last
// part of the run the lip is unsupported. Its fall is quadratic in time.
function breaker(age,amplitude=1){
 const eye=60+20*age+5*age*age;
 const rise=smooth(-.62,1.97,age), folded=smooth(2.62,3.52,age);
 const h=152*amplitude*rise*(1-smooth(2.19,4.38,age));
 const y=233-h, pitch=smooth(.62,2.16,age);
 const endpoint=eye+20+pitch*(67-20*folded);
 const drop=min(h+2,4+9*pitch+174*max(0,age-1.76)**2);
 const spray=[endpoint,y+drop];
 const under=lerp(eye+39-7*pitch,endpoint-21,folded);
 const wall=lerp(eye+68-64*pitch,endpoint-5,folded);
 const endX=min(340,max(endpoint+15,wall+116));
 const feet=[max(9,eye-177),238+2*sin(age*4)];
 const top=[eye,y],neck=[under,y+min(h*.36,15+19*pitch)];
 const throat=[wall,y+h*.538];
 const slope=[feet,[lerp(feet[0],eye,.26),234],[lerp(feet[0],eye,.29+.13*pitch),y+.8],top];
 const brim=[top,[eye+pitch*36+8,y-.8],[endpoint-2,y+drop*.2],spray];
 const lowerEnd=[endpoint-22*pitch,spray[1]+min(6,h*.04)];
 const arch=[lowerEnd,[lerp(endpoint+9,endpoint-24,pitch),neck[1]+.195*drop-8],[lerp(under,endpoint,.36),neck[1]-3],neck];
 const barrel=[neck,[lerp(under,wall,.57),lerp(neck[1],throat[1],.18)],[wall-16*(1-pitch),throat[1]-h*.12],throat];
 const face=[throat,[wall+38*(1-pitch)+1,throat[1]+h*.31],[lerp(wall,endX,.46),233],[endX,233]];
 return {age,eye,y,h,endpoint,spray,wall,feet,top,brim,arch,barrel,face,slope,folded,pitch,drop,neck,throat};
}
function seaPoint(curve,q){return cubic(curve[0],curve[1],curve[2],curve[3],q)}
function seaCurve(path,curve){path.bezierCurveTo(...curve[1],...curve[2],...curve[3])}
function breakingSurface(b){
 const p=new Path2D();
 p.moveTo(...b.feet);seaCurve(p,b.slope);seaCurve(p,b.brim);
 p.lineTo(...b.arch[0]);seaCurve(p,b.arch);
 seaCurve(p,b.barrel);seaCurve(p,b.face);
 p.quadraticCurveTo(b.eye+7,265,...b.feet);
 p.closePath();return p;
}
// A train of smaller swells travels towards shore. The ragged perimeter
// leaves the paper visible between the near edge of the water and the sky.
function seaLine(t,x,v){
 const swell=TAU*(x/204-.40*t+v*.31);
 return 189+75*v+(2+v*5)*sin(swell)+
  (1.5+v*3.3)*sin(x/14-TAU*.6*t+v*11)+1.7*cos(.23*x+v*34-TAU*.4*t);
}
function waterline(t,foreground){
 const rand=random(foreground?13:7801);
 const phase=TAU*t/10;
 const count=foreground?17:26;
 for(let j=0;j<count;j++){
  const q=j/(count-1),v=foreground?.71+q*.29:q*.72;
  const left=17+rand()*22+23*v*v,right=342-24*rand()-11*v;
  const nodes=[];
  const alpha=(foreground?.68:.83)*(.8+.2*cos(q*18))*(1-smooth(.87,1.04,v));
  const span=right-left;
  const height=1+(foreground?3.6:5.5)*rand();
  for(let i=0;i<=38;i++){
   const x=left+i/38*span;
   const w=(.2+sin(PI*i/38)**.61)*height;
   const y=seaLine(t,x,v)+(foreground?1:0);
   nodes.push([x,y,w]);
  }
  const c=[sky,'#2b55a4',blue,silk,navy,fog,sky][j%7];
  ribbon(nodes,tint(c,alpha));
 }
 // Glints on the same surface, highly foreshortened near the horizon.
 for(let j=0;j<191;j++){
  const u=rand(),v=foreground?.69+.36*rand():rand()*.74;
  const a=phase*(2+(j%4))+j;
  const x=36+u*279+sin(a)*11;
  const y=seaLine(t,x,v);
  const glint=sin(phase*4+u*11-v*6);
  const c=foreground?(j%5===1?sky:j%4?cWhite:navy):(abs(x-245)<(14+17*glint)&&v<.85?gold:j%3?silk:navy);
  const length=2+(11+6*glint)*rand();
  oval(x,y,length,.33+.97*rand(),tint(c,(.64+.31*glint)*(1-smooth(.96,1.06,v))),-.04+sin(a)*.074);
 }
}
const cWhite='#edeef1';
function mass(b){
 const {age,eye,y,h,folded,throat,wall}=b;
 // The break runs obliquely away from us. Behind the nearest wall
 // the far shoulder curls at a later phase, throwing the tube into relief.
 if(age>1.13&&age<3.38){
  const k=smooth(1.13,1.92,age)*(1-smooth(2.67,3.38,age));
  const sh=breaker(age-.22,b.amplitude);
  at(55,34,0,.86,.83);
  fade(.87*k);
  const hollow=breakingSurface(sh);
  paint(hollow,linear(sh.y,229,sky,'#386bbb','#142776',navy,blue));
  ctx.clip(hollow);
  for(let i=0;i<29;i++){
   const p=i/29,v=noise(i+13),slide=(.4+.46*sin(4*age+i*.31));
   const X=sh.wall-42*p;
   waterBrush([[X+35,sh.y+9,.12],[X+7,sh.throat[1]-22,1.05+slide],
    [X,sh.throat[1],.58],[X+21,sh.throat[1]+41,1.23],[X+73,224,.1]],tint(i%3?sky:silk,.18+.5*v));
  }
  back();
 }
 const p=breakingSurface(b);
 paint(p,linear(y,241,'#7fb7e1','#376fc2','#1e529b','#183f97','#142e77','#365fa7'));
 hold();ctx.clip(p);
 wash(wall+6,throat[1],85,h*.52+1,navy,.98,-.18);
 wash(eye-22,y+.19*h,67,h*.42+1,sky,.82,.7);
 wash(eye+11,y+4,68,22,ivory,.27);
 wash(eye+24,227,74,17,navy,.81,.128);
 wash(eye-22,210,28,63,blue,.78,.73);
 // Streamlines sweep up the shoulder with the moving water and bend
 // sharply at the lip. The phase speed increases over the top of the curl.
 const rand=random(606);
 for(let i=0;i<75;i++){
  const s=rand(),v=rand(),p0=cycle(rand()+.6*age);
  const skirt=lerp(b.feet[0],eye+.32*(wall-eye),s);
  const bottom=[skirt,246+9*v];
  const begin=[lerp(skirt,eye,.45),220+8*sin(age*3+s*18)];
  const mid=[eye-54*(1-s)+38*s*v,y+v*h*.34];
  const finish=[eye+12+s*72,y+v*19];
  const nodes=[];
  for(let j=0;j<=15;j++){
   const q=j/15,[x,z]=cubic(bottom,begin,mid,finish,q);
   const r=sin(PI*q)**.7*(.18+1.07*v);
   const track=.37+.65*exp(-((q-p0)**2)/.038)+.24*sin(q*7+age*2+23*v);
   nodes.push([x+1.53*sin(q*11-age*3+s*22),z,r*max(.04,track)]);
  }
  ribbon(nodes,tint(i%5===1?navy:i%3===0?sky:silk,.16+.38*rand()));
 }
 // Under the lip the shaded wall rolls into a trough and the flow fans out.
 for(let i=0;i<43;i++){
  const u=rand(),r=rand(),offset=(u-.05)*(45-17*folded);
  const x=wall-offset+8*folded,y0=throat[1]+7*sin(age*4+u*21);
  waterBrush([[x+23,y0-h*.31,.03],[x+2,y0-h*.12,.31+.6*r],[x,y0+4,.66],
    [x+15,211+5*u,.3+1.03*r],[x+54,231+10*u,1.25],[x+125,233+9*sin(11*u),.01]],
    tint(i%3===1?sky:i%4===0?silk:navy,.11+.51*r));
 }
 // Longitudinal streaks in the translucent, falling sheet.
 for(let i=0;i<30;i++){
  const u=rand(),r=rand(),track=[];
  for(let j=0;j<=16;j++){
   const v=j/16,a=seaPoint(b.brim,v),d=seaPoint(b.arch,1-v);
   track.push([lerp(a[0],d[0],u),lerp(a[1],d[1],u)+1.64*sin(v*9+u*13-age*3.3),.09+sin(v*PI)*r*1.4]);
  }
  ribbon(track,tint(i%3?silk:blue,.14+.57*rand()));
 }
 back();
}
// A few small patches of entrained bubbles. Each patch is moved separately
// by the surface, gravity and wind, and is discarded as the bubbles disperse.
function foamStamp(seed){
 return cachePaint(114,87,()=>{
  const rng=random(seed);
  ctx.translate(57,44);ctx.scale(3,3);
  wash(0,1,14,9,sky,.84);wash(0,0,11,7,silk,.88);
  for(let i=0;i<120;i++){
   const a=rng()*TAU,d=pow(rng(),.72),x=14*d*cos(a),y=9*d*sin(a);
   const r=.36+2.28*(1-.76*d)*rng();
   const color=y>3&&i%2?(i%3?sky:blue):i%4?silk:sky;
   dot(x,y,r,tint(color,.35+.63*rng()));
  }
 });
}
const froth=[foamStamp(1213),foamStamp(17131),foamStamp(6715),foamStamp(753)];
function foam(i,x,y,s,a,alpha,aspect=1){
 if(alpha<=.005||s<=.01)return;
 at(x,y,a,s,s*aspect);fade(alpha);
 froth[i%4](-19,-14.5,38,29);
 back();
}
function sprayGroup(){
 const groups=Array.from({length:12},()=>new Path2D());
 function drop(x,y,r,c,opacity,angle=0,stretch=1){
  if(r<.06||opacity<.04||x<8||x>352||y<7||y>285)return;
  const g=groups[c*4+min(3,floor(opacity*4))];
  g.moveTo(x+r*cos(angle),y+r*sin(angle));
  g.ellipse(x,y,r,r*stretch,angle,0,TAU);
 }
 function show(){
  for(let i=0;i<12;i++)paint(groups[i],tint([silk,sky,blue][i>>2],.15+.258*(i%4)));
 }
 return {drop,show};
}
function crest(b,spray){
 const {age,pitch,h,folded}=b;
 const wind=sin(3.7*age),rng=random(4170);
 for(let i=0;i<44;i++){
  const f=i/43,a=f<.51?seaPoint(b.slope,f/.51):seaPoint(b.brim,(f-.51)/.49);
  const r=(.43+.45*f+.54*rng())*(.55+.45*sin(f*PI))*(1+.4*folded);
  const q=.22*sin(f*12-2.24*age)+.27*cos(f*42-3.6*age);
  const strength=(.28+.55*smooth(.19,.72,f))*(.28+.72*pitch);
  foam(i,a[0]-sin(i)*5,a[1]+3.1*cos(i+2.5*age),r,-.72+f+q,strength);
 }
 // The lace on the surface moves to the lip, then spills off its leading edge.
 for(let i=0;i<57;i++){
  const s=cycle(rng()+age*(.4+.32*rng()));
  const q=s<.45?seaPoint(b.slope,s/.45):seaPoint(b.brim,(s-.45)/.55);
  const r=.31+.70*rng(),a=rng()*TAU;
  foam(i,q[0]+6*cos(a+age),q[1]+6*sin(a+age)+1,.92*r,.6*sin(2.51*age+a),sin(PI*s)**.7*(.42+.5*rng())*(.38+.62*pitch));
 }
 // Spray is shed at a past position on the moving crown. Its backward drift
 // is independent of the forward speed of the water below it.
 const launch=[];
 for(let k=0;k<=28;k++)launch.push(breaker(age-k/28*.94,b.amplitude));
 for(let i=0;i<342;i++){
  const u=cycle(rng()+age*(.93+.43*rng())),p=rng(),a=rng();
  const v=u*28,idx=floor(v);
  const e=interp(seaPoint(launch[idx].brim,p*.78),seaPoint(launch[idx+1].brim,p*.78),v-idx);
  const x=e[0]-(21+66*a)*u+7*wind*u;
  const Y=e[1]-(36+110*rng())*u+120*u*u;
  const life=sin(PI*u)**.76*clip01(h/71)*(.23+.77*pitch);
  spray.drop(x,Y,.25+1.08*rng(),i%4===1?1:i%7===3?2:0,life,.65,.68+1.54*u);
 }
 // Detached water continues falling before the thick part of the lip lands.
 const fall=smooth(1.46,2.22,age)*(1-smooth(2.78,3.04,age));
 if(fall>0){
  for(let i=0;i<135;i++){
   const u=cycle(age*(1.13+rng())+rng()),r=rng();
   const x=b.spray[0]+u*(2+r*30)+6*sin(i);
   const dy=12+58*u*u+u*54*smooth(1.74,2.51,age);
   const Y=b.spray[1]-9+dy;
   if(Y<238)spray.drop(x,Y,.26+1.17*r,i%3===1?1:0,fall*(1-u**2),-.26,1+u*2.15);
  }
 }
}
// Water hitting the trough forms a turbulent bore that keeps travelling
// after the back of the breaker has fallen away.
function impact(b,spray){
 const {age,eye,y}=b;
 if(age<2.24)return;
 const rng=random(9921);
 const hit=smooth(2.43,2.79,age),spill=smooth(2.58,3.23,age);
 const life=1-smooth(3.44,5.4,age);
 const x=237+47*(1-exp(-max(0,age-2.65)*2));
 const tail=min(279,eye-15-31*spill);
 const height=hit*life*(22+30*exp(-((age-2.95)**2)/.13));
 
 // A short-lived sheet is deflected upwards at impact.
 for(let j=0;j<93;j++){
  const u=cycle(rng()+age*.91),k=rng(),q=u*2-1;
  const a=x+(9+51*k)*q+13*(k-.5)*spill;
  const dy=(1-q*q)*height*(.35+.75*rng());
  const h=231-dy-6*sin(6.6*age+j);
  foam(j,a,h,(.52+1.1*k)*(.64+hit*.62),.42*sin(j+age),hit*life*sin(u*PI)**.37);
 }
 for(let j=0;j<58;j++){
  const v=j/57,p=cycle(rng()+age*.74);
  const fx=lerp(tail,min(317,x+34),v);
  const fy=lerp(y+8,224,smooth(.12,.97,v))+p*22-13*cos(v*7+age*6);
  foam(j,fx,fy,.62+rng(),v-.39,spill*life*(.69+.25*sin(p*TAU)));
 }
 for(let j=0;j<260;j++){
  const f=cycle(rng()+age*(.67+.5*rng())),r=rng();
  const u=age-.89*f;
  const source=220+40*(1-exp(-max(0,u-2.49)*1.4));
  const px=source+(r-.16)*132*f;
  const py=227-(91+163*rng())*f+207*f*f;
  spray.drop(px,py,.21+1.55*rng(),j%3===0?0:j%3===1?1:2,life*smooth(2.42,2.84,u)*sin(PI*f)**.64,.28*(.5-r),1.1+.7*f);
 }
 // Eddies disperse at different rates across the runout.
 for(let j=0;j<36;j++){
  const q=rng(),k=rng(),u=cycle(rng()+.39*age);
  const a=lerp(104+37*q,316,k)+u*19;
  const z=233+q*32+6*sin(.12*a-3.1*age);
  foam(j,a,z,.62+1.12*rng(),sin(q*39)*.14,spill*life*sin(u*PI)**.39,.28+.31*k);
 }
}
function wave(t){
 const clock=cycle(t,10);
 const tau=TAU*clock/10;
 at(16,10,0,.91);
 sunDisc(254,56+3.45*cos(tau),44);
 vapor(208+9*cos(tau),48,72,9,1,ivory,.67);
 vapor(283+15*sin(tau),77,73,9,3,ivory,.88);
 mountain(156,93,209,124);
 vapor(243+14*cos(tau),185,112,16,9,silk,.73);
 for(let i=0;i<3;i++){
  const u=cycle(clock/10+.08*i+.31);
  hold();fade(smooth(0,.1,u)*(1-smooth(.92,1,u)));
  flight(213+118*u,110-8*i+3*sin(tau*2+i),.42+i*.082,clock*TAU/4.86*.8+i*.37);
  back();
 }
 waterline(clock,false);
 const a=cycle(clock+1.51,5);
 const dropper=sprayGroup();
 for(const age of [a+5,a,a-5]){
  if(age<-.95||age>5.4)continue;
  const amp=1-.055*(1+cos(tau-TAU*age/10));
  const b=breaker(age,amp);b.amplitude=amp;
  hold();
  fade(smooth(-.95,.27,age)*(1-smooth(3.78,5.4,age)));
  if(age<4.54){
   hold();fade(1-smooth(3.58,4.54,age));
   mass(b);crest(b,dropper);
   back();
  }
  impact(b,dropper);
  back();
 }
 waterline(clock,true);
 dropper.show();
 back();
}
export {breaker,wave};
