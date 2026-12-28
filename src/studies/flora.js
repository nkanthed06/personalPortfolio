import {PI,at,back,blush,brush,cachePaint,ctx,dot,fade,fog,grad,hold,ink,ivory,leaf,linear,maroon,noise,oval,path,plum,pow,random,rose,silk,sin,smooth,spot,tint,wash} from './shared.js';
// Petals overlap in a spiral, with a cool recessed base and a curled, pale lip.
function makeRose(seed) {
 return cachePaint(128,128,()=>{
  ctx.translate(64,64);ctx.scale(53,53);
  const rng=random(seed);
  dot(0,0,.76,spot(0,0,.79,plum,plum,rose));
  for(let i=0;i<21;i++){
   const k=1-i/23,s=pow(k,.88);
   at(.08*sin(i),-.19*(1-k),2.39996*i+seed*.08,s*(.9+.22*rng()),s);
   const ry=.19*rng()-.09;
   const d=path('M-.69 -.11 Q-.85 -.27 -.69 -.52 C-.71 -.65 -.55 -.72 -.34 -.9 Q-.04 -1.1 .27 -.95 C.48 -.96 .56 -.88 .62 -.74 Q.79 -.65 .69 -.41 L.6 -.15 Q.04 -.41 -.69 -.11Z',grad(.3,-.18,-.09,-1,plum,plum,rose,i%3?blush:rose));
   hold();ctx.clip(d);
   wash(-.5,-.65,.59,.43,blush,.68,ry);
   wash(.23,-.74,.18,.46,plum,.51,.64);
   wash(.35,-.6,.49,.21,maroon,.27);
   back();
   path('M-.71 -.48 C-.59 -.92 -.31 -1.12 .01 -.97 C.32 -.92 .55 -1 .68 -.59 Q.46 -.84 .1 -.83 Q-.37 -.9 -.71 -.48',linear(-1,-.6,i%2?ivory:blush,blush,rose));
   back();
  }
  wash(-.48,-.57,.86,.43,silk,.38,-.6);
  wash(.52,.64,.8,.39,plum,.42,-.5);
 });
}
const rosesInInk=[makeRose(6),makeRose(27),makeRose(245)];
function foliage(x,y,turn,long,wide,c=leaf){
 at(x,y,turn,long/30,wide/7);
 path('M0 0 Q8 -6 11 -6 L10 -4 Q16 -8 22 -4 L21 -3 L30 0 L20 3 L22 4 Q15 7 11 4 L12 6 Q5 5 0 0',linear(-7,7,tint(fog,.55),c,c,tint(ink,.85)));
 brush([[2,0,.15],[9,-.43,.49],[26,.15,.02]],tint(ivory,.77));back();
}
function roses(x,t){
 const edgeX=x+127;
 at(0,-5);
 const groups=[[15,21,7],[36,13,10],[51,9.4,15],[70,16,8],[91,13,12],[110,6.7,10],[132,11,14],[155,16,9],[173,11.5,15],[190,7,6],[213,9,12],[228,15,8],[252,10,13],[275,14,8.5],[290,8,12],[309,12,6],[324,9.2,13],[341,14,7]];
 // Broken leaves and a diffused contact shadow under the footholds.
 for(let i=0;i<45;i++){
  const u=9.3+i*7.52;
  const k=smooth(u-27,u+4,edgeX);
  if(!k)continue;
  hold();fade(k*(.4+.38*noise(i)));
  wash(u,7,14,8,i%3?rose:leaf,.78);
  foliage(u,9,-.32-1.04*noise(i+38),10+7*noise(i),5.3,i%2?leaf:plum);
  back();
 }
 for(let i=0;i<22;i++){
  const u=i*15+16,k=smooth(u-44,u-9,edgeX);
  if(!k)continue;
  const b=7+7*noise(i);
  at(u,b,.1*sin(i*3),k);
  fade(.86);
  brush([[-11,0,.24],[6,1,1],[25,4,.3]],leaf);
  const n=(i%2===1)?1:-1,angle=.18*sin(i*5+t*.83);
  const ang=(.84+.55*noise(i+57))*n+angle;
  brush([[0,0,.85],[n*5,12,.88],[n*9,23,.04]],tint(leaf,.76));
  foliage(n*3,10,n>0?.38:-3.25,16+6*noise(i+12),4.7);
  foliage(n*5,14,PI/2+ang,11+12*noise(i+24),4.9);
  if(i%3===1)foliage(n*6,15,PI/2-ang*.44,16+noise(i+5)*7,4.4,fog);
  if(i%4===2){
   at(n*4,14,.97*n);
   oval(2,8,4,5,linear(1,13,plum,rose,blush),-.6);back();
  }
  if(i!==0)foliage(1,1,(i%2?-.44:3.52),12+8*noise(36+i),4.65);
  back();
 }
 for(const [i,[u,v,r]] of groups.entries()){
  const opening=smooth(u-13,u+10,edgeX);
  if(!opening)continue;
  at(u,v-1,.67*i+.21*(1-opening),.43+.61*opening,.65+.32*opening);
  fade(.47+.53*opening);
  rosesInInk[i%3](-r*1.2,-r*1.2,2.4*r,2.4*r);
  back();
  if(i%3===0&&i>0){
   hold();fade(.78*opening);
   rosesInInk[1](u+4,v+3,14,13);back();
  }
 }
back();
}
export {foliage,roses};
