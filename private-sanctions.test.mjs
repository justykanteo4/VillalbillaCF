import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {handlePrivateSanctions,currentYellowWarnings} from './private-sanctions-service.mjs';import {syncOfficialGroup,scheduledOfficialSanctions,groupKey,sourceGroups} from './server/official-source.mjs';
const team={id:'680163',competition:'26737706',group:'26737710',gameType:'1'},now=new Date(Date.now()-3600000).toISOString();
const records=[{teamId:'680163',teamName:'VILLALBILLA C.F.',playerId:'25212087',name:'JUGADOR DE PRUEBA',round:8,date:'2026-11-01',role:'player',reason:'Doble Amonestación (1 partido)',duration:{count:1,unit:'matches',text:'Doble Amonestación (1 partido)'}},{teamId:'1111',teamName:'RIVAL',playerId:'p2',name:'RIVAL DE PRUEBA',round:8,date:'2026-11-01',role:'player',reason:'Acumulación (1 partido)',duration:{count:1,unit:'matches',text:'Acumulación (1 partido)'}}];
function env(t){const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('./official-sanctions-schema.sql','utf8'));t.after(()=>sql.close());const prepare=(q,args=[])=>({bind:(...v)=>prepare(q,v),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:async()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});sql.prepare('INSERT INTO official_sanction_groups VALUES(?,?,?,?,?,?,NULL,?)').run(groupKey(team),team.competition,team.group,JSON.stringify(records),now,Date.parse(now),'[]');return {VISITS_DB:{prepare},RFFM_SESSION:'session-fixture',sql}}
const req=(query='')=>new Request('https://club.test/api/private/sanctions?team=680163'+query),fixtures=[{id:'8',homeId:'680163',awayId:'1111',round:8,homeScore:0,awayScore:1,date:'2026-11-01'},{id:'9',homeId:'1111',awayId:'680163',round:9,homeScore:null,awayScore:null,date:'2026-11-08'}],deps={authorize:async()=> 'coach',getFixtures:async()=>fixtures,getYellowWarnings:async rows=>rows,sync:async()=>({ok:true})};
test('las resoluciones privadas exigen sesión y autorización antes de leer la base de datos',async t=>{const e=env(t);assert.equal((await handlePrivateSanctions(req(),e)).status,401);let reads=0;const response=await handlePrivateSanctions(req(),e,null,{...deps,authorize:async()=>{throw Object.assign(Error('Sin permiso'),{status:403})},read:async()=>{reads++;return null}});assert.equal(response.status,403);assert.equal(reads,0)});
test('la respuesta privada incluye acumulaciones, dorsal y rival sin publicar secretos ni usar caché pública',async t=>{const e=env(t),r=await handlePrivateSanctions(req('&scope=team'),e,null,deps),d=await r.json();assert.equal(r.headers.get('Cache-Control'),'no-store');assert.equal(d.pending[0].pendingMatches,1);assert.equal(d.pending[0].number,'4');assert.equal(d.opponentDismissals[0].name,'RIVAL DE PRUEBA');assert.equal(d.updatedAt,now);assert.equal(d.source,'official');assert(!JSON.stringify(d).includes('session-fixture'))});
test('al cumplirse el partido desaparece la suspensión estimada; una consulta sin conexión conserva la copia y avisa',async t=>{const e=env(t);const played=fixtures.map(f=>f.round===9?{...f,homeScore:1,awayScore:0}:f);const done=await (await handlePrivateSanctions(req(),e,null,{...deps,getFixtures:async()=>played})).json();assert.equal(done.pending.length,0);const offline=await (await handlePrivateSanctions(req(),e,null,{...deps,getFixtures:async()=>{throw Error('offline')}})).json();assert.equal(offline.calendarComplete,false);assert.equal(offline.allTeamsDataComplete,false);assert.equal(offline.pending.length,0)});
test('una sesión caducada nunca borra la última resolución ni cambia su fecha por una consulta fallida',async t=>{const e=env(t),before=e.sql.prepare('SELECT records_json,checked_at FROM official_sanction_groups').get();const result=await syncOfficialGroup(e,team,{fetcher:async()=>new Response('<form name="NLogin"></form>',{headers:{'Content-Type':'text/html; charset=utf-8'}})});assert.equal(result.ok,false);const after=e.sql.prepare('SELECT records_json,checked_at,last_error FROM official_sanction_groups').get();assert.equal(after.records_json,before.records_json);assert.equal(after.checked_at,before.checked_at);assert.equal(after.last_error,'OFFICIAL_AUTH');const d=await (await handlePrivateSanctions(req(),e,null,deps)).json();assert.equal(d.error,true);assert.equal(d.pending.length,1);assert.equal(d.sourceStatus,'stale')});
test('no tener conexión configurada o resoluciones descargadas no equivale a ausencia de sancionados',async t=>{const e=env(t);e.sql.exec('DELETE FROM official_sanction_groups');e.RFFM_SESSION=null;const d=await (await handlePrivateSanctions(req(),e,null,deps)).json();assert.equal(d.sourceAvailable,false);assert.equal(d.error,true);assert.equal(d.sourceStatus,'not-configured')});
test('la sincronización reconoce la temporada y grupo oficiales y mantiene las últimas cifras si llega otro grupo',async t=>{const e=env(t),html=`<form name="BuscaNFG_SAN"><script>Sch_Cod_Temporada.value=22;Sch_Competicion.value="26737706";Sch_Grupo.value='999';</script>`;const result=await syncOfficialGroup(e,team,{fetcher:async()=>new Response(html,{headers:{'Content-Type':'text/html; charset=utf-8'}})});assert.equal(result.ok,false);assert.equal(result.error,'OFFICIAL_CONTEXT');assert.equal(JSON.parse(e.sql.prepare('SELECT records_json FROM official_sanction_groups').get().records_json).length,2)});
test('el cron no consulta la intranet sin sesión y nunca muestra esa sesión en los datos',async t=>{const e=env(t);e.RFFM_SESSION=null;await scheduledOfficialSanctions(e,{fetcher:async()=>assert.fail('No consultar sin sesión')});assert.equal(e.sql.prepare('SELECT last_touch FROM official_sanctions_sync').get().last_touch,0)});
test('una sesión nueva se valida en el cron y libera el bloqueo temporal sin exponer la cookie',async t=>{const e=env(t);e.sql.prepare('UPDATE official_sanctions_sync SET blocked_until=?').run(Date.now()+999999);let calls=0;await scheduledOfficialSanctions(e,{fetcher:async(url,options)=>{calls++;const q=new URL(url).searchParams;assert.equal(options.headers.Cookie,'session-fixture');return new Response(`<form name="BuscaNFG_SAN"><script>Sch_Cod_Temporada.value=22;Sch_Competicion.value="${q.get('Sch_Competicion')}";Sch_Grupo.value='${q.get('Sch_Grupo')}';</script>`,{headers:{'Content-Type':'text/html; charset=utf-8'}})}});assert.equal(calls,1);const state=e.sql.prepare('SELECT blocked_until,lease_until,fingerprint FROM official_sanctions_sync').get();assert.equal(state.blocked_until,0);assert.equal(state.lease_until,0);assert.match(state.fingerprint,/^[a-f0-9]{64}$/);assert.equal(e.sql.prepare('SELECT COUNT(*) n FROM official_sanction_groups').get().n,2)});

