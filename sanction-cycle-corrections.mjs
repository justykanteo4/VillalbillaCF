import official from './official-sanctions.cjs';
const isAccumulation=item=>/^acumulaci[oó]n/i.test(item.reason||'');
export const coveredByCorrection=(item,corrections)=>corrections.some(c=>String(item.playerId)===c.player_id&&String(item.teamId)===c.team_id&&item.date&&item.date<=c.confirmed_through);
export function correctedPending(items,corrections){return items.filter(item=>!isAccumulation(item)||!coveredByCorrection(item,corrections))}
export function correctedWarningCandidates(records,teamId,pending,corrections){
 // A later official accumulation supersedes the manual baseline, never a new suspension.
 const applicable=corrections.filter(c=>!records.some(r=>r.playerId===c.player_id&&r.teamId===c.team_id&&isAccumulation(r)&&r.date>c.confirmed_through));
 const subsequent=records.filter(r=>!coveredByCorrection(r,applicable));
 const warnings=official.officialWarnings(subsequent,teamId,pending);
 for(const c of applicable){
  if(pending.some(r=>r.playerId===c.player_id&&r.teamId===c.team_id))continue;
  const previous=records.find(r=>r.playerId===c.player_id&&r.teamId===c.team_id&&r.role==='player');
  if(!previous)continue;
  const existing=warnings.find(r=>r.playerId===c.player_id);
  if(existing)existing.cycleBaseline=c.season_yellow_baseline;
  else warnings.push({...previous,yellowCards:0,cycleBaseline:c.season_yellow_baseline});
 }
 return warnings;
}
