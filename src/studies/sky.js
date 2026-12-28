import {at,back,brush,ctx,dot,fade,fog,gold,hold,ivory,linear,maroon,navy,noise,oval,random,silk,sin,tint,verm,wash} from './shared.js';
function sunDisc(x,y,r){
 hold();
 fade(.93);
 dot(x,y,r,linear(y-r,y+r,maroon,verm,'#ea5923','#ec7d31',gold));
 ctx.clip(oval(x,y,r,r,null));
 for(let j=0;j<43;j++){
  const dy=(noise(j*47)*2-1)*r;
  oval(x+r*(noise(j)-.5),y+dy,noise(j+94)*r*1.5,.18+noise(j+843)*.52,
    tint(j%3?ivory:maroon,.12+.2*noise(88+j)));
 }
 back();
}
// Broken bands of mist disperse into ordered transparent dots at the edges.
function vapor(x,y,w,h,seed,c=silk,power=.76){
 const rng=random(seed*76131);
 hold();fade(power);
 for(let i=0;i<21;i++){
  const u=rng()-.5;
  wash(x+w*u,y+h*(rng()-.49),w*(.085+rng()*.48),h*(.11+rng()*.52),i%5?c:fog,.24+rng()*.55,-.016+.032*rng());
 }
 back();
}
function flight(x,y,s,t){
 at(x,y,0,s);
 const a=6*sin(t*4.86),b=4*sin(t*4.86-1.14);
 brush([[-13,-2-a,.03],[-7,-3-b*.62,1.06],[-1,0,1],[5,-4-b*.68,.91],[11,-3-a,.03]],navy);
 dot(0,0,1.08,navy);back();
}
export {flight,sunDisc,vapor};
