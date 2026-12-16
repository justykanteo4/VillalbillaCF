// Clear a completed yellow cycle only when a closed match report confirms absence.
export async function clearCompletedYellowCycles(warnings,records,fixtures,loadReport){
 const played=m=>Number.isInteger(m.homeScore)&&Number.isInteger(m.awayScore);
 const kept=[];
 for(const warning of warnings){
  if(warning.yellowCards<5){continue}
  const cards=records.filter(r=>r.teamId===warning.teamId&&r.playerId===warning.playerId&&r.role==='player').sort((a,b)=>a.round-b.round);
  let count=0,threshold=null;
  for(const card of cards){
   if(/^acumulaci[oó]n/i.test(card.reason||'')){count=0;threshold=null}
   else if(/^amonestaci[oó]n/i.test(card.reason||'')){count++;if(count===5)threshold=card}
  }
  if(!threshold){kept.push(warning);continue}
  const next=fixtures.filter(m=>played(m)&&Number(m.round)>threshold.round).sort((a,b)=>a.round-b.round)[0];
  if(!next){kept.push(warning);continue}
  try{
   const report=await loadReport(next);
   const side=report?.homeId===warning.teamId?'local':report?.awayId===warning.teamId?'visitante':null;
   const roster=side&&report?.minutesSource?.['jugadores_equipo_'+side];
   const complete=report?.closed===true&&Array.isArray(roster)&&roster.some(p=>p.codjugador&&p.codjugador!=='-1');
   if(complete&&!roster.some(p=>String(p.codjugador)===String(warning.playerId))){
    const later=cards.filter(r=>r.round>next.round&&/^amonestaci[oó]n/i.test(r.reason||'')).length;
    if(later>=5)kept.push({...warning,yellowCards:later});
    continue;
   }
  }catch{}
  kept.push(warning);
 }
 return kept;
}