test('el mantenimiento de sesión no confunde una pantalla de acceso con una consulta válida ni borra resoluciones',async t=>{const e=env(t),stamp=new Date().toISOString();for(const g of sourceGroups)e.sql.prepare('INSERT OR REPLACE INTO official_sanction_groups VALUES(?,?,?,?,?,?,NULL,?)').run(groupKey(g),g.competition,g.group,JSON.stringify(records),stamp,Date.now(),'[]');const fingerprint=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(e.RFFM_SESSION))),b=>b.toString(16).padStart(2,'0')).join('');e.sql.prepare('UPDATE official_sanctions_sync SET fingerprint=?,last_touch=?').run(fingerprint,Date.now()-700000);let calls=0;await scheduledOfficialSanctions(e,{fetcher:async()=>{calls++;return new Response('<form name="NLogin"></form>',{headers:{'Content-Type':'text/html; charset=utf-8'}})}});assert.equal(calls,1);assert(e.sql.prepare('SELECT blocked_until FROM official_sanctions_sync').get().blocked_until>Date.now());assert.equal(e.sql.prepare('SELECT last_error FROM official_sanction_groups LIMIT 1').get().last_error,'OFFICIAL_AUTH');assert.equal(JSON.parse(e.sql.prepare('SELECT records_json FROM official_sanction_groups LIMIT 1').get().records_json).length,2)});

test('una consulta normal devuelve las nuevas amarillas al renovar una resolución antigua',async t=>{
 const e=env(t),old=new Date(Date.now()-7200000).toISOString();
 e.sql.prepare('UPDATE official_sanction_groups SET checked_at=?,attempted_at=?').run(old,Date.now()-7200000);
 const warnings=Array.from({length:5},(_,i)=>({...records[0],round:i+1,reason:'Amonestación',duration:null}));
 let calls=0;
 const response=await handlePrivateSanctions(req('&scope=team'),e,null,{...deps,sync:async()=>{
  calls++;
  e.sql.prepare('UPDATE official_sanction_groups SET records_json=?,checked_at=?,attempted_at=?,last_error=NULL')
   .run(JSON.stringify(warnings),new Date().toISOString(),Date.now());
 }});
 const data=await response.json();
 assert.equal(calls,1);
 assert.equal(data.yellowWarnings[0].yellowCards,5);
 assert.equal(data.sourceStatus,'ready');
 assert.equal(data.error,false);
});

