// OPR worked out from an event's own official scores (shared/forecast.js eventOprOf).
import { eventOprOf, withEventOpr, predictMatch, powerOf } from '../functions/shared/forecast.js';
// fake event: 12 teams with true power, random pairings
const truth = {}; const T=[]; for (let i=1;i<=12;i++){T.push(i*100); truth[i*100]={auto:5+i*2, dc:10+i*4, eg:i%3*5};}
let seed=7; const rnd=()=>{seed=(seed*16807)%2147483647; return seed/2147483647;};
const list=[];
for (let q=1;q<=30;q++){ const s=[...T].sort(()=>rnd()-0.5); const red=s.slice(0,2), blue=s.slice(2,4);
  const side=(a)=>{const auto=a.reduce((x,n)=>x+truth[n].auto,0)+Math.round(rnd()*6-3); const tel=a.reduce((x,n)=>x+truth[n].dc,0)+Math.round(rnd()*10-5); const eg=a.reduce((x,n)=>x+truth[n].eg,0); return {auto, teleop:tel, endgame:eg, foul: q%5?0:10};};
  const r=side(red), b=side(blue);
  list.push({label:`Q${q}`, level:'qual', red, blue, score:{red:r.auto+r.teleop+r.endgame+r.foul, blue:b.auto+b.teleop+b.endgame+b.foul, parts:{red:r, blue:b}}});
}
const o=eventOprOf(list);
let ok=0, bad=0; const t=(c,m)=>{ if(c) ok++; else {bad++; console.log('FAIL',m);} };
for (const n of T){ const tr=truth[n].auto+truth[n].dc+truth[n].eg; t(Math.abs(o[n].tot-tr)<12, `${n} ${o[n].tot} vs ${tr}`); t(Math.abs(o[n].tot-(o[n].auto+o[n].dc+o[n].eg))<0.5,'parts add up '+n); }
t(o[1200].tot > o[100].tot, 'order');
const idx = withEventOpr(null, list, 'EV');
t(powerOf(idx[500],'EV')?.from==='event','event power');
const p = predictMatch({red:[1200,1100], blue:[100,200]}, idx, {event:'EV', list});
t(p && p.redWin>0.9, 'strong red favored '+p?.redWin);
t(p.sure!=='rough','not rough');
// FTCScout newer data wins
const idx2 = withEventOpr({500:{opr:40, ev:{EV:{tot:99,n:50}}}}, list, 'EV');
t(idx2[500].ev.EV.tot===99,'keeps ftcscout newer');
const idx3 = withEventOpr({500:{opr:40, ev:{}}}, list, 'EV');
t(idx3[500].opr===40 && idx3[500].ev.EV.own,'keeps season opr, adds event');
t(Object.keys(eventOprOf([])).length===0,'empty');
// no parts
const np = list.map(m=>({...m, score:{red:m.score.red, blue:m.score.blue}}));
const o2=eventOprOf(np); t(o2[100].auto===null && o2[100].tot!=null,'no parts');
// playoffs ignored
t(Object.keys(eventOprOf(list.map(m=>({...m, level:'playoff'})))).length===0,'playoffs skipped');
console.log(`${ok} passed, ${bad} failed`);
if (bad) process.exit(1);
