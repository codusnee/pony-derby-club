import {createClub} from '../server/club.js';
let T=1e6; const club=createClub({dataDir:'./.test-data',now:()=>T,secret:'s3'});
const ids=[0,1,2].map(()=>club.account());
let v=club.act(ids[0],'create',{stake:20,distance:1200,name:'민지'}); const code=v.room.code; console.log('code',code);
club.act(ids[1],'join',{code:code.toLowerCase(),name:'준호'}); club.act(ids[2],'join',{code,name:'<b>서연'});
for(const id of ids) v=club.act(id,'ready');
console.log('phase',v.room.phase,'gates',v.room.players.map(p=>p.name+':'+p.gate).join(','),'coins',ids.map(i=>club.state.wallets[i].coins));
let n=0; while(v.room.phase==='run'){T+=100;n++; if(n%9===0)club.act(ids[n%3],'tap'); if(n===40) club.act(ids[1],'steer',{dir:1}); v=club.act(ids[0],'state');}
console.log('done after',n/10,'s');
console.log(JSON.stringify(v.room.result));
console.log('coins',ids.map(i=>club.state.wallets[i].coins), 'sum', ids.reduce((a,i)=>a+club.state.wallets[i].coins,0));
// predict
let c=club.act(ids[0],'card',{distance:1000}); console.log('odds',c.card.odds.join(' '));
let p=club.act(ids[0],'predict',{seed:c.card.seed,pick:0,stake:10}); console.log(p.prediction, p.coins);
// solo
let s=club.act(ids[1],'solo',{distance:1000}); while(s.room.phase==='run'){T+=200; s=club.act(ids[1],'state')} console.log('solo', s.room.result.payout, s.coins);
// receipt restore
const rec=s.receipt; const club2=createClub({dataDir:'./.test-data2',now:()=>T,secret:'s3'}); const id2=club2.account(null,rec); console.log('restored',id2===ids[1], club2.state.wallets[id2]);
const bad=rec.replace(/\.(\d+)\./,'.9999.'); console.log('forged ok?', club2.account(null,bad)===bad.split('.')[0]);
