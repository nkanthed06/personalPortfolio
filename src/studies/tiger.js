import {PI,TAU,at,atan2,back,brush,cachePaint,clip01,cos,ctx,cycle,dot,ease,exp,fibers,floor,fog,gold,grad,hold,hypot,ink,ivory,lerp,linear,maroon,max,min,noise,outline,oval,path,ribbon,round,silk,sin,smooth,spline,spot,sqrt,tint,verm,wash,white} from './shared.js';
import {roses} from './flora.js';
const ochre='#e6842c',shadow='#59221b',umber='#87301b',sunfur='#f1b55b',coal='#271918';
// Marks are tapered and split at the tips, following the flow of the coat.
function streak(points,c=coal){
 brush(points,c);
 const [a,b]=points.slice(-2),v=b[0]-a[0],w=b[1]-a[1];
 brush([[a[0]-1,a[1],a[2]*.48],[a[0]+v*.64-1.6,a[1]+.64*w,.46],[b[0]-1.6,b[1]+.7,0]],tint(c,.67));
}
const coat=cachePaint(600,300,()=>{
 ctx.scale(3,3);ctx.translate(42,47);
 const p=path('M-21 -6 C-21 -21 -12 -28 0 -29 C15 -31 32 -23 53 -24 C69 -24 77 -29 88 -30 Q97 -31 107 -26 C119 -21 130 -20 142 -15 L143 4 Q119 8 118 17 C113 27 105 31 88 30 C67 34 42 27 22 25 Q11 25 5 30 Q-14 32 -20 13Z',
 linear(-30,32,sunfur,ochre,verm,ochre,'#fcbe68',ivory));
 ctx.clip(p);
 // Warm planes of the ribcage, the white flank and the shoulder blade.
 wash(55,-8,58,40,sunfur,.93);wash(10,-1,31,28,gold,.8);
 wash(83,5,37,19,umber,.89,1.07);wash(99,-14,20,25,sunfur,.92);
 wash(117,-2,18,28,verm,.83,-.65);
 wash(20,6,12,25,shadow,.49,.25);
 wash(33,8,25,19,gold,.82);wash(60,15,21,17,verm,.28);
 path('M-8 25 Q10 7 27 13 L27 10 Q34 15 42 12 L42 9 Q55 15 67 14 L64 11 Q80 18 95 11 L115 25 L108 40 L-10 40Z',
 linear(9,35,'#fadba900',ivory,silk,'#bc8873'));
 for(let i=0;i<37;i++){
  const x=12+i*2.37,y=13+4*noise(i+49);
  brush([[x-4,y-3-9*noise(i+170),0],[x-2,y+2,2],[x+2,y+7,1]],tint(white,.63));
 }
 const marks=[
 [[-16,-28,2.4],[-14,-22,2.6],[-17,-15,2],[-18,-5,0]],
 [[-6,-32,2],[-6,-25,3.3],[-11,-16,2.8],[-14,-6,.1]],
 [[2,-31,3],[0,-24,2.6],[-5,-15,1.2],[-7,-9,2.1],[-14,3,0]],
 [[10,-30,2.1],[7,-22,1.7],[3,-15,1],[4,-10,2.3],[-5,2,0]],
 [[22,-31,1],[17,-22,3.7],[10,-10,2.6],[10,-4,1.4],[7,3,0]],
 [[27,-29,1.6],[24,-17,1.9],[17,-4,2.4],[16,5,1.5],[11,12,0]],
 [[34,-27,2],[33,-18,2.1],[28,-9,1.8],[25,1,2.9],[18,10,0]],
 [[40,-26,2.7],[39,-21,2.8],[35,-13,1.8],[32,-1,.25]],
 [[48,-27,3.4],[47,-19,2.1],[40,-5,2.8],[36,3,1.5],[34,17,0]],
 [[56,-28,2.9],[54,-15,2.4],[47,-3,1.7],[44,4,2.8],[38,14,0]],
 [[61,-27,1.6],[63,-20,2.1],[57,-5,1.5],[54,1,.1]],
 [[69,-28,1.8],[69,-18,2.9],[64,-5,3.1],[64,4,1.4],[59,14,0]],
 [[76,-32,3.6],[76,-17,2.4],[72,-5,1.7],[74,7,.35]],
 [[87,-31,2.5],[84,-24,3.2],[83,-16,1.3],[80,-8,2.5],[82,10,0]],
 [[95,-34,2.7],[93,-26,3.8],[90,-15,1.1],[91,-1,0]],
 [[103,-31,3],[100,-24,3.3],[101,-18,2],[107,-9,.2]],
 [[114,-26,3],[110,-21,2.5],[110,-13,2.2],[115,-6,.1]],
 [[125,-20,2],[118,-16,2.7],[123,-11,0]]
 ];
 marks.forEach((m,i)=>streak(m,i%5===0?'#41201b':ink));
 for(let j=0;j<7;j++){
  const x=15+j*9.5,m=6+noise(j+44)*11;
  streak([[x+2,31,1.67],[x-1,24,1.72],[x+2,17,1.28],[x+4,m-2,0]],j%3?ink:shadow);
  if(j%2)oval(x+5,21,1.22,3,ink,-.28);
 }
 for(let j=0;j<18;j++){
  const x=6+j*5.9;
  brush([[x,-30,1],[x-3,-21,1.1],[x-1,-13+noise(j)*8,.01]],tint(maroon,.48));
 }
 fibers(41,-22,-31,160,64,2.02,1000,4.1,ivory,.18);
 fibers(16,-22,-31,160,64,1.9,900,5.5,ink,.14);
});
const face=cachePaint(300,234,()=>{
 ctx.scale(5,5);ctx.translate(28,24);
 path('M-3 -13 Q1 -24 6 -20 Q10 -18 8 -12Z',coal);
 path('M-23 -6 C-21 -17 -8 -20 2 -17 Q11 -16 14 -9 L17 -6 L16 -4 Q20 2 24 4 Q26 6 25 13 L21 18 Q18 21 11 19 Q7 18 3 16 L-4 17 L-15 20 L-13 17 L-25 17 L-21 13 L-27 13 L-23 7 L-26 7 L-21 2Z',
 grad(0,-18,7,16,'#c16723',gold,ochre,ivory,silk));
 wash(-6,-5,12,16,sunfur,.69);wash(10,4,11,9,verm,.75);
 path('M-20 -10 Q-12 -4 -1 -6 L7 -3 L5 4 Q7 11 3 16 L-11 20 L-10 17 L-23 18 L-17 14 L-25 13 L-17 8 L-24 8 L-17 4 L-22 -1 L-15 -1Z',
 grad(-18,-6,3,13,'#f5c58a',ivory,silk,'#ceab91'));
 path('M-3 10 Q4 14 15 13 L12 19 L-4 18 L-12 20 L-7 15Z',silk);
 path('M-18 -5 Q-10 -11 -4 -3 L1 1 Q-8 -5 -18 -5 M-17 -1 Q-10 -3 -4 1 L2 6 Q-6 1 -12 1 L-9 0Z M-22 4 Q-13 0 -7 5 L-1 11 L-8 7 L-7 10 Q-10 6 -22 4 M-17 9 Q-10 7 -7 15 L-11 12 L-10 16Z M-5 -16 Q-2 -12 9 -14 L10 -12 Q2 -10 -5 -16 M-10 -12 Q-5 -10 4 -10 L1 -7Z M6 -16 L13 -12 L10 -12 L8 -11Z',ink);
 path('M-4 -6 Q4 -12 12 -8 L16 -4 L11 -5 Q4 -3 -4 -6',silk);
 path('M8 -2 Q6 3 12 5 L10 9 L4 8 L1 11 L1 4 L-4 -1 L5 1Z',ink);
 path('M8 -1 Q9 3 14 5 L19 6 L14 8 L9 6 L12 9 Q5 7 8 -1Z',ivory);
 path('M12 -3 Q15 3 23 6 L16 7 L13 3Z',umber);
 path('M11 11 Q18 19 25 12 Q24 21 16 20 Q12 19 7 16Z',silk);
 path('M4 10 Q8 14 15 14 Q22 15 26 11 Q26 18 17 17 Q10 16 4 10Z',ink);
 path('M8 9 Q15 2 23 6 C25 6 27 11 23 13 Q17 17 11 13 L6 11Z',
 spot(16,9,10,white,silk,'#d39b67'));
 path('M19 5 Q22 4 26 5 L26 8 L23 10Z',ink);
 path('M19.5 5 Q23 4 25.5 5 L23 7 L21 7Z',maroon);
 outline('M23 9 Q25 14 20 15',coal,.82);
 for(let j=0;j<16;j++)dot(11+9*noise(j),8+4*noise(j+72),.28+noise(24+j)*.32,shadow);
 fibers(18,-21,-6,25,19,2.33,155,3.5,white,.47);
 fibers(20,-20,-12,30,17,2.28,130,3.7,ink,.19);
});
function tigerHead(x,y,angle,t){
 at(x,y,angle,.92);
 face(-28,-24,60,46.8);
 at(-12,-12,.12+.28*exp(-((cycle(t,5.84)-2.12)**2)/.043)*sin(t*19));
 path('M-2 6 C-7 5 -13 -9 -5 -10 Q1 -10 6 -3 Q6 1 -2 6',spot(-7,-5,11,ink,ink,maroon));
 path('M-5 0 Q-8 -4 -6 -7 Q-1 -8 1 -4 L-1 -5 L1 -1 L-2 -3 L-2 .5Z',ivory);
 path('M1 -8 Q7 -5 6 3 L4 0Z',ochre);back();
 const blink=1-.97*exp(-((cycle(t+.16,4.3)-2.6)**2)/.008);
 at(11,-3,.1,1,blink);
 path('M-8 -4 Q-1 -1 4 -2 L5 -3 L3 0 L4 4 L1 2 Q-3 3 -8 -4Z',ink);
 path('M-3 -1 Q2 -2 3 -1 Q0 3 -3 -1',gold);
 oval(1,-.4,.9,1.37,ink);dot(.4,-1,.49,white);back();
 outline('M4 -7 Q10 -9 14 -6',umber,.67);
 for(let j=0;j<7;j++){
  const u=9+j*.6;
  brush([[13+j%3,u,.29],[23,u-1+j*.45,.39],[30-.42*j,u-2+j*1.1,0]],tint(j%3?white:shadow,.85));
 }
 back();
}
function tigerTail(x,y,t,pace){
 const a=sin(t*1.51),b=cos(t*1.51),s=sin(t*2.6)*pace;
 const q=.74+.26*smooth(69,116,x);
 const strip=spline([[x,y,6.75],[x-11*q,y+9,6.2],[x-23*q,y+27+4*s,5.7],[x-37*q,y+41+3*b,5.4],
  [x-56*q,y+48+4*a,4.9],[x-73*q,y+45+10*a,4.3],[x-(83-5*b)*q,y+36+15*a,4.1],
  [x-(82-7*b)*q,y+22+16*a+3*b,3.9],[x-(74-8*b)*q,y+18+19*a+6*b,3.2]],11);
 const base=ribbon(strip,linear(y,y+54,ochre,'#e39746',ivory,'#cca57d'));
 hold();ctx.clip(base);
 ribbon(strip.map(([x,y,r])=>[x,y+r*.69,r*.57]),tint(fog,.76));
 for(let j=3;j<strip.length;j+=9){
   ribbon(strip.slice(j,j+6).map(([x,y,r])=>[x,y,r*1.1]),j<23?coal:ink);
 }
 ribbon(strip.slice(-8),ink);back();dot(...strip.at(-1),ink);
}
// Place each planted foot in world coordinates. The knee and elbow solve
// against that fixed target until the next swing starts.
function printAt(step,phase,front,near){
 const n=max(0,min(1,floor(step-phase+.5))),mid=n+phase;
 const t=clip01((step-max(0,mid-.2))/(min(2,mid+.2)-max(0,mid-.2)));
 const lift=sin(PI*t)**2;
 return [92+62*(mid-.5+ease(t))+(front?100:0),(near?0:-3)-(front?12:10)*lift,lift];
}
function joint(x,y,a,b,A,B,sign){
 const dx=a-x,dy=b-y,d=hypot(dx,dy);
 const l=(A*A-B*B+d*d)/(2*d);
 const h=sign*sqrt(max(3,A*A-l*l));
 return [x+(l*dx-h*dy)/d,y+(l*dy+h*dx)/d];
}
function leg(x,y,[X,Y,lift],front,near){
 const ax=X-(front?3.3:12)-3.8*lift,ay=Y-(front?12.5:23);
 const [kx,ky]=front?joint(x,y,ax,ay,26,26.5,1):joint(x,y,ax,ay,28,25,-1);
 const limb=spline([[x,y-9,front?14:19],[x+(kx-x)*.15,y+(ky-y)*.27,front?15:18.6],
  [kx,ky,front?9:11],[(kx+ax)*.5,(ky+ay)*.5,front?7.42:8.1],[ax,ay,5.75],[lerp(ax,X,.56),lerp(ay,Y-4,.56),4.52],[X,Y-5,5.1]],6);
 const col=near?linear(y-9,Y,tint(gold,0),tint('#e48523',.95),front?'#de7922':'#ef9733',front?sunfur:'#ae551b',ivory):
  linear(y-6,Y,ink,shadow,umber,'#984721','#b68665');
 const mask=ribbon(limb,col);hold();ctx.clip(mask);
 if(near){
  wash(x+5,y+15,12,20,sunfur,.67,front?.3:-.55);
  wash(kx-8,ky+4,7,12,umber,.75);
  ribbon(limb.map(([a,b,r],i)=>[a+.76*r,b,r*(i/limb.length*.5+.12)]),linear(y,Y,tint(ivory,0),tint(ivory,.24),ivory));
  ribbon(limb.map(([a,b,r])=>[a-.86*r,b,.19*r]),linear(y,Y,tint(coal,0),tint(maroon,.67),tint(umber,.68)));
 } else wash(ax,ay,14,16,ink,.48);
 const marks=front?[.15,.24,.32,.53,.76]:[.13,.206,.286,.41,.57,.64,.769];
 for(const [j,p] of marks.entries()){
  const i=round(p*(limb.length-1)),[a,b,r]=limb[i];
  const theta=atan2(limb[i+1][1]-limb[i-1][1],limb[i+1][0]-limb[i-1][0])-PI/2;
  at(a,b,theta-(front?.24:.095));
  const len=r*(.52+.52*sin(13*j+1)),th=front?(j>1?.61:.81):.92;
  streak([[-r-3,1,1.25*th],[-r*.86,-1,2.25*th],[-r*.35,.17,1.36*th],[len,2,.1]],front&&j>1?'#884526':ink);
  if(!front&&j<3)streak([[r,-4,2],[r*.52,-2,1.62],[-.1*r,-2,0]],ink);
  back();
 }
 fibers(106,kx-21,ky-17,40,44,1.87,116,3,ivory,.25);
 back();
 at(X,Y-.65,.09-.52*lift,1,1-.13*lift);
 path('M-4 -10 Q1 -11 5 -7 Q8 -7 10 -5 L12 -4 Q14 -.5 10 0 L-2 0 Q-7 -.4 -5 -6Z',
  near?linear(-10,1,ochre,'#f5bf7e',ivory,silk):linear(-10,1,umber,'#a77b53',fog));
 for(let j=0;j<3;j++)brush([[3+3*j,-.3,.15],[3+3*j,-2,.48],[1.3+3*j,-4.15,0]],near?umber:ink);
 back();
}
function tiger(t){
 const q=clip01(t/5.28),u=2*(q-.66*sin(TAU*q)/TAU);
 const pace=1-smooth(.78,1,q),x=92+u*62;
 const hip=-63+1.5*cos(u*4*PI-.76)*pace;
 const sh=-63-1.95*cos(u*4*PI+.5)*pace-.93*sin(t*2.64);
 const roll=atan2(sh-hip,95);
 at(16,259,-.38,.986);
 roses(x,t);
 for(const [phase,front,near] of [[.16,false,true],[.66,false,false],[.39,true,true],[.89,true,false]]){
  const [a,b,l]=printAt(u,phase,front,near);
  wash(a+2,b+2,14,4,ink,.68*(1-l));
 }
 tigerTail(x-17,hip-4,t,pace);
 leg(x,hip+2,printAt(u,.66,false,false),false,false);
 leg(x+97,sh+4,printAt(u,.89,true,false),true,false);
 at(x,hip,roll,1+.004*sin(u*TAU),1+.013*sin(2.64*t));
 coat(-42,-47,200,100);back();
 leg(x,hip,printAt(u,.16,false,true),false,true);
 leg(x+98,sh+4,printAt(u,.39,true,true),true,true);
 const settle=smooth(4.3,6.42,t);
 tigerHead(x+137,sh+1.4+pace*sin(u*4*PI)*1.5-6*settle+cos(2.2*t),
  .23+.056*sin(1.65*t)-.19*settle,t);
 back();
}
export {printAt,shadow,tiger};
