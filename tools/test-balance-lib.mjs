import {Race} from '../src/shared/sim.js';
const R=Math.random;
export function trial(D,acc,q,kickFrom,N=60){let wins=0,avg=0;
 for(let s=1;s<=N;s++){const r=new Race({distance:D,seed:s*13+7,entrants:[{human:true}]});let last=-1,pend=null,st=0;
  while(!r.done){r.step(); if(!st&&r.t>1.5){st=1;r.steer(0,1);r.steer(0,1)}
   if(pend!==null&&r.t>=pend){r.tap(0);pend=null}
   const k=Math.floor(r.t/1.2); if(r.t>0&&k!==last){last=k; const kick=r.horses[0].p>kickFrom*D; if(kick||R()<q) pend=k*1.2+0.6+(R()<acc?(R()-.5)*0.2:0.3);}}
  if(r.horses[0].place===1)wins++;avg+=r.horses[0].place;}
 return [wins,(avg/N).toFixed(2)];}
