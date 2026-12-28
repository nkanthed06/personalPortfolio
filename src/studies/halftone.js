import {back,blue,blush,clip01,ctx,fog,gold,hold,ink,ivory,leaf,maroon,min,navy,plum,rgb,rose,round,silk,sky,useContext,verm} from './shared.js';
// Thresholds in the same phase and order as the koi. The two passes use
// phase offsets so an ink's color and its coverage can vary independently.
function makeScreen(){
 let m=[[0]];
 while(m.length<8){
  const n=m.length;
  m=Array.from({length:n*2},(_,y)=>Array.from({length:n*2},(_,x)=>
   4*m[y%n][x%n]+[[0,2],[3,1]][y<n?0:1][x<n?0:1]));
 }
 const bayer=Float32Array.from(m.flat(),v=>(v+.5)/64);
 const palette=[ink,maroon,verm,gold,ivory,navy,blue,sky,fog,silk,plum,rose,blush,leaf].map(rgb);
 // Each pigment can shade into its neighbors. This keeps skin, blossoms, blue
 // water and neutral gray in separate ramps instead of adding random new hues.
 const ramps=[[0,1,2,3,4],[5,6,7,8,9],[0,10,11,12,9],[0,13,8,4],[0,8],[1,3],[5,8],[5,13],[1,10],[6,8],[7,9],[2,4],[0,3],[0,5],[3,8],[1,8],[4,9],[11,4],[12,4],[13,3]];
 const segments=[];
 for(const ramp of ramps)for(let j=1;j<ramp.length;j++){
  const a=ramp[j-1],b=ramp[j],[r,g,v]=palette[a],[x,y,z]=palette[b];
  const dr=x-r,dg=y-g,db=z-v;
  segments.push({a,b,r,g,v,dr,dg,db,scale:1/(dr*dr+1.18*dg*dg+db*db)});
 }
 // Three shades between each pair of inks keep the dithering fine.
 const STEPS=4,shades=[];
 for(const s of segments){
  s.first=shades.length;
  for(let i=0;i<=STEPS;i++)shades.push([s.r+s.dr*i/STEPS,s.g+s.dg*i/STEPS,s.v+s.db*i/STEPS].map(round));
 }
 const map=new Uint32Array(65536);
 const alpha=new Float32Array(65536);
 for(let i=0;i<65536;i++){
  const r=((i>>11)<<3)+4,g=((i>>5&63)<<2)+2,b=(i&31)*8+4;
  let best=Infinity;
  for(const s of segments){
   const x=r-s.r,y=g-s.g,z=b-s.v;
   const k=clip01((x*s.dr+1.18*y*s.dg+z*s.db)*s.scale);
   const d=(x-s.dr*k)**2+1.18*(y-s.dg*k)**2+(z-s.db*k)**2;
   if(d<best){best=d;map[i]=(s.first<<8)|round(k*255)}
  }
  const dark=1-(.24*r+.61*g+.15*b)/255;
  alpha[i]=min(1.3,1.05+dark); // Solid shapes stay solid; only soft edges break up.
 }
 // Every written pixel has one exact shade and full coverage, or is empty.
 return function print(c,w,h){
  const im=c.getImageData(0,0,w,h),buf=im.data;
  for(let y=0,i=0;y<h;y++)for(let x=0;x<w;x++,i+=4){
   if(buf[i+3]===0)continue;
   const v=(buf[i]>>3)<<11|(buf[i+1]>>2)<<5|buf[i+2]>>3;
   const b=map[v];
   if(buf[i+3]*alpha[v]<=255*bayer[(y&7)*8+(x&7)]){buf[i+3]=0;continue}
   const col=shades[(b>>8)+min(STEPS,(b&255)/255*STEPS+bayer[((y+3)&7)*8+((x+5)&7)]|0)];
   buf[i]=col[0];buf[i+1]=col[1];buf[i+2]=col[2];buf[i+3]=255;
  }
  c.putImageData(im,0,0);
 };
}
const printScreen=makeScreen();
function renderStudy(canvas,draw,seconds){
 const {width:w,height:h}=canvas;
 useContext(canvas.getContext('2d',{willReadFrequently:true}));
 ctx.clearRect(0,0,w,h);
 hold();ctx.scale(w/360,h/300);
 ctx.lineJoin=ctx.lineCap='round';
 draw(seconds);
 back();printScreen(ctx,w,h);
}
export {printScreen,renderStudy};
