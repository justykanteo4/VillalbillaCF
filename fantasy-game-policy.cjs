const {madridDay,weekKey,dayLabel}=require('./fantasy-market-policy.cjs');
const key=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim().split(/\s+/).sort().join(' ');
const keeper=p=>/portero|guardameta/i.test(p.position||'');
function nextMonth(value){const d=new Date(value),day=d.getUTCDate();d.setUTCDate(1);d.setUTCMonth(d.getUTCMonth()+1);const last=new Date(Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,0)).getUTCDate();d.setUTCDate(Math.min(day,last));return d.getTime()}
function coachScore(s){return (s.win?2:s.draw?1:0)-(s.yellow>0?1:0)-(s.red>0?3:0)}
function playerScore(player,points){
 // Cada fila de jugadores procede de la convocatoria del acta cerrada.
 const result=player.win?points.win:player.draw?points.draw:points.loss;
 if(!player.played)return result;
 return result+(player.goals||0)*points.goal+(player.cleanSheet?points.cleanSheet:0)
  +(player.ownGoals||0)*points.ownGoal+(player.secondYellow?points.secondYellow:0)
  +(!player.secondYellow?(player.yellow||0)*points.yellow:0)+(player.directRed||0)*points.red;
}
const SALARY_DEFAULTS={mode:'ranking-v2',baseCents:25,rangeCents:130,voteWeight:60,extraTeamCents:15,extraTeamCapCents:45,maxCents:200};
function salaryBreakdown(p,settings,votes,maxVotes=0){if(settings.baseCents===null)return null;if(settings.mode!=='ranking-v2'){const amount=Math.round(settings.baseCents+(votes||0)*(settings.voteCents||0)+(p.wins||0)*(settings.winCents||0)+(p.draws||0)*(settings.drawCents||0)+Math.max(0,p.teamIds.length-1)*(settings.extraTeamCents||0));return {salaryCents:Math.max(0,Math.min(200,amount)),maxCents:200}}const voteRatio=maxVotes>0?Math.min(1,Math.max(0,(votes||0)/maxVotes)):0,performance=p.played>0?Math.min(1,Math.max(0,((p.wins||0)+.5*(p.draws||0))/p.played)):0,voteBonus=Math.round(settings.rangeCents*settings.voteWeight/100*voteRatio),resultBonus=Math.round(settings.rangeCents*(100-settings.voteWeight)/100*performance),teamBonus=Math.min(settings.extraTeamCapCents,Math.max(0,p.teamIds.length-1)*settings.extraTeamCents),raw=settings.baseCents+voteBonus+resultBonus+teamBonus;return {salaryCents:Math.max(0,Math.min(200,raw)),baseCents:settings.baseCents,voteCents:voteBonus,resultCents:resultBonus,teamCents:teamBonus,voteRatio,performance,topVotes:maxVotes>0&&votes===maxVotes,maxCents:200}}
function salary(p,settings,votes,maxVotes=0){return salaryBreakdown(p,settings,votes,maxVotes)?.salaryCents??null}
function lowSquad(players,owned,count,random=Math.random){const free=players.filter(p=>!p.top&&!owned.has(p.id)).sort((a,b)=>a.price-b.price||a.id.localeCompare(b.id)),k=free.filter(keeper);if(count>free.length||count>0&&!k.length)throw Object.assign(Error('No quedan suficientes jugadores de valor bajo y porteros libres. No se ha cobrado ni elegido entrenador.'),{status:409});const pool=free.slice(0,Math.max(count,Math.ceil(free.length*.65)));const shuffled=list=>list.map(p=>({p,n:random()})).sort((a,b)=>a.n-b.n).map(v=>v.p);const chosen=count?[shuffled(k.slice(0,Math.max(1,Math.ceil(k.length*.65))))[0]]:[];for(const p of shuffled(pool))if(chosen.length<count&&!keeper(p)&&!chosen.some(v=>v.id===p.id))chosen.push(p);for(const p of free)if(chosen.length<count&&!keeper(p)&&!chosen.some(v=>v.id===p.id))chosen.push(p);if(chosen.length!==count)throw Object.assign(Error('No quedan suficientes jugadores de campo de valor bajo.'),{status:409});return chosen}
function deadline(week){const monday=week*7-3,friday=Date.parse(dayLabel(monday+4)+'T22:59:59.999Z'); // Corrige CET/CEST con la hora civil de Madrid.
 let end=friday;const hour=Number(new Intl.DateTimeFormat('es',{timeZone:'Europe/Madrid',hour:'2-digit',hourCycle:'h23'}).format(new Date(friday)));if(hour===0)end-=3600000;
 return end}
module.exports={key,keeper,nextMonth,coachScore,playerScore,salary,salaryBreakdown,SALARY_DEFAULTS,lowSquad,deadline,madridDay,weekKey,dayLabel};
