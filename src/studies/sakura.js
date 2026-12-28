import {PI,TAU,abs,at,atan2,back,blush,brush,cachePaint,clip01,cos,ctx,cycle,dot,exp,fade,fibers,fill,fog,gold,grad,hold,hypot,ink,interp,ivory,leaf,lerp,linear,maroon,max,min,noise,outline,oval,path,plum,random,rose,silk,sin,smooth,spline,spot,tint,wash,white} from './shared.js';
import {foliage} from './flora.js';
import {shadow} from './tiger.js';
function bough(points){
 brush(points,grad(points[0][0],points[0][1],points.at(-1)[0],points.at(-1)[1],ink,shadow,ink,maroon));
 brush(points.map(([x,y,r],i)=>[x,y-r*.62,r*(i%2?.19:.38)]),tint(fog,.81));
 for(const [x,y,r] of points){
  oval(x-r*.54,y-r*.57,r*.73,r*.31,shadow,-.73);
  oval(x,y-r*.78,r*.51,r*.22,tint(leaf,.8),-.65);
 }
}
function petalPaint(seed){
 return cachePaint(138,138,()=>{
  const rng=random(seed);
  ctx.translate(69,69);ctx.scale(2.95,2.95);
  for(let i=0;i<5;i++){
   at(0,0,i*TAU/5+.1*rng(),.94+rng()*.13,.79+rng()*.21);
   path('M0 1 C-3 -2 -11 -8 -9 -15 Q-7 -22 -3 -21 L0 -19 L3 -22 Q9 -22 10 -15 C10 -9 6 -5 0 1Z',
    grad(0,-1,-4,-20,plum,rose,blush,seed%2?'#f9d4d4':blush,'#fae5e1'));
   for(let j=0;j<8;j++){
    brush([[.2*j,-2,.31],[rng()*10-5,-10,.23],[rng()*13-6.5,-18,0]],tint(rose,.58));
   }
   wash(5,-13,3.7,7,rose,.4,.47);
   back();
  }
  dot(0,0,1.8,plum);
  for(let j=0;j<24;j++){
   at(0,0,TAU*rng());
   const h=-4-6*rng();
   brush([[0,0,.38],[.64,h*.56,.29],[0,h,.19]],ivory);
   dot(0,h,.7+rng()*.41,j%4?gold:silk);
   back();
  }
 });
}
const sakuraPaints=[petalPaint(139),petalPaint(54),petalPaint(787)];
const perchPath=[[18,262,4],[38,238,6],[52,222,5.8],[81,219,5.1],[105,214,5.35],[132,201,4.45],[181,190,4.2],[225,177,3.76],[267,160,3.55],[287,131,3.5],[301,93,2],[299,72,.69],[320,41,.11]];
const twigs=cachePaint(1080,900,()=>{
 ctx.scale(3,3);
 bough(perchPath);
 bough([[55,224,4.2],[62,210,3.23],[59,190,2.67],[66,167,2.3],[62,151,2.45],[69,116,2],[59,99,1.79],[48,61,.31]]);
 bough([[66,159,1.52],[73,135,1.85],[87,114,1.27],[96,88,1.2],[85,57,.1]]);
 bough([[82,125,.95],[104,111,.87],[116,90,.11]]);
 bough([[65,141,1],[48,125,1],[27,116,.39]]);
 bough([[75,218,3],[101,198,2.7],[102,174,1.35],[91,154,.28]]);
 bough([[95,217,3.9],[121,223,2.87],[156,220,1.8],[194,241,1.44],[232,236,.51]]);
 bough([[185,235,1.2],[196,250,.95],[214,265,.35]]);
 bough([[209,239,1],[218,221,1.06],[245,202,.36]]);
 bough([[252,166,3.1],[267,138,2.63],[259,119,1.8],[263,87,1.54],[251,63,.7]]);
 bough([[293,119,2.1],[311,115,1.4],[328,97,.31]]);
 bough([[299,97,1.52],[281,76,1],[284,56,.16]]);
 const rng=random(5375);
 for(const [i,[x,y,a]] of [[53,219,-2.3],[59,196,.3],[102,179,-.8],[143,222,1.4],[177,235,2.1],[200,242,1.4],[261,125,-2.65],[278,139,-.51],[301,104,.5],[291,77,-.77],[92,91,-2.7],[69,113,-2.8],[68,144,-.19],[34,121,2.65],[111,217,.8],[218,221,.44]].entries()){
  foliage(x,y,a,13+14*rng(),3.48+2.3*rng(),i%3?leaf:shadow);
 }
});
const clusters=[[60,96,16],[86,80,13],[83,130,16],[48,143,12],[60,173,15],[98,183,12],[113,214,16],[155,226,12],[193,244,16],[225,231,11],[262,94,15],[302,81,17],[289,122,13],[280,149,12],[302,57,11]];
function sakuraBranches(t){
 twigs(0,0,360,300);
 const rng=random(567);
 for(const [i,[x,y,size]] of clusters.entries()){
  for(let j=0;j<5;j++){
   const a=i+j*2.4,l=(j?8+rng()*12:3),r=size*(.45+.69*rng());
   const u=cos(a)*l,v=sin(a)*l;
   const slant=.064*cos(i+TAU*.4*t);
   const X=x+u+slant*v,Y=y+v;
   brush([[x,y,.83],[X,Y,.35]],maroon);
   if(j===3||j===4){
    at(X,Y,a+PI/2,.64*r,r);
    path('M0 -.7 C.43 -.68 .69 -.24 0 .15 C-.61 -.17 -.36 -.71 0 -.7',linear(-.74,.1,blush,rose,plum));
    path('M-.24 -.23 L0 -.1 L.23 -.25 L0 .34Z',maroon);back();
   }else{
    at(X,Y,a+slant,1,(j===2?.51:.89));
    sakuraPaints[(j+i)%3](-1.1*r,-1.1*r,2.2*r,2.2*r);
    back();
   }
  }
 }
}
const olive='#8a8739',moss='#576b39';
const breast=cachePaint(500,360,()=>{
 ctx.scale(4,4);ctx.translate(58,51);
 const shape=path('M-49 -5 C-49 -37 -28 -43 -7 -37 C21 -34 53 -7 57 13 Q31 14 14 24 C-13 41 -46 20 -49 -5',
  linear(-33,28,moss,olive,'#be9741','#ddbc7f',ivory,'#927962'));
 ctx.clip(shape);
 wash(-34,-6,20,37,gold,.86,-1);wash(-12,17,38,16,silk,.84,.46);
 wash(13,3,29,27,ink,.83);wash(12,20,27,12,fog,.66,-.6);
 fibers(42,-49,-16,86,51,.77,977,6.6,silk,.23);
 fibers(18,-46,-33,95,53,.69,737,4,ink,.16);
});
const wing=cachePaint(380,210,()=>{
 ctx.scale(3.8,3.8);ctx.translate(12,21);
 path('M-7 1 C-6 -24 19 -20 34 -13 Q52 -5 80 20 L69 21 Q28 26 8 18 Q-10 12 -7 1Z',grad(12,-20,8,21,olive,moss,leaf,ink));
 for(let j=0;j<9;j++){
  at(5+j*3.16,13-j*2.8,.31+j*.033);
  const r=39+2.39*j;
  path(`M-3 -3 Q12 -9 ${r} 0 Q${r-2} 4 19 3 Q4 3 -3 -3`,linear(-6,4,moss,leaf,'#232424',olive));
  brush([[7,-2,.43],[r*.69,.36,.59],[r,0,.06]],tint(ivory,.5));back();
 }
 for(let j=0;j<24;j++){
  const x=5+31*noise(j),y=-11+21*noise(j+172);
  at(x,y,.53);
  path('M-13 -2 Q3 -6 15 2 Q9 6 -10 3Z',linear(-4,4,moss,j%3?moss:olive,j%2?leaf:ink));back();
 }
 fibers(415,-5,-14,46,25,.51,425,9,ivory,.23);
});
const birdHead=cachePaint(280,252,()=>{
 ctx.scale(5,5);ctx.translate(28,26);
 path('M-22 3 Q-23 -17 -5 -21 Q14 -23 23 -9 L29 6 L18 24 Q4 25 -6 17 Q-17 13 -22 3Z',spot(-5,-6,31,'#bc9328',olive,leaf,tint(olive,.01)));
 wash(-9,8,17,10,gold,.9,.63);wash(3,-14,13,6,'#ceab43',.48,.11);
 fibers(91,-19,-17,36,29,.18,610,3.6,ivory,.18);
 fibers(34,-20,-17,39,26,.06,340,3.3,ink,.18);
 path('M-22 0 Q-15 -5 -7 -3 L7 -3 L-6 2 L-18 4 L-20 9Z',leaf);
});
// Feet grip the same spline used for the painted branch. All foot targets
// are absolute. Neither head motion nor changes in posture can drag them.
const perch=spline(perchPath);
function branchTop(x){
 const k=perch.findIndex(p=>p[0]>=x);
 if(k<1)throw new Error('Foot outside the bough');
 const a=perch[k-1],b=perch[k];
 const [,center,r]=interp(a,b,(x-a[0])/(b[0]-a[0]));
 return center-r*.84;
}
const birdScale=.831;
// Takeoff, time in the air, next foothold, clearance, facing after landing.
// A short two-footed pivot lets the bird inspect the other side of the tree.
const hops=[
 [.54,.274,195,15,1],
 [1.18,.253,164,12,1],
 [1.99,.308,134,16,1],
 [4.19,.304,138,9,-1],
 [5.03,.297,168,15,-1],
 [5.91,.323,205,19,-1],
 [7.01,.231,226,11,-1],
 [8.72,.276,226,8,1],
];
function pulse(t,c,s){return exp(-(((t-c)/s)**2))}
function birdMotion(t){
 t=cycle(t,10);
 let x0=226,x1=x0,d0=1,d1=1,dt=0,length=1,height=0;
 for(const [start,duration,x,h,d] of hops){
  x1=x;d1=d;dt=t-start;length=duration;height=h;
  if(dt<length+.195)break;
  x0=x;d0=d;
 }
 const u=clip01(dt/length),arc=4*u*(1-u),turn=d0!==d1;
 // The next crouch can start while the last landing is still settling.
 let launch=0,contact=0,spring=0;
 for(const [start,duration] of hops){
  const push=t-start,rest=push-duration;
  launch+=smooth(-.175,-.074,push)*(1-smooth(-.074,.021,push));
  contact+=smooth(-.012,.07,rest)*(1-smooth(.07,.218,rest));
  spring+=pulse(rest,.246,.056);
 }
 const compress=6.1*launch+6.9*contact-1.2*spring;
 // Most of the translation is ballistic. Small differences in release and
 // landing time keep the two feet from travelling in perfect unison.
 const x=lerp(x0,x1,u),ground=lerp(branchTop(x0),branchTop(x1),u);
 const y=ground-arc*height;
 const yaw=u=>.42*(1-2*u)+.58*cos(PI*u);
 const forward=turn?yaw(smooth(-.112,length+.12,dt))*d0:d0;
 const look=turn?yaw(smooth(-.161,length+.084,dt))*d0:d0;
 const feet=[-1,1].map(side=>{
  const a=x0+side*6.85,b=x1+side*6.85;
  const p=clip01((dt-(side===1?.022:0))/(length-.022));
  const lift=4*p*(1-p);
  return {x:lerp(a,b,p)+lift*(forward*3.3-side*2.2),
    y:lerp(branchTop(a),branchTop(b),p)-lift*(height+8.2+4*(1-p)),lift,side};
 });
 const dip=pulse(t,2.93,.159)+.96*pulse(t,3.49,.13);
 const inspect=.8*pulse(t,1.71,.122)+.46*pulse(t,2.61,.15)+.8*pulse(t,7.8,.124);
 const glance=smooth(.14,.23,t)-smooth(.43,.50,t)
  +smooth(.9,.975,t)-smooth(1.1,1.16,t)+smooth(3.77,3.86,t)-smooth(4.02,4.1,t)
  +smooth(4.64,4.73,t)-smooth(4.9,5,t)+smooth(6.53,6.62,t)-smooth(6.83,6.91,t)
  +smooth(8.08,8.17,t)-smooth(8.38,8.48,t)+smooth(9.31,9.39,t)-smooth(9.63,9.71,t);
 const balance=turn?.37:1;
 const lean=balance*(.096*launch+.09*contact+.092*arc*(1-2*u))+.375*dip+.105*inspect;
 const breath=sin(TAU*.8*t);
 const X=x-forward*balance*(2.4*launch+1.28*contact+1.34*arc);
 const Y=y-34+compress+.67*breath+dip*2.4;
 const tail=.045*sin(TAU*.5*t)+.23*pulse(t,.27,.078)+.18*pulse(t,1.55,.105)
   +.16*pulse(t,3.97,.081)+.21*pulse(t,6.61,.097)+.23*pulse(t,9.4,.08)
   +.31*arc*(1.3-2.3*u)-.13*contact;
 const wingLift=arc*(turn?.27:.08+.62*smooth(16,19,height))*(1.36-.9*u);
 return {x,y,X,Y,feet,forward,look,lean,inspect,dip,glance,tail,wingLift,breath,arc,compress,t};
}
function grip(m,foot){
 const {x,y,lift,side}=foot;
 const hip=m.X+side*5+1.3*m.forward;
 const knee=x+m.forward*(6.6+.51*m.compress+3*lift);
 const c=side===1?'#4e3632':'#342a28';
 brush([[hip,m.Y+9,1.85],[knee,y-10+lift*2.6,1.29],[x,y,.93]],c);
 brush([[knee+1,y-10,.3],[x+.5,y-.45,.22]],ivory);
 // Forward toes pass over the bark. The short hind toe wraps around behind.
 for(const j of [-1,0,1]){
  const d=(j===-1?5.4:j===1?-7:-3.7)*m.forward;
  const z=x+lerp(d,j*1.6,lift);
  const h=y+(branchTop(z)-branchTop(x))*(1-lift);
  brush([[x,y,.94],[(x+z)*.5,lerp(y,h,.5)-.62+lift,.75],
    [z,h+1.22+3.1*lift,.53],[z-.85*m.forward,h+4.41+lift,.12]],ink);
 }
}
// The turn brings the keel and both sides of the face into view. The
// shoulder, bill and tail have different amounts of foreshortening.
const frontChest=cachePaint(300,340,()=>{
 ctx.scale(4,4);ctx.translate(37.5,44);
 const p=path('M-29 -20 Q-24 -39 0 -40 Q25 -38 30 -17 Q40 24 0 33 Q-40 26 -29 -20Z',
  linear(-33,33,moss,'#c9a637','#e5bf86',ivory,'#a78c7f'));
 ctx.clip(p);
 wash(0,7,31,24,silk,.95);
 wash(0,-23,24,20,gold,.82);
 for(const side of [-1,1]){
  wash(side*27,-2,13,34,leaf,.73,side*.06);
  fibers(786+side*4,side<0?-35:-1,-31,34,54,1.57-side*.34,330,7,ivory,.37);
  fibers(287+side*3,side<0?-28:0,-15,28,32,1.57-side*.25,132,5,ink,.12);
 }
});
const frontCrown=cachePaint(250,250,()=>{
 ctx.scale(5,5);ctx.translate(25,25);
 const p=path('M-21 -1 Q-19 -21 0 -21 Q21 -20 21 0 C21 13 10 19 0 20 C-12 19 -21 12 -21 -1Z',
  spot(0,-9,31,'#b7a23c',olive,moss,leaf));
 ctx.clip(p);wash(-2,12,21,18,gold,.93);
 fibers(91,-20,-17,42,33,1.72,550,3.6,ivory,.17);
 fibers(67,-20,-17,42,32,1.33,380,3.3,ink,.16);
});
function birdBody(m){
 const facing=m.forward<0?-1:1,a=abs(m.forward),front=1-smooth(.22,.98,a);
 at(m.X,m.Y,0,birdScale*facing,birdScale);
 at(0,0,-.03-.029*sin(TAU*.4*m.t)-m.lean);
 // Rectrices counterbalance the head as the bird inclines to feed.
 const dx=cos(.46+m.tail)*a,dy=sin(.46+m.tail);
 at(31*a,-5,atan2(dy,dx),hypot(dx,dy),1);
 for(let i=0;i<4;i++){
  at(0,2.62*(i-1.17),.033*i);
  path('M-2 1 Q21 -5 78 -4 Q80 -3 77 1 L25 5Z',linear(-5,5,moss,leaf,ink,olive));
  outline('M23 0 L75 -2',tint(ivory,.45),.69);back();
 }
 back();
 if(front<1){
  at(0,-4,.39*a,1-.21*front,1+.018*m.breath);
  fade(1-front*front);breast(-58,-51,125,90);back();
 }
 if(front>0){
  at(-6*a,-3,-.08*a,1+.12*a,1+.013*m.breath);
  fade(min(1,front*1.33));
  frontChest(-37.5,-44,75,85);back();
  at(22-8*a,-15,1.65-m.wingLift*.86,.5,.42);
  fade(front);wing(-12,-21,100,55);back();
 }
 at(-11-11*front,-17+front*2,.32+1.17*front+(1.86*front-1)*m.wingLift,
   1-.5*front+.12*m.wingLift*(1-front),1-.56*front+.42*m.wingLift*(1-front));
 wing(-12,-21,100,55);back();
 back();back();
}
function birdFace(m){
 const a=abs(m.look),toward=1-smooth(.26,.89,a),sign=m.look<0?-1:1;
 const pitch=-.08+.066*sin(TAU*.6*m.t)+m.glance*.37-.43*m.dip-.31*m.inspect-.118*m.arc;
 const bend=-.03-m.lean;
 const dx=-35-2.1*m.dip,dy=-31+.42*m.breath-2*m.glance-.48*m.compress;
 const x=m.X+birdScale*m.look*(dx*cos(bend)-dy*sin(bend));
 const y=m.Y+birdScale*(dx*sin(bend)+dy*cos(bend)-toward*4.3);
 at(x,y,(bend+pitch)*m.look,birdScale*sign,birdScale*.975);
 if(toward<1){
  hold();fade(1-toward*toward);
  birdHead(-28,-26,56,50.4);back();
 }
 if(toward>0){
  hold();fade(min(1,toward*1.3));
  frontCrown(-25,-25,50,50);back();
 }
 // The head leads the body through the turn. The far eye is visible
 // only as the bill rotates towards the viewer.
 const blink=1-.96*max(pulse(m.t,.387,.041),pulse(m.t,2.148,.033),pulse(m.t,3.617,.04),
   pulse(m.t,5.236,.038),pulse(m.t,7.476,.039),pulse(m.t,9.17,.034));
 function ring(x,aspect,alpha){
  if(alpha<=0)return;
  at(x,-1.43,.05,aspect,blink);fade(alpha);
  dot(0,0,5.35,silk);dot(0,0,3.95,ink);dot(-sign*.82,-.96,1.03,white);
  back();
 }
 ring(-9-6.46*toward,.99-.28*toward,1);
 ring(15.46+11*a,.71-.31*a,1-smooth(.26,.56,a));
 const w=1-toward;
 const length=41*a,root=-17*a,depth=6+9*toward;
 const chirp=(1+cos(m.t*39))*(pulse(m.t,3.17,.113)+pulse(m.t,7.91,.111));
 fill([[root-4.6*toward,-1],[root+5.4*toward,2],[-length,depth],[root-3.6*toward,4]],ink);
 fill([[root,-.8],[-length,depth+chirp*1.66],[root+w*1.8,3.9+chirp]],ink);
 brush([[root+2,1.42,.12],[root*.59-length*.41,depth*.39,.45],[-length,depth,.04]],tint(fog,.8));
 back();
}
function whiteEye(m){
 for(const foot of m.feet)grip(m,foot);
 birdBody(m);
 birdFace(m);
}
function blossomAtBill(t){
 // The twig bows briefly under the bill and springs back after contact.
 const bend=pulse(t,2.963,.074)+.88*pulse(t,3.515,.07)
  -.27*pulse(t,3.08,.076)-.18*pulse(t,3.639,.08);
 const x=81.5-1.82*bend,y=182.3+3.14*bend;
 brush([[63,191,.91],[70,188.2,.61],[x,y,.41]],maroon);
 at(x,y,-.15+.1*bend,.92,.73);
 sakuraPaints[1](-11,-11,22,22);back();
 if(t>3.5&&t<5.25){
  const s=(t-3.5)/1.75;
  at(82+40*s-10*sin(10*s),184+76*s**1.24,10*s,.43,.63);
  fade(smooth(0,.07,s)*(1-smooth(.62,1,s)));
  path('M0 0 C-7 -6 -8 -11 -2 -14 L0 -12 L2 -14 Q9 -11 0 0',linear(-14,0,silk,blush,rose));
  back();
 }
}
function sakura(time){
 const t=cycle(time,10);
 sakuraBranches(t);
 blossomAtBill(t);
 for(let j=0;j<8;j++){
  const k=cycle(.2*t+j*.273);
  const x=(j%2===0?275:68)+(j%2===0?-68:64)*k+27*sin(j*5+11*k);
  at(x,74+k*191,j+9*k,.29+.67*abs(sin(j+9*k)),.46+.46*noise(j));
  fade(sin(PI*k)**.69);
  path('M0 0 C-7 -6 -8 -11 -2 -14 L0 -12 L2 -14 Q9 -11 0 0',linear(-14,0,silk,blush,rose));
  back();
 }
 whiteEye(birdMotion(t));
}
export {birdMotion,branchTop,sakura};