test('sesión caducada mantiene la copia fechada y explica el fallo; evita reintentos inmediatos',async t=>{
 const e=env(t),old=new Date(Date.now()-7200000).toISOString();
 e.sql.prepare("UPDATE official_sanction_groups SET checked_at=?,attempted_at=?,last_error='OFFICIAL_AUTH'").run(old,Date.now());
 let calls=0;
 const options={...deps,sync:async()=>{calls++}};
 const data=await (await handlePrivateSanctions(req(),e,null,options)).json();
 assert.equal(data.sourceError,'OFFICIAL_AUTH');
 assert.equal(data.updatedAt,old);
 assert.equal(data.error,true);
 assert.equal(calls,0);
 await handlePrivateSanctions(req('&refresh=1'),e,null,options);
 assert.equal(calls,1);
});

 test('el total de la ficha se actualiza sin convertirlo en ciclo ni inventar suspensiones',async()=>{
 const warning={playerId:'test-current',teamId:'680163',yellowCards:4};
 const [result]=await currentYellowWarnings([warning],{force:true,load:async()=>({available:true,yellow:5,scope:'team',updatedAt:'2026-12-15T20:00:00Z'})});
 assert.equal(result.seasonYellowCards,5);assert.equal(result.yellowCards,4);
 const [failed]=await currentYellowWarnings([{...warning,playerId:'test-failed'}],{force:true,load:async()=>{throw Error('offline')}});
 assert.equal(failed.seasonYellowUnavailable,true);assert.equal(failed.seasonYellowCards,undefined);assert.equal(failed.yellowCards,4);
 });

test('una corrección cumplida conserva las cinco amarillas y retira el aviso antiguo; vuelve a avisar con cuatro nuevas',async t=>{
 const {correctedWarningCandidates,correctedPending}=await import('./sanction-cycle-corrections.mjs');
 const player={...records[0],playerId:'sample-cycle',reason:'Amonestación',duration:null};
 const old=Array.from({length:4},(_,i)=>({...player,round:i+1,date:'2026-11-01'}));
 const correction={season:'22',team_id:'680163',player_id:'sample-cycle',season_yellow_baseline:5,confirmed_through:'2026-12-15'};
 const candidates=correctedWarningCandidates(old,'680163',[],[correction]);
 for(const total of [5,6,8])assert.deepEqual(await currentYellowWarnings(candidates,{force:true,load:async()=>({available:true,yellow:total,scope:'team'})}),[]);
 const [next]=await currentYellowWarnings(candidates,{force:true,load:async()=>({available:true,yellow:9,scope:'team'})});
 assert.equal(next.yellowCards,4);assert.equal(next.seasonYellowCards,9);assert.equal(next.cycleSource,'coach-confirmed');
 const oldBan={...player,reason:'Acumulación',date:'2026-12-01'};
 const newBan={...oldBan,date:'2026-12-20'};
 const otherBan={...oldBan,reason:'Doble Amonestación'};
 assert.deepEqual(correctedPending([oldBan,newBan,otherBan],[correction]),[newBan,otherBan]);
 assert.equal(correctedWarningCandidates([...old,newBan],'680163',[newBan],[correction]).length,0);
 const e=env(t);
 e.sql.prepare('UPDATE official_sanction_groups SET records_json=?').run(JSON.stringify(old));
 e.sql.prepare('INSERT INTO sanction_cycle_corrections VALUES(?,?,?,?,?,?,?)').run('22','680163','sample-cycle',5,'2026-12-15',new Date().toISOString(),'coach-confirmed');
 const data=await (await handlePrivateSanctions(req(),e,null,{...deps,getYellowWarnings:rows=>currentYellowWarnings(rows,{force:true,load:async()=>({available:true,yellow:5,scope:'team'})})})).json();
 assert.deepEqual(data.yellowWarnings,[]);assert.deepEqual(data.pending,[]);
 assert.equal(JSON.parse(e.sql.prepare('SELECT records_json FROM official_sanction_groups').get().records_json).length,4);
});

test('un ciclo de cinco se limpia únicamente con acta cerrada y ausencia confirmada',async()=>{
 const {clearCompletedYellowCycles}=await import('./yellow-cycle-visibility.mjs');
 const warning={teamId:'1',playerId:'7',yellowCards:5};
 const cards=Array.from({length:5},(_,i)=>({...warning,role:'player',round:i+1,reason:'Amonestación'}));
 const fixtures=[{round:6,homeScore:1,awayScore:0}];
 const report={homeId:'1',awayId:'2',closed:true,minutesSource:{jugadores_equipo_local:[{codjugador:'8'}]}};
 assert.deepEqual(await clearCompletedYellowCycles([warning],cards,fixtures,async()=>report),[]);
 assert.deepEqual(await clearCompletedYellowCycles([warning],cards,fixtures,async()=>({...report,closed:false})),[warning]);
 assert.deepEqual(await clearCompletedYellowCycles([warning],cards,fixtures,async()=>({...report,minutesSource:{jugadores_equipo_local:[{codjugador:'7'}]}})),[warning]);
 assert.deepEqual(await clearCompletedYellowCycles([warning],cards,fixtures,async()=>{throw Error('offline')}),[warning]);
});
