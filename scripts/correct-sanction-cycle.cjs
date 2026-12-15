// Parameters are workflow inputs, never a tracked player-specific correction.
const {execFileSync}=require('node:child_process'),{writeFileSync,mkdtempSync,rmSync}=require('node:fs'),{tmpdir}=require('node:os'),{join}=require('node:path');
const team=process.env.TEAM_ID,player=process.env.PLAYER_ID,baseline=process.env.BASELINE,date=process.env.CONFIRMED_THROUGH;
if(!/^\d+$/.test(team)||!/^\d+$/.test(player)||!/^\d{1,2}$/.test(baseline)||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date)throw Error('Parámetros inválidos');
if(!require('../teams.json').some(t=>t.id===team))throw Error('Equipo desconocido');
const folder=mkdtempSync(join(tmpdir(),'private-cycle-'));
const run=args=>execFileSync('pnpm',['exec','wrangler','d1',...args],{encoding:'utf8',maxBuffer:10e6});
try{
 // Additive schema; keep the federation records unchanged.
 run(['execute','villalbilla-visits','--remote','--yes','--file','official-sanctions-schema.sql','--json']);
 const file=join(folder,'adjustment.sql');
 writeFileSync(file,`INSERT INTO sanction_cycle_corrections(season,team_id,player_id,season_yellow_baseline,confirmed_through,updated_at) VALUES('22','${team}','${player}',${Number(baseline)},'${date}','${new Date().toISOString()}') ON CONFLICT(season,team_id,player_id) DO UPDATE SET season_yellow_baseline=excluded.season_yellow_baseline,confirmed_through=excluded.confirmed_through,updated_at=excluded.updated_at;`);
 run(['execute','villalbilla-visits','--remote','--yes','--file',file,'--json']);
 const result=JSON.parse(run(['execute','villalbilla-visits','--remote','--yes','--command',`SELECT COUNT(*) AS verified FROM sanction_cycle_corrections WHERE season='22' AND team_id='${team}' AND player_id='${player}' AND season_yellow_baseline=${Number(baseline)} AND confirmed_through='${date}'`,'--json']));
 if(result[0]?.results?.[0]?.verified!==1)throw Error('Corrección no verificada');
 console.log('Corrección privada guardada y verificada. Las resoluciones originales se conservan.');
}finally{rmSync(folder,{recursive:true,force:true})}
