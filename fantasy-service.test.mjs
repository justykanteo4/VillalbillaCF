import {test} from 'node:test';import assert from 'node:assert/strict';import {DatabaseSync} from 'node:sqlite';import {readFileSync} from 'node:fs';import {handleFantasy as realFantasy} from './fantasy-service.mjs';import {leagueStandings} from './fantasy-game.mjs';import config from './fantasy-config.cjs';import policy from './fantasy-leagues.cjs';import catalog from './fantasy-players.json' with {type:'json'};
const handleFantasy=(r,e,d={})=>realFantasy(r,e,{getTeams:async()=>['680163'],adminAuthorize:d.authorize|| (async()=>{throw Object.assign(Error('No admin'),{status:403})}),...d});
const base='https://club.test/api/fantasy',owner={authorize:async()=> 'owner-uid'},other={authorize:async()=> 'second-uid'};
const request=(path,body)=>new Request(base+path,{method:body?'POST':'GET',...(body?{body:JSON.stringify(body)}:{})});
async function fixtureLeague(e,uid,value){const id=crypto.randomUUID(),teamId=value.teamId||value.pool?.teamId||'680163',settings=value.mode==='custom'?value.settings:policy.classicSettings;await e.CHAT_DB.batch([e.CHAT_DB.prepare('INSERT INTO fantasy_leagues VALUES(?,?,?,?,?,?,?,?,?,?)').bind(id,uid,value.requestId,'fixture',value.name,value.mode,JSON.stringify({type:'club'}),JSON.stringify(settings),crypto.randomUUID().replace(/[^A-HJ-NP-Z2-9]/g,'').padEnd(8,'A').slice(0,8),Date.parse('2026-11-13T12:00:00Z')),e.CHAT_DB.prepare('INSERT INTO fantasy_league_groups VALUES(?,?)').bind(id,teamId),e.CHAT_DB.prepare('INSERT INTO fantasy_members VALUES(?,?,?,?)').bind(id,uid,value.nickname,Date.parse('2026-11-13T12:00:00Z'))]);return (await handleFantasy(request('/leagues/'+id),e,{authorize:async()=>uid})).json()};
const classic=(id='request-0001')=>({requestId:id,mode:'classic',name:'Liga Aficionado',nickname:'Creador',pool:{type:'team',teamId:'680163'}});
function env(t){const sql=new DatabaseSync(':memory:');sql.exec(readFileSync('fantasy-schema.sql','utf8'));sql.exec(readFileSync('social-schema.sql','utf8'));sql.exec(readFileSync('fantasy-club-schema.sql','utf8'));sql.exec(readFileSync('fantasy-actas-schema.sql','utf8'));sql.exec(readFileSync('fantasy-access-schema.sql','utf8'));sql.exec(readFileSync('fantasy-game-schema.sql','utf8'));sql.exec(readFileSync('fantasy-lineup-lock-schema.sql','utf8'));sql.exec(readFileSync('fantasy-rewards-schema.sql','utf8'));sql.exec(readFileSync('fantasy-auction-schema.sql','utf8'));sql.exec(readFileSync('fantasy-sales-schema.sql','utf8'));sql.exec(readFileSync('fantasy-resale-schema.sql','utf8'));sql.exec(readFileSync('fantasy-clause-schema.sql','utf8'));sql.exec(readFileSync('fantasy-manager-listings-schema.sql','utf8'));sql.exec(readFileSync('fantasy-player-positions-schema.sql','utf8'));sql.exec(readFileSync('fantasy-stat-corrections-schema.sql','utf8'));sql.exec(readFileSync('fantasy-league-admin-history-schema.sql','utf8'));sql.exec(readFileSync('fantasy-point-history-schema.sql','utf8'));sql.exec(readFileSync('fantasy-league-lifecycle-schema.sql','utf8'));sql.exec(readFileSync('fantasy-player-blocks-schema.sql','utf8'));sql.exec(readFileSync('fantasy-market-window-schema.sql','utf8'));sql.exec(readFileSync('fantasy-market-slot-schema.sql','utf8'));sql.exec(readFileSync('fantasy-team-photo-privacy-schema.sql','utf8'));sql.exec(readFileSync('fantasy-special-rounds-schema.sql','utf8'));sql.prepare('UPDATE fantasy_economy_policy SET settings_json=?').run(JSON.stringify({weeklyIncomeCents:200,fromWeek:0,prizesFromWeek:2967}));sql.prepare('UPDATE fantasy_salary_policy SET settings_json=?,revision=0').run(JSON.stringify({baseCents:null,voteCents:0,winCents:0,drawCents:0,extraTeamCents:0}));sql.exec("DROP TRIGGER IF EXISTS fantasy_roster_min;DROP TRIGGER IF EXISTS fantasy_roster_max;CREATE TRIGGER IF NOT EXISTS legacy_fixture_manager AFTER INSERT ON fantasy_members BEGIN INSERT OR IGNORE INTO fantasy_managers VALUES(NEW.league_id,NEW.uid,'legacy-fixture',1,1,1,1);END;");sql.exec('UPDATE fantasy_access_settings SET disabled=0');t.after(()=>sql.close());const prepare=(q,args=[])=>({bind:(...v)=>prepare(q,v),first:async()=>sql.prepare(q).get(...args),all:async()=>({results:sql.prepare(q).all(...args)}),run:()=>({meta:{changes:Number(sql.prepare(q).run(...args).changes)}})});return {sql,env:{CHAT_DB:{prepare,batch:async statements=>{sql.exec('BEGIN');try{const rows=[];for(const s of statements)rows.push(s.run());sql.exec('COMMIT');return rows}catch(e){sql.exec('ROLLBACK');throw e}}}}}}
test('every Fantasy route requires authentication, and private preview is not cached',async()=>{assert.equal((await handleFantasy(request('/preview'),{})).status,401);for(const path of ['/leagues','/join','/leagues/fake/players'])assert.equal((await handleFantasy(request(path),{},{authorize:async()=>{throw Object.assign(Error('Solo admin'),{status:403})}})).status,403);const r=await handleFantasy(request('/preview'),{},owner);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.deepEqual((await r.json()).rules.points,config.rules.points);assert.equal(await handleFantasy(new Request('https://club.test/api/news'),{}),null)});
test('price criteria reward goals and wins; top players cost more, scope excludes other teams and data uncertainty is visible',()=>{const prices=policy.pricePlayers([{id:'a',name:'Top',goals:10,wins:7,played:9,cleanSheets:0,red:0},{id:'b',name:'Base',goals:0,wins:0,played:0,cleanSheets:0,red:0}]);assert(prices[0].price>prices[1].price);assert(prices[0].top);assert(prices.every(p=>p.price>=7.02&&p.price<=60.84));const team=catalog.teams.find(t=>t.id==='680163'),rows=policy.playersForPool(catalog,{type:'team',teamId:team.id});assert(rows.length>=11);assert(rows.every(p=>p.teams.every(t=>t.id===team.id)));assert(rows.some(p=>p.top));assert(rows.every(p=>typeof p.partial==='boolean'))});
test('the 80 percent increase is preserved instead of reducing prices to fit the starting budget',()=>{const c={teams:[{id:'team',category:'Juvenil',players:Array.from({length:11},(_,i)=>({id:String(i),name:'Jugador '+i,goals:30,wins:30,played:30,cleanSheets:0,red:0,partial:false}))}]},p=policy.playersForPool(c,{type:'team',teamId:'team'});assert(p.reduce((n,v)=>n+v.price,0)>40);assert(p.every(p=>p.price>=7.02))});
test('admin prices persist across admins and league scopes, reset restores automatic and stale edits cannot overwrite',async t=>{const {env:e,sql}=env(t),id=catalog.teams.find(t=>t.id==='680163').players[0].id;const get=async()=> (await(await handleFantasy(request('/admin/players?team=680163'),e,owner)).json()).players.find(p=>p.id===id);const initial=await get();assert.equal(initial.priceRevision,0);const edit={playerId:id,price:18.5,revision:0};let r=await handleFantasy(request('/admin/prices',edit),e,owner);assert.equal(r.status,200);assert.equal((await r.json()).revision,1);const current=await get();assert.equal(current.price,18.5);assert.equal(current.automaticPrice,initial.price);assert.equal(current.manualPrice,true);const global=await(await handleFantasy(request('/admin/players'),e,other)).json();assert.equal(global.players.find(p=>p.id===id).price,18.5);assert(!JSON.stringify(global).includes('owner-uid'));assert.equal((await handleFantasy(request('/admin/prices',{...edit,price:20}),e,other)).status,409);const league=await fixtureLeague(e,'owner-uid',classic());assert(league.league);const players=await(await handleFantasy(request('/leagues/'+league.league.id+'/players'),e,owner)).json();assert.equal(players.players.find(p=>p.id===id).price,18.5);r=await handleFantasy(request('/admin/prices',{...edit,price:22,revision:1}),e,other);assert.equal(r.status,200);assert.equal(sql.prepare('SELECT changed_by FROM fantasy_player_cents WHERE player_id=?').get(id).changed_by,'second-uid');r=await handleFantasy(request('/admin/prices',{...edit,price:null,revision:2}),e,owner);assert.equal(r.status,200);const reset=await get();assert.equal(reset.price,initial.price);assert.equal(reset.manualPrice,false);assert.equal(reset.priceRevision,3);assert.equal((await handleFantasy(request('/admin/prices',edit),e,other)).status,409)});
test('price settings reject invalid values, unknown players, stale revisions, foreign origins and nonadmins',async t=>{const {env:e,sql}=env(t),id=catalog.teams[0].players[0].id;for(const price of [0,-1,235,1.255,'5',undefined]){const r=await handleFantasy(request('/admin/prices',{playerId:id,price,revision:0}),e,owner);assert.equal(r.status,400)}assert.equal((await handleFantasy(request('/admin/prices',{playerId:'missing',price:5,revision:0}),e,owner)).status,404);assert.equal((await handleFantasy(request('/admin/prices',{playerId:id,price:5,revision:8}),e,owner)).status,409);for(const path of ['/admin/players','/admin/prices'])assert.equal((await handleFantasy(request(path,path.endsWith('prices')?{playerId:id,price:5,revision:0}:undefined),e,{authorize:async()=>{throw Object.assign(Error('Solo administrador'),{status:403})}})).status,403);const foreign=new Request(base+'/admin/prices',{method:'POST',headers:{Origin:'https://evil.test'},body:JSON.stringify({playerId:id,price:5,revision:0})});assert.equal((await handleFantasy(foreign,e,owner)).status,403);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_player_prices').get().n,0)});
test('weekly allowance follows Madrid Monday including DST, accumulates offline and never credits a future join',()=>{const settings={budget:40};const start=Date.parse('2026-03-27T12:00:00Z');assert.equal(policy.weeklyBudget(settings,start,Date.parse('2026-03-29T21:59:59Z')).balance,40);assert.equal(policy.weeklyBudget(settings,start,Date.parse('2026-03-29T22:00:00Z')).balance,42);assert.equal(policy.weeklyBudget(settings,start,Date.parse('2026-04-12T22:00:00Z')).balance,46);assert.equal(policy.weeklyBudget(settings,start,start-1000).creditedWeeks,0);const autumn=Date.parse('2026-10-23T12:00:00Z');assert.equal(policy.weeklyBudget(settings,autumn,Date.parse('2026-10-25T22:59:59Z')).balance,40);assert.equal(policy.weeklyBudget(settings,autumn,Date.parse('2026-10-25T23:00:00Z')).balance,42)});
test('each member receives weekly funds from joining; repeated reads and rejoining cannot duplicate or reset them',async t=>{const {env:e,sql}=env(t),start=Date.parse('2026-11-06T12:00:00Z'),later=Date.parse('2026-11-15T23:00:00Z'),opts={...owner,clock:()=>start};const d=await(await handleFantasy(request('/team-league',{teamId:'680163',nickname:'Jugador'}),e,opts)).json();assert.equal(d.league.finance.balance,52);const read=async uid=>(await(await handleFantasy(request('/leagues/'+d.league.id),e,{authorize:async()=>uid,clock:()=>later})).json()).league;assert.equal((await read('owner-uid')).finance.balance,56);assert.equal((await read('owner-uid')).finance.balance,56);const guest={...other,clock:()=>later};await handleFantasy(request('/join',{code:d.league.code,nickname:'Nuevo'}),e,guest);assert.equal((await read('second-uid')).finance.balance,52);await handleFantasy(request('/join',{code:d.league.code,nickname:'Nuevo'}),e,guest);assert.equal(sql.prepare('SELECT joined_at FROM fantasy_members WHERE uid=?').get('second-uid').joined_at,later);const list=await(await handleFantasy(request('/leagues'),e,{...owner,clock:()=>later})).json();assert.equal(list.leagues[0].finance.balance,56);sql.prepare('UPDATE fantasy_leagues SET settings_json=json_set(settings_json,\'$.budget\',100)').run();assert.equal((await read('owner-uid')).finance.initial,52)});
const marketBody=(listing,suffix='market-buy-0001',catalogVersion=catalog.version+'-actas-30-v2')=>({listingId:listing.listingId,price:listing.price,revision:listing.priceRevision,catalogVersion,requestId:suffix});
async function marketFixture(t,{classicMode=false}={}){const {env:e,sql}=env(t);let now=Date.parse('2026-11-13T12:00:00Z');const call=(uid,path,value)=>handleFantasy(request(path,value),e,{authorize:async()=>uid,clock:()=>now});const value=classicMode?classic('market-classic'):({...classic('market-custom'),mode:'custom',settings:{...policy.classicSettings,budget:200,transfers:10}});const created=await fixtureLeague(e,'owner',value);assert(created.league);const id=created.league.id,prefix='/leagues/'+id;const snapshot=async uid=>{const r=await call(uid,prefix+'/market');assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json()};return{e,sql,id,prefix,call,snapshot,created,advance:days=>now+=days*86400000,setTime:v=>now=Date.parse(v),join:uid=>call(uid,'/join',{code:created.league.code,nickname:'Equipo '+uid})}}
test('leagues are restricted to approved teammates, market covers the club, and a code or forged team cannot bypass membership',async t=>{const {env:e,sql}=env(t),teamsByUid={'owner-uid':['680163'],'second-uid':['10659267']},depsFor=uid=>({authorize:async()=>uid,getTeams:async(r,target)=>teamsByUid[target]||[]});const created=await fixtureLeague(e,'owner-uid',classic('cohort-league'));assert.equal(created.league.teamId,'680163');assert.equal(created.league.pool.type,'club');const id=created.league.id;const all=await(await handleFantasy(request('/leagues/'+id+'/players'),e,depsFor('owner-uid'))).json();assert(all.players.length>100);assert(all.players.some(p=>!p.teams.some(t=>t.id==='680163')));assert.equal((await handleFantasy(request('/team-league',{teamId:'10659267',nickname:'Intruso',role:'admin'}),e,depsFor('owner-uid'))).status,403);assert.equal((await handleFantasy(request('/join',{code:created.league.code,nickname:'Intruso',teamId:'680163'}),e,depsFor('second-uid'))).status,403);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,1);teamsByUid['second-uid']=['680163'];assert.equal((await handleFantasy(request('/join',{code:created.league.code,nickname:'Compañero'}),e,depsFor('second-uid'))).status,200);teamsByUid['second-uid']=['10659267'];assert.equal((await handleFantasy(request('/leagues/'+id+'/market'),e,depsFor('second-uid'))).status,403);assert.deepEqual((await(await handleFantasy(request('/leagues'),e,depsFor('second-uid'))).json()).leagues,[])});
test('automatic prices include both increases without compounding, and live player and goalkeeper voting affects valuation',async t=>{const basePlayer={id:'base',name:'Base',goals:0,wins:0,played:0,cleanSheets:0,red:0},top={...basePlayer,id:'top',name:'Top',goals:20};const first=policy.pricePlayers([basePlayer,top]);assert.equal(first.find(p=>p.id==='base').price,7.02);assert.deepEqual(policy.pricePlayers([basePlayer,top]),first);const voted=policy.pricePlayers([{...basePlayer,votePoints:3},top]);assert(voted.find(p=>p.id==='base').price>7.02);const {env:e,sql}=env(t),d=await fixtureLeague(e,'owner-uid',classic()),path='/leagues/'+d.league.id+'/players',initial=(await(await handleFantasy(request(path),e,owner)).json()).players,p=initial.find(p=>p.position==='Portero');assert(p);for(const [category,points] of [['player',3],['goalkeeper',2]])sql.prepare('INSERT INTO social_ballots VALUES(?,?,?,?,?,?)').run('2026-27',category,'voter',points,p.id,1);const after=(await(await handleFantasy(request(path),e,owner)).json()).players.find(row=>row.id===p.id);assert.equal(after.votePoints,5);assert(after.price>p.price);const admin=(await(await handleFantasy(request('/admin/players?team='+p.teamId),e,owner)).json()).players.find(row=>row.id===p.id);assert.equal(admin.automaticPrice,after.price)});
test('migration raises prior manual values once and preserves cash, purchases and existing league groups',t=>{const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());sql.exec(readFileSync('fantasy-schema.sql','utf8'));sql.prepare('INSERT INTO fantasy_leagues VALUES(?,?,?,?,?,?,?,?,?,?)').run('league','owner','request-key','hash','Liga','classic',JSON.stringify({type:'team',teamId:'680163'}),JSON.stringify(policy.classicSettings),'ABCD2345',1);sql.prepare('INSERT INTO fantasy_members VALUES(?,?,?,?)').run('league','owner','Owner',1);sql.prepare('INSERT INTO fantasy_player_prices VALUES(?,?,?,?,?)').run('pid',7.5,1,1,'admin');sql.prepare('INSERT INTO fantasy_market_listings VALUES(?,?,?,?,?,NULL)').run('listing','league','pid',100,0);sql.prepare('INSERT INTO fantasy_trades VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('trade','league','owner',null,null,'pid',15,'request-trade',null,'listing',100,1,80,1,1);const before=sql.prepare('SELECT amount_units FROM fantasy_trades').get().amount_units;sql.exec(readFileSync('fantasy-club-schema.sql','utf8'));sql.exec(readFileSync('fantasy-club-schema.sql','utf8'));assert.equal(sql.prepare('SELECT price_tenths FROM fantasy_player_values').get().price_tenths,135);assert.equal(sql.prepare('SELECT delta_tenths FROM fantasy_wallet_values').get().delta_tenths,-75);assert.equal(sql.prepare('SELECT amount_units FROM fantasy_trades').get().amount_units,before);assert.equal(sql.prepare('SELECT team_id FROM fantasy_league_groups').get().team_id,'680163');assert.equal(sql.prepare('SELECT price_units FROM fantasy_roster').get().price_units,15)});
test('only an authenticated administrator opening Fantasy can trigger the already authorized fan-vote cleanup task',async t=>{const {env:e,sql}=env(t),original=globalThis.fetch;sql.exec(readFileSync('vote-cleanup-schema.sql','utf8'));sql.prepare('INSERT INTO vote_cleanup_tasks(id,season,created_at) VALUES(?,?,?)').run('fantasy-cleanup-test','2026-27',1);sql.prepare('INSERT INTO social_ballots VALUES(?,?,?,?,?,?)').run('2026-27','player','fan',3,'player-id',1);sql.prepare('INSERT INTO vote_cleanup_users(task_id,uid) VALUES(?,?)').run('fantasy-cleanup-test','fan');try{globalThis.fetch=async url=>url.includes('/clubAdmins?')?Response.json({documents:[]}):Response.json({fields:{email:{stringValue:'fan@fixture.test'},status:{stringValue:'unassigned'}}});assert.equal((await handleFantasy(request('/preview'),e,{authorize:async()=>{throw Object.assign(Error('No admin'),{status:403})}})).status,403);assert.equal(sql.prepare('SELECT COUNT(*) n FROM social_ballots').get().n,1);assert.equal((await handleFantasy(request('/preview'),e,owner)).status,200);assert.equal(sql.prepare('SELECT COUNT(*) n FROM social_ballots').get().n,0);assert.equal(sql.prepare('SELECT ballots_removed FROM vote_cleanup_users').get().ballots_removed,1)}finally{globalThis.fetch=original}});
test('manual league creation is closed by default; automatic team entry is idempotent, cannot forge membership and nonadmin players can play',async t=>{const {env:e,sql}=env(t),denied=async()=>{throw Object.assign(Error('No admin'),{status:403})},opts={authorize:async()=> 'player',adminAuthorize:denied};assert.equal((await handleFantasy(request('/leagues',classic()),e,opts)).status,403);const create=()=>handleFantasy(request('/team-league',{teamId:'680163',nickname:'Jugador'}),e,opts);const responses=await Promise.all([create(),create()]);for(const r of responses)assert.equal(r.status,200,JSON.stringify(await r.clone().json()));const d=await responses[0].json();assert.equal(d.league.settings.budget,52);assert.equal(d.league.finance.balance,52);assert.equal(d.league.isOwner,false);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_leagues').get().n,1);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,1);assert.equal((await handleFantasy(request('/leagues/'+d.league.id+'/market'),e,opts)).status,200);for(const path of ['/admin/players','/admin/prices'])assert.equal((await handleFantasy(request(path,path.endsWith('prices')?{price:1}:undefined),e,opts)).status,403);assert.equal((await handleFantasy(request('/team-league',{teamId:'680163',nickname:'Fan',role:'player'}),e,{...opts,getTeams:async()=>[]})).status,403);const preview=await(await handleFantasy(request('/preview'),e,{...opts,getTeams:async()=>[]})).json();assert.equal(preview.canPlay,false);assert.equal(preview.features.leagues,false)});
test('automatic league capacity is atomic and private responses do not expose account ids',async t=>{const {env:e,sql}=env(t),enter=uid=>handleFantasy(request('/team-league',{teamId:'680163',nickname:'Jugador '+uid}),e,{authorize:async()=>uid});let d=await(await enter('first')).json();sql.prepare("UPDATE fantasy_leagues SET settings_json=json_set(settings_json,'$.maxMembers',2)").run();const results=await Promise.all([enter('one'),enter('two')]);assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,2);assert(!JSON.stringify(d).includes('club-system'))});
test('only approved acta player ids and real staff names grant teams, not roster team claims or admin status alone',async()=>{const {teamsFromActas}=await import('./fantasy-teams.mjs'),index={players:[{playerId:'actual',teamIds:['680163']}],staff:[{key:'albares fernandez javier justo',teamIds:['680163']}]};assert.deepEqual(teamsFromActas({status:'approved',role:'player',playerIds:['actual'],teamIds:['fake']},index),['680163']);assert.deepEqual(teamsFromActas({status:'approved',role:'player',playerIds:['roster-only'],teamIds:['680163']},index),[]);assert.deepEqual(teamsFromActas({status:'approved',role:'trainer',name:'Justo Javier Albares Fernández'},index),['680163']);assert.deepEqual(teamsFromActas({status:'pending',role:'player',playerIds:['actual']},index),[]);assert.deepEqual(teamsFromActas({status:'approved',role:'fan',playerIds:['actual']},index),[]);assert.deepEqual(teamsFromActas({status:'admin',role:'trainer',name:'Administrador'},index,{isAdmin:true}),[])});
test('identity fetch reads only the signed-in account and ignores selected or claimed team ids',async()=>{const {fantasyTeamIds}=await import('./fantasy-teams.mjs'),directory=(await import('./fantasy-membership.json',{with:{type:'json'}})).default,person=directory.players[0],original=globalThis.fetch;try{globalThis.fetch=async(url,options)=>{assert(url.includes('/trainerProfiles/actual-user?'));assert.equal(options.cache,'no-store');return Response.json({fields:{status:{stringValue:'approved'},claim:{mapValue:{fields:{role:{stringValue:'player'},playerId:{stringValue:person.playerId},teamId:{stringValue:'forged-team'}}}}}})};assert.deepEqual(await fantasyTeamIds(new Request('https://club.test?team=forged',{headers:{Authorization:'Bearer user'}}),'actual-user'),person.teamIds)}finally{globalThis.fetch=original}});
test('30 percent migration happens once, exact cents survive purchases, previous expenses stay nominal and later leagues are not inflated again',t=>{const sql=new DatabaseSync(':memory:');t.after(()=>sql.close());for(const file of ['fantasy-schema.sql','fantasy-club-schema.sql'])sql.exec(readFileSync(file,'utf8'));sql.prepare('INSERT INTO fantasy_leagues VALUES(?,?,?,?,?,?,?,?,?,?)').run('old','owner','req','hash','Liga','classic',JSON.stringify({type:'team',teamId:'680163'}),JSON.stringify({...policy.classicSettings,budget:40}),'ABCD2345',1);sql.prepare('INSERT INTO fantasy_members VALUES(?,?,?,?)').run('old','owner','Owner',1);sql.prepare('UPDATE fantasy_wallet_values SET delta_tenths=-75').run();sql.prepare('INSERT INTO fantasy_player_values VALUES(?,?,?,?,?)').run('manual',75,1,1,'admin');const migration=readFileSync('fantasy-actas-schema.sql','utf8');sql.exec(migration);assert.equal(sql.prepare('SELECT price_cents FROM fantasy_player_cents').get().price_cents,975);assert.equal(sql.prepare('SELECT delta_cents FROM fantasy_wallet_cents').get().delta_cents,-750);assert.equal(JSON.parse(sql.prepare('SELECT settings_json FROM fantasy_leagues').get().settings_json).budget,52);sql.exec(migration);assert.equal(sql.prepare('SELECT price_cents FROM fantasy_player_cents').get().price_cents,975);assert.equal(JSON.parse(sql.prepare('SELECT settings_json FROM fantasy_leagues').get().settings_json).budget,52);sql.prepare('INSERT INTO fantasy_leagues VALUES(?,?,?,?,?,?,?,?,?,?)').run('new','other','newreq','hash','Nueva','classic','{}',JSON.stringify(policy.classicSettings),'WXYZ6789',2);sql.exec(migration);assert.equal(JSON.parse(sql.prepare('SELECT settings_json FROM fantasy_leagues WHERE id=?').get('new').settings_json).budget,52)});
test('administrator can close Fantasy globally; eligible players lose read and write access immediately, admins retain access and data survives',async t=>{const {env:e,sql}=env(t),denied=async()=>{throw Object.assign(Error('No admin'),{status:403})},player={authorize:async()=> 'player',adminAuthorize:denied},admin={authorize:async()=> 'owner-uid'},entry=await(await handleFantasy(request('/team-league',{teamId:'680163',nickname:'Jugador'}),e,player)).json(),id=entry.league.id;
 const before=sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n;let access=await(await handleFantasy(request('/admin/access'),e,admin)).json();assert.equal(access.disabled,false);
 assert.equal((await handleFantasy(request('/admin/access',{disabled:true,revision:access.revision}),e,player)).status,403);
 const closed=await handleFantasy(request('/admin/access',{disabled:true,revision:access.revision}),e,admin);assert.equal(closed.status,200);access=await closed.json();assert.equal(access.disabled,true);
 for(const [path,value] of [['/leagues'],['/leagues/'+id],['/leagues/'+id+'/players'],['/leagues/'+id+'/market'],['/leagues/'+id+'/roster'],['/join',{code:entry.league.code,nickname:'Jugador'}],['/team-league',{teamId:'680163',nickname:'Jugador'}],['/leagues/'+id+'/buy',{}],['/leagues/'+id+'/offers',{}],['/leagues/'+id+'/offers/offer/accept',{}]])assert.equal((await handleFantasy(request(path,value),e,player)).status,403,path);
 const preview=await(await handleFantasy(request('/preview'),e,player)).json();assert.equal(preview.disabled,true);assert.equal(preview.canPlay,false);assert.equal(preview.isAdmin,false);
 assert.equal((await handleFantasy(request('/admin/players'),e,admin)).status,200);assert.equal((await handleFantasy(request('/preview'),e,admin)).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,before);
 assert.equal((await handleFantasy(request('/admin/access',{disabled:false,revision:access.revision}),e,admin)).status,200);
 assert.equal((await handleFantasy(request('/leagues/'+id+'/market'),e,player)).status,200);
});
test('access setting is closed by default, migration is idempotent, stale admins, forged flags and foreign origins cannot change it',async t=>{const {env:e,sql}=env(t);sql.exec('DELETE FROM fantasy_access_settings');sql.exec(readFileSync('fantasy-access-schema.sql','utf8'));sql.exec(readFileSync('fantasy-game-schema.sql','utf8'));sql.exec(readFileSync('fantasy-rewards-schema.sql','utf8'));sql.exec(readFileSync('fantasy-auction-schema.sql','utf8'));sql.exec(readFileSync('fantasy-sales-schema.sql','utf8'));sql.exec(readFileSync('fantasy-resale-schema.sql','utf8'));sql.exec(readFileSync('fantasy-clause-schema.sql','utf8'));sql.exec(readFileSync('fantasy-manager-listings-schema.sql','utf8'));sql.exec(readFileSync('fantasy-player-positions-schema.sql','utf8'));sql.prepare('UPDATE fantasy_economy_policy SET settings_json=?').run(JSON.stringify({weeklyIncomeCents:200,fromWeek:0,prizesFromWeek:2967}));sql.prepare('UPDATE fantasy_salary_policy SET settings_json=?,revision=0').run(JSON.stringify({baseCents:null,voteCents:0,winCents:0,drawCents:0,extraTeamCents:0}));sql.exec("DROP TRIGGER IF EXISTS fantasy_roster_min;DROP TRIGGER IF EXISTS fantasy_roster_max;CREATE TRIGGER IF NOT EXISTS legacy_fixture_manager AFTER INSERT ON fantasy_members BEGIN INSERT OR IGNORE INTO fantasy_managers VALUES(NEW.league_id,NEW.uid,'legacy-fixture',1,1,1,1);END;");assert.equal(sql.prepare('SELECT disabled FROM fantasy_access_settings').get().disabled,1);let r=await handleFantasy(request('/admin/access',{disabled:false,revision:0}),e,owner);assert.equal(r.status,200);sql.exec(readFileSync('fantasy-access-schema.sql','utf8'));sql.exec(readFileSync('fantasy-game-schema.sql','utf8'));sql.exec(readFileSync('fantasy-rewards-schema.sql','utf8'));sql.exec(readFileSync('fantasy-auction-schema.sql','utf8'));sql.exec(readFileSync('fantasy-sales-schema.sql','utf8'));sql.exec(readFileSync('fantasy-resale-schema.sql','utf8'));sql.exec(readFileSync('fantasy-clause-schema.sql','utf8'));sql.exec(readFileSync('fantasy-manager-listings-schema.sql','utf8'));sql.exec(readFileSync('fantasy-player-positions-schema.sql','utf8'));sql.prepare('UPDATE fantasy_economy_policy SET settings_json=?').run(JSON.stringify({weeklyIncomeCents:200,fromWeek:0,prizesFromWeek:2967}));sql.prepare('UPDATE fantasy_salary_policy SET settings_json=?,revision=0').run(JSON.stringify({baseCents:null,voteCents:0,winCents:0,drawCents:0,extraTeamCents:0}));sql.exec("DROP TRIGGER IF EXISTS fantasy_roster_min;DROP TRIGGER IF EXISTS fantasy_roster_max;CREATE TRIGGER IF NOT EXISTS legacy_fixture_manager AFTER INSERT ON fantasy_members BEGIN INSERT OR IGNORE INTO fantasy_managers VALUES(NEW.league_id,NEW.uid,'legacy-fixture',1,1,1,1);END;");assert.equal(sql.prepare('SELECT disabled FROM fantasy_access_settings').get().disabled,0);assert.equal((await handleFantasy(request('/admin/access',{disabled:true,revision:0}),e,other)).status,409);for(const disabled of [1,'false',null])assert.equal((await handleFantasy(request('/admin/access',{disabled,revision:1}),e,owner)).status,400);const foreign=new Request(base+'/admin/access',{method:'POST',headers:{Origin:'https://evil.test'},body:JSON.stringify({disabled:true,revision:1})});assert.equal((await handleFantasy(foreign,e,owner)).status,403);assert.equal((await handleFantasy(request('/admin/access'),e,{authorize:async()=> 'player',adminAuthorize:async()=>{throw Object.assign(Error('Solo admin'),{status:403})}})).status,403);assert.equal(sql.prepare('SELECT disabled FROM fantasy_access_settings').get().disabled,0)});
test('un compañero nuevo descubre la liga de Aficionado existente y entra sin duplicar ni reiniciar datos',async t=>{
 const {env:e,sql}=env(t),created=await fixtureLeague(e,'owner-uid',classic('legacy-official')),id=created.league.id;sql.prepare('INSERT INTO fantasy_official_leagues VALUES(?,?)').run('680163',id);sql.prepare('UPDATE fantasy_wallet_cents SET delta_cents=1234 WHERE uid=?').run('owner-uid');const joinedAt=sql.prepare('SELECT joined_at FROM fantasy_members WHERE uid=?').get('owner-uid').joined_at;
 const list=await(await handleFantasy(request('/leagues'),e,other)).json();assert.equal(list.leagues.length,0);assert.equal(list.availableLeagues.length,1);assert.equal(list.availableLeagues[0].id,id);assert.equal(list.availableLeagues[0].name,'Liga de Aficionado');assert(!JSON.stringify(list).includes('owner-uid'));assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,1);
 const body={teamId:'680163',leagueId:id,nickname:'Nuevo compañero'};for(let i=0;i<2;i++){const r=await handleFantasy(request('/team-league',body),e,other);assert.equal(r.status,200);assert.equal((await r.json()).league.id,id)}
 const after=await(await handleFantasy(request('/leagues'),e,other)).json();assert.deepEqual(after.leagues.map(l=>l.id),[id]);assert.deepEqual(after.availableLeagues,[]);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_leagues').get().n,1);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,2);assert.equal(sql.prepare('SELECT joined_at FROM fantasy_members WHERE uid=?').get('owner-uid').joined_at,joinedAt);assert.equal(sql.prepare('SELECT delta_cents FROM fantasy_wallet_cents WHERE uid=?').get('owner-uid').delta_cents,1234);
 const ownerList=await(await handleFantasy(request('/leagues'),e,owner)).json();assert.equal(ownerList.leagues[0].id,id);assert.deepEqual(ownerList.availableLeagues,[]);
});
test('descubrir una liga no permite saltar equipo, cierre administrativo o liga seleccionada',async t=>{
 const {env:e,sql}=env(t),created=await fixtureLeague(e,'owner-uid',classic('guarded-official')),id=created.league.id;sql.prepare('INSERT INTO fantasy_official_leagues VALUES(?,?)').run('680163',id);
 const wrong={...other,getTeams:async()=>['10659267']};const hidden=await(await handleFantasy(request('/leagues'),e,wrong)).json();assert(!hidden.availableLeagues.some(l=>l.teamId==='680163'||l.id===id));assert(hidden.availableLeagues.every(l=>l.teamId==='10659267'&&l.canStart===true));assert.equal((await handleFantasy(request('/team-league',{teamId:'680163',leagueId:id,nickname:'Intruso'}),e,wrong)).status,403);assert.equal((await handleFantasy(request('/team-league',{teamId:'680163',leagueId:'different-id',nickname:'Nuevo'}),e,other)).status,409);
 sql.exec('UPDATE fantasy_access_settings SET disabled=1');const nonAdmin={...other,adminAuthorize:async()=>{throw Object.assign(Error('No admin'),{status:403})}};assert.equal((await handleFantasy(request('/leagues'),e,nonAdmin)).status,403);assert.equal((await handleFantasy(request('/team-league',{teamId:'680163',leagueId:id,nickname:'Nuevo'}),e,nonAdmin)).status,403);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_members').get().n,1);
});
test('una liga disponible obsoleta no crea una liga sustituta',async t=>{const {env:e,sql}=env(t);assert.equal((await handleFantasy(request('/team-league',{teamId:'680163',leagueId:'missing-league',nickname:'Nuevo'}),e,other)).status,409);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_leagues').get().n,0)});
test('resumen de mercado exige pertenencia y equipo confirmado, no calcula precios ni publica ofertas pendientes',async t=>{
 const {env:e,sql}=env(t),created=await fixtureLeague(e,'owner-uid',classic('history-guard')),id=created.league.id,path='/leagues/'+id+'/market-history';let r=await handleFantasy(request(path),e,owner);assert.equal(r.status,200);assert.equal(r.headers.get('Cache-Control'),'no-store');assert.deepEqual((await r.json()).movements,[]);assert.equal((await handleFantasy(request(path),e,other)).status,404);assert.equal((await handleFantasy(request(path),e,{...owner,getTeams:async()=>['10659267']})).status,403);assert.equal((await handleFantasy(request(path,{}),e,owner)).status,405);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_trades').get().n,0);
});

test('only admins can remove and restore a user’s Fantasy access',async t=>{
 const {sql,env:e}=env(t);
 await fixtureLeague(e,'owner-uid',classic());
 const admin={authorize:async()=> 'admin-uid'};
 const nonAdmin={...other,adminAuthorize:async()=>{throw Object.assign(Error('No admin'),{status:403})}};
 const remove={uid:'owner-uid',excluded:true};
 assert.equal((await handleFantasy(request('/admin/users'),e,nonAdmin)).status,403);
 assert.equal((await handleFantasy(request('/admin/users',remove),e,nonAdmin)).status,403);
 assert.equal((await handleFantasy(request('/admin/users',{uid:'admin-uid',excluded:true}),e,admin)).status,400);
 assert.equal((await handleFantasy(request('/admin/users',remove),e,admin)).status,200);
 assert.equal((await handleFantasy(request('/admin/users',remove),e,admin)).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM fantasy_participant_teams WHERE uid=?').get('owner-uid').count,0);
 const list=await (await handleFantasy(request('/admin/users?q=Creador'),e,admin)).json();
 assert.equal(list.users[0].uid,'owner-uid');
 assert.equal(typeof list.users[0].excludedAt,'number');
 const preview=await (await handleFantasy(request('/preview'),e,owner)).json();
 assert.equal(preview.excluded,true);
 assert.equal(preview.canPlay,false);
 assert.equal((await handleFantasy(request('/leagues'),e,owner)).status,403);
 assert.equal((await handleFantasy(request('/admin/users',{...remove,excluded:false}),e,admin)).status,200);
 assert.equal((await handleFantasy(request('/leagues'),e,owner)).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) AS count FROM fantasy_members WHERE uid=?').get('owner-uid').count,1);
});


test('Rivales solo muestra plantillas de compañeros y prohíbe consultar otras ligas',async t=>{
 const {env:e,sql}=env(t);
 const created=await fixtureLeague(e,'owner-uid',classic('rivals-fixture'));
 const id=created.league.id;
 sql.prepare('INSERT INTO fantasy_members(league_id,uid,nickname,joined_at) VALUES(?,?,?,?)').run(id,'second-uid','Equipo rival',Date.parse('2026-11-13T12:00:00Z'));
 const playerId=catalog.teams[0].players[0].id;
 sql.prepare('INSERT INTO fantasy_roster(id,league_id,uid,player_id,acquired_at,price_units) VALUES(?,?,?,?,?,?)').run('rival-ownership',id,'second-uid',playerId,Date.parse('2026-11-13T12:00:00Z'),2);
 const response=await handleFantasy(request('/leagues/'+id+'/rivals'),e,owner);
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.rivals.length,1);
 assert.equal(data.rivals[0].name,'Equipo rival');
 assert.equal(data.rivals[0].players.length,1);
 assert.equal(data.rivals[0].players[0].ownershipId,'rival-ownership');
 assert.equal(data.rivals[0].players[0].mine,false);
 assert.equal(data.rivals[0].players[0].id,playerId);
 const second=await handleFantasy(request('/leagues/'+id+'/rivals'),e,other);
 assert.equal(second.status,200);
 assert.equal((await second.json()).rivals[0].name,'Creador');
 const intruder=await handleFantasy(request('/leagues/'+id+'/rivals'),e,{authorize:async()=> 'intruder-uid'});
 assert.equal(intruder.status,404);
 assert.equal((await handleFantasy(request('/leagues/'+id+'/rivals',{try:'edit'}),e,owner)).status,405);
});

test('cada usuario personaliza únicamente su nombre y foto pública de Fantasy',async t=>{
 const {env:e,sql}=env(t);
 const league=await fixtureLeague(e,'owner-uid',classic('team-profile-test'));
 const id=league.league.id;
 const photo='data:image/jpeg;base64,/9j/4AAQ';
 const post=(identity,payload)=>handleFantasy(request('/leagues/'+id+'/team-profile',payload),e,identity);
 assert.equal((await post(other,{name:'Intruso',photo})).status,404);
 assert.equal((await post(owner,{name:'A',photo})).status,400);
 assert.equal((await post(owner,{name:'Los Galácticos',photo})).status,200);
 const saved=await (await handleFantasy(request('/leagues/'+id+'/team-profile'),e,owner)).json();
 assert.equal(saved.teams[0].name,'Los Galácticos');
 assert.equal(saved.teams[0].photo,photo);
 assert.equal(saved.teams[0].me,true);
 assert.equal(sql.prepare('SELECT nickname FROM fantasy_members WHERE league_id=?').get(id).nickname,'Los Galácticos');
 assert.equal((await post(owner,{name:'Los Galácticos',photo:null})).status,200);
 const after=await (await handleFantasy(request('/leagues/'+id+'/team-profile'),e,owner)).json();
 assert.equal(after.teams[0].photo,null);
});

test('la foto comprimida cabe en la solicitud especial sin ampliar otros límites',async t=>{
 const {env:e}=env(t);
 const league=await fixtureLeague(e,'owner-uid',classic('photo-payload-001'));
 const id=league.league.id,photo='data:image/jpeg;base64,'+'A'.repeat(12000);
 const saved=await handleFantasy(request('/leagues/'+id+'/team-profile',{name:'Mi equipo',photo}),e,owner);
 assert.equal(saved.status,200,JSON.stringify(await saved.clone().json()));
 const ordinary=await handleFantasy(request('/team-league',{teamId:'680163',nickname:'Otro',blob:'x'.repeat(12000)}),e,other);
 assert.equal(ordinary.status,413);
});

test('el club activa ligas nuevas, los usuarios crean ligas independientes y al apagar se conservan',async t=>{
 const {env:e,sql}=env(t);
 const read=()=>handleFantasy(request('/admin/league-creation'),e,owner);
 const before=await read();assert.equal(before.status,200);
 const initial=await before.json();assert.equal(initial.enabled,false);
 const payload={teamId:'680163',name:'Los Galácticos',nickname:'Mi equipo',requestId:'league-request-001'};
 let reply=await handleFantasy(request('/leagues',payload),e,owner);
 assert.equal(reply.status,403,'creación desactivada al inicio');
 reply=await handleFantasy(request('/admin/league-creation',{enabled:true,revision:initial.revision}),e,{authorize:async()=> 'second-uid',adminAuthorize:async()=>{throw Object.assign(Error('No admin'),{status:403})}});
 assert.equal(reply.status,403,'solo el club puede activar');
 reply=await handleFantasy(request('/admin/league-creation',{enabled:true,revision:initial.revision}),e,owner);
 assert.equal(reply.status,200);
 assert.equal((await reply.json()).enabled,true);
 const list=await (await handleFantasy(request('/leagues'),e,owner)).json();
 assert.equal(list.creationEnabled,true);
 reply=await handleFantasy(request('/leagues',payload),e,owner);
 assert.equal(reply.status,201,await reply.clone().text());
 const created=(await reply.json()).league;
 assert.equal(created.name,'Los Galácticos');
 assert.equal(created.mode,'custom');
 assert.equal(created.teamId,'private-invitation');
 assert.equal(created.privateLeague,true);
 assert.equal(created.settings.maxMembers,15);
 const again=await (await handleFantasy(request('/leagues',payload),e,owner)).json();
 assert.equal(again.league.id,created.id,'idempotency prevents duplicate leagues');
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_leagues WHERE owner_uid=? AND request_id=?').get('owner-uid',payload.requestId).n,1);
 const switched=await (await read()).json();
 reply=await handleFantasy(request('/admin/league-creation',{enabled:false,revision:switched.revision}),e,owner);
 assert.equal(reply.status,200);
 assert.equal((await reply.json()).enabled,false);
 assert.equal((await handleFantasy(request('/leagues',{...payload,requestId:'league-request-002'}),e,owner)).status,403);
 const saved=await (await handleFantasy(request('/leagues/'+created.id),e,owner)).json();
 assert.equal(saved.league.name,'Los Galácticos','existing leagues keep working');
 assert.equal((await(await handleFantasy(request('/leagues'),e,owner)).json()).creationEnabled,false);
});

test('puntuaciones Fantasy: solo club, revisión concurrente y cambios en todas las ligas y nuevas',async t=>{
 const {env:e,sql}=env(t);
 const first=await fixtureLeague(e,'owner-uid',classic('points-legacy-a'));
 const second=await fixtureLeague(e,'second-uid',classic('points-legacy-b'));
 const prior=await (await handleFantasy(request('/admin/points'),e,owner)).json();
 assert.equal(prior.points.win,6);
 const denied=await handleFantasy(request('/admin/points'),e,{authorize:async()=> 'second-uid',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})}});
 assert.equal(denied.status,403);
 const points={win:8,draw:4,loss:0,goal:2,cleanSheet:3,mvp:2,yellow:-2,secondYellow:-4,red:-6,ownGoal:-3,captain:3};
 const invalid=await handleFantasy(request('/admin/points',{points:{...points,win:100},revision:prior.revision}),e,owner);
 assert.equal((await handleFantasy(request('/admin/points',{points:{...points,captain:6},revision:prior.revision}),e,owner)).status,400);
 assert.equal(invalid.status,400);
 const updated=await handleFantasy(request('/admin/points',{points,revision:prior.revision}),e,owner);
 assert.equal(updated.status,200,await updated.clone().text());
 const result=await updated.json();
 assert.equal(result.points.win,8);
 assert.equal(result.points.captain,3);
 assert.equal(result.points.idealXI,0);
 assert.equal((await handleFantasy(request('/admin/points',{points,revision:prior.revision}),e,owner)).status,409);
 const revisions=await handleFantasy(request('/admin/points/history'),e,owner);
 assert.equal(revisions.status,200);
 const history=(await revisions.json()).history;
 assert.equal(history.length,1);
 assert.equal(history[0].actor,'owner-uid');
 assert.equal(history[0].before.win,6);
 assert.equal(history[0].after.win,8);
 assert.equal(history[0].revision,prior.revision+1);
 const deniedHistory=await handleFantasy(request('/admin/points/history'),e,{authorize:async()=> 'second-uid',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})}});
 assert.equal(deniedHistory.status,403);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_point_history').get().n,1);

 for(const id of [first.league.id,second.league.id]){
  const actual=JSON.parse(sql.prepare('SELECT settings_json FROM fantasy_leagues WHERE id=?').get(id).settings_json);
  assert.equal(actual.points.goal,2);
  assert.equal(actual.points.win,8);
  assert.equal(actual.points.captain,3);
 }
 const join=await handleFantasy(request('/team-league',{teamId:'680163',nickname:'Nuevo'}),e,owner);
 assert.equal(join.status,200,await join.clone().text());
 const fresh=(await join.json()).league;
 assert.equal(fresh.settings.points.goal,2);
 assert.equal(fresh.settings.points.mvp,2);
});

test('admin Fantasy player statistics persist, recalculate and protect concurrent revisions',async t=>{
 const {env:e,sql}=env(t),admin={authorize:async()=> 'owner-uid',adminAuthorize:async()=> 'owner-uid'};
 const get=path=>handleFantasy(request(path),e,admin);
 const list=await get('/admin/player-stats');
 assert.equal(list.status,200);
 const matches=(await list.json()).matches;
 assert(matches.length>0,'Bundled sports must include closed matches');
 const match=matches.find(m=>m.players>0);
 assert(match,'Need a closed match with players');
 const path='/admin/player-stats?team='+match.teamId+'&match='+match.matchId;
 const detail=await get(path),record=(await detail.json()).match;
 assert.equal(detail.status,200);
 const selected=record.players[0];
 assert(selected,'Need a player');
 const initial=selected.stats;
 const stats={goals:initial.goals+1,assists:1,yellow:0,red:0,ownGoals:0,secondYellow:0};
 const payload={teamId:match.teamId,matchId:match.matchId,playerId:selected.id,revision:0,stats};
 const denied=await handleFantasy(request('/admin/player-stats',payload),e,{authorize:async()=> 'fan-uid',adminAuthorize:async()=>{throw Object.assign(Error('Solo club'),{status:403})}});
 assert.equal(denied.status,403);
 const updated=await handleFantasy(request('/admin/player-stats',payload),e,admin);
 assert.equal(updated.status,200,JSON.stringify(await updated.clone().json()));
 assert.equal((await updated.json()).revision,1);
 assert.equal((await handleFantasy(request('/admin/player-stats',payload),e,admin)).status,409);
 const after=(await (await get(path)).json()).match.players.find(p=>p.id===selected.id);
 assert.equal(after.stats.goals,stats.goals);
 assert.equal(after.stats.assists,1);
 assert.equal(after.revision,1);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_stat_correction_history').get().n,1);
 assert.equal(sql.prepare('SELECT actor_uid FROM fantasy_stat_correction_history').get().actor_uid,'owner-uid');
 const {sports}=await import('./fantasy-game.mjs');
 const edited=(await sports(e.CHAT_DB)).matches.find(m=>m.id===match.matchId&&m.teamId===match.teamId).players.find(p=>p.id===selected.id);
 assert.equal(edited.goals,stats.goals);
 assert.equal(edited.assists,1);
});

test('Club renames custom league and changes capacity without changing players, members or money',async t=>{
 const {env:e,sql}=env(t);
 const created=await fixtureLeague(e,'owner-uid',{requestId:'manage-league-2026',mode:'custom',name:'Liga de pruebas',nickname:'Propietario',teamId:'680163',settings:{...policy.classicSettings,maxMembers:5}});
 const id=created.league.id,path='/admin/leagues/'+id+'/settings';
 const initial=await handleFantasy(request(path),e,owner);
 assert.equal(initial.status,200);
 const settings=await initial.json();
 assert.equal(settings.name,'Liga de pruebas');assert.equal(settings.maxMembers,5);assert.equal(settings.memberCount,1);
 const edited=await handleFantasy(request(path,{name:'Liga Villalbilla 2027',maxMembers:7,expectedName:settings.name,expectedMaxMembers:5}),e,owner);
 assert.equal(edited.status,200,JSON.stringify(await edited.clone().json()));
 assert.equal((await edited.json()).maxMembers,7);
 const row=sql.prepare('SELECT name,settings_json FROM fantasy_leagues WHERE id=?').get(id);
 assert.equal(row.name,'Liga Villalbilla 2027');assert.equal(JSON.parse(row.settings_json).maxMembers,7);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(id).n,1);
 const audit=sql.prepare('SELECT actor_uid,before_json,after_json FROM fantasy_league_admin_events WHERE league_id=?').get(id);
 assert.equal(audit.actor_uid,'owner-uid');
 assert.deepEqual(JSON.parse(audit.before_json),{name:'Liga de pruebas',maxMembers:5});
 assert.deepEqual(JSON.parse(audit.after_json),{name:'Liga Villalbilla 2027',maxMembers:7});
 const history=await handleFantasy(request('/admin/leagues/history?league='+id),e,owner);
 assert.equal(history.status,200);
 assert.equal((await history.json()).events.length,1);

 assert.equal((await handleFantasy(request(path,{name:'Cambio antiguo',maxMembers:6,expectedName:settings.name,expectedMaxMembers:5}),e,owner)).status,409);
 for(const maxMembers of [0,1,16,2.5,'8'])assert.equal((await handleFantasy(request(path,{name:'Otra liga',maxMembers,expectedName:row.name,expectedMaxMembers:7}),e,owner)).status,400);
 const forbidden={authorize:async()=> 'member-uid',adminAuthorize:async()=>{throw Object.assign(Error('Forbidden'),{status:403})}};
 assert.equal((await handleFantasy(request(path),e,forbidden)).status,403);
 assert.equal((await handleFantasy(request(path,{name:'No permitido',maxMembers:7,expectedName:row.name,expectedMaxMembers:7}),e,forbidden)).status,403);
 assert.equal((await handleFantasy(request('/admin/leagues/history?league='+id),e,forbidden)).status,403);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_league_admin_events WHERE league_id=?').get(id).n,1);

});
test('Club cannot shrink below enrolled member count and can adjust classic capacity',async t=>{
 const {env:e,sql}=env(t);
 const custom=await fixtureLeague(e,'owner-uid',{requestId:'size-league-2026',mode:'custom',name:'Liga de ensayo',nickname:'Dueño',teamId:'680163',settings:{...policy.classicSettings,maxMembers:5}});
 const id=custom.league.id;
 sql.prepare('INSERT INTO fantasy_members VALUES(?,?,?,?)').run(id,'friend','Amigo',Date.parse('2026-11-13T12:00:00Z'));
 const path='/admin/leagues/'+id+'/settings';
 assert.equal((await handleFantasy(request(path,{name:'Liga reducida',maxMembers:1,expectedName:'Liga de ensayo',expectedMaxMembers:5}),e,owner)).status,400);
 const classicLeague=await fixtureLeague(e,'owner-uid',classic('classic-manage-2026'));
 const classicPath='/admin/leagues/'+classicLeague.league.id+'/settings';
 const original=await (await handleFantasy(request(classicPath),e,owner)).json();
 assert.equal((await handleFantasy(request(classicPath,{name:original.name,maxMembers:31,expectedName:original.name,expectedMaxMembers:15}),e,owner)).status,400);
 const updated=await handleFantasy(request(classicPath,{name:original.name,maxMembers:18,expectedName:original.name,expectedMaxMembers:15}),e,owner);
 assert.equal(updated.status,200);assert.equal((await updated.json()).maxMembers,18);
 assert.equal(JSON.parse(sql.prepare('SELECT settings_json FROM fantasy_leagues WHERE id=?').get(classicLeague.league.id).settings_json).maxMembers,18);
});

test('Club duplicates only league configuration into a new independent competition',async t=>{
 const {env:e,sql}=env(t);
 const src=await fixtureLeague(e,'owner-uid',{requestId:'copy-src-2026',mode:'custom',name:'Original Villalbilla',nickname:'Creador',teamId:'680163',settings:{...policy.classicSettings,budget:175,maxMembers:7,transfers:4}});
 const original=sql.prepare('SELECT id,settings_json FROM fantasy_leagues WHERE id=?').get(src.league.id);
 const payload={name:'Copia Villalbilla',nickname:'Club',requestId:'copy-request-0001'};
 const path='/admin/leagues/'+src.league.id+'/duplicate';
 const forbidden={authorize:async()=> 'fan-uid',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})}};
 assert.equal((await handleFantasy(request(path,payload),e,forbidden)).status,403);
 const created=await handleFantasy(request(path,payload),e,owner);
 assert.equal(created.status,201,await created.clone().text());
 const result=await created.json();
 assert.equal(result.onlyConfiguration,true);
 assert.notEqual(result.id,original.id);
 const duplicate=sql.prepare('SELECT id,owner_uid,name,mode,settings_json,code FROM fantasy_leagues WHERE id=?').get(result.id);
 assert.equal(duplicate.owner_uid,'owner-uid');
 assert.equal(duplicate.name,'Copia Villalbilla');
 assert.equal(duplicate.mode,'custom');
 assert.equal(duplicate.settings_json,original.settings_json);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(result.id).n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_roster WHERE league_id=?').get(result.id).n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_trades WHERE league_id=?').get(result.id).n,0);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(original.id).n,1);
 assert.equal((await handleFantasy(request(path,payload),e,owner)).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_leagues').get().n,2);
 const invalid={...payload,requestId:'copy-request-0002',name:'<script>bad</script>'};
 assert.equal((await handleFantasy(request(path,invalid),e,owner)).status,400);
 assert.equal((await handleFantasy(request(path,{...payload,requestId:'copy-request-0003',name:'Nueva liga'}),e,forbidden)).status,403);
});

test('Club activity lists scoring and league changes without exposing them to other users',async t=>{
 const {env:e,sql}=env(t),now=Date.parse('2026-11-18T12:00:00Z');
 sql.prepare('INSERT INTO fantasy_league_admin_events(id,league_id,actor_uid,kind,before_json,after_json,created_at) VALUES(?,?,?,?,?,?,?)').run('ev-1','league-1','club-admin','settings',JSON.stringify({name:'Antigua',maxMembers:5}),JSON.stringify({name:'Nueva',maxMembers:6}),now);
 sql.prepare('INSERT INTO fantasy_point_history(id,revision,actor_uid,before_json,after_json,created_at) VALUES(?,?,?,?,?,?)').run('ev-2',123,'club-admin',JSON.stringify({win:6}),JSON.stringify({win:7}),now+10);
 const result=await handleFantasy(request('/admin/activity'),e,owner);
 assert.equal(result.status,200);
 const activity=(await result.json()).events;
 assert.deepEqual(activity.map(x=>x.type),['scoring','league']);
 assert.equal(activity[1].summary,'Nueva');
 assert.equal(activity[0].actor,'club-admin');
 const denied={authorize:async()=> 'other',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})}};
 assert.equal((await handleFantasy(request('/admin/activity'),e,denied)).status,403);
 assert.equal((await handleFantasy(request('/admin/activity',{any:true}),e,owner)).status,405);
});

test('Club exports league settings without personal data, participant identities or invite codes',async t=>{
 const {env:e}=env(t);
 const created=await fixtureLeague(e,'owner-uid',{requestId:'export-2026',mode:'custom',name:'Liga exportada',nickname:'Nombre privado',teamId:'680163',settings:{...policy.classicSettings,maxMembers:8}});
 const path='/admin/leagues/'+created.league.id+'/export';
 const response=await handleFantasy(request(path),e,owner);
 assert.equal(response.status,200);
 const data=await response.json();
 assert.equal(data.format,'villalbilla-fantasy-league-settings-v1');
 assert.equal(data.league.name,'Liga exportada');
 assert.equal(data.league.memberCount,1);
 assert.equal(data.league.settings.maxMembers,8);
 const result=JSON.stringify(data);
 assert(!result.includes('Nombre privado'));
 assert(!result.includes(created.league.code));
 assert(!result.includes('owner-uid'));
 const denied={authorize:async()=> 'other',adminAuthorize:async()=>{throw Object.assign(Error('Denied'),{status:403})}};
 assert.equal((await handleFantasy(request(path),e,denied)).status,403);
 assert.equal((await handleFantasy(request(path,{a:1}),e,owner)).status,405);
});

test('Club can close enrollment and server rejects new members by invitation, existing members retain access',async t=>{
 const {env:e,sql}=env(t);
 const existing=await fixtureLeague(e,'owner-uid',classic('enrollment-2026'));
 const id=existing.league.id,path='/admin/leagues/'+id+'/inscriptions';
 const old=await handleFantasy(request(path),e,owner);
 assert.equal(old.status,200);
 assert.equal((await old.json()).open,true);
 const closed=await handleFantasy(request(path,{open:false,expectedOpen:true}),e,owner);
 assert.equal(closed.status,200);
 assert.equal((await closed.json()).open,false);
 assert.equal((await handleFantasy(request(path,{open:true,expectedOpen:true}),e,owner)).status,409);
 const join='/join',payload={code:existing.league.code,nickname:'Amigo'};
 assert.equal((await handleFantasy(request(join,payload),e,{authorize:async()=> 'new-uid'})).status,403);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(id).n,1);
 assert.equal((await handleFantasy(request(join,{code:existing.league.code,nickname:'Creador'}),e,owner)).status,200);
 const outsider={authorize:async()=> 'new-uid',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})}};
 assert.equal((await handleFantasy(request(path),e,outsider)).status,403);
 const reopened=await handleFantasy(request(path,{open:true,expectedOpen:false}),e,owner);
 assert.equal(reopened.status,200);
 assert.equal((await handleFantasy(request(join,payload),e,{authorize:async()=> 'new-uid'})).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(id).n,2);
});

test('Public custom leagues appear only for eligible teammates and join without sharing an invitation code',async t=>{
 const {env:e}=env(t);
 const created=await fixtureLeague(e,'owner-uid',{requestId:'visibility-2026',mode:'custom',name:'Liga de los compañeros',nickname:'Creador',teamId:'680163',settings:{...policy.classicSettings,maxMembers:5}});
 const id=created.league.id,endpoint='/admin/leagues/'+id+'/visibility';
 const publicList=async deps=> (await (await handleFantasy(request('/leagues'),e,deps)).json()).availableLeagues||[];
 const teammate={authorize:async()=> 'teammate-uid',getTeams:async()=>['680163']};
 const outsider={authorize:async()=> 'outsider-uid',getTeams:async()=>[]};
 assert.equal((await publicList(teammate)).some(x=>x.id===id),false);
 const initial=await handleFantasy(request(endpoint),e,owner);
 assert.equal((await initial.json()).public,false);
 const edited=await handleFantasy(request(endpoint,{public:true,expectedPublic:false}),e,owner);
 assert.equal(edited.status,200,await edited.clone().text());
 assert.equal((await publicList(teammate)).find(x=>x.id===id)?.kind,'public');
 assert.equal((await publicList(outsider)).some(x=>x.id===id),false);
 assert.equal((await handleFantasy(request('/join-public',{leagueId:id,nickname:'No es compañero'}),e,outsider)).status,403);
 assert.equal((await handleFantasy(request('/join-public',{leagueId:id,nickname:'Compañero'}),e,teammate)).status,200);
 const closed=await handleFantasy(request(endpoint,{public:false,expectedPublic:true}),e,owner);
 assert.equal(closed.status,200);
 assert.equal((await publicList(outsider)).some(x=>x.id===id),false);
 assert.equal((await publicList({authorize:async()=> 'third',getTeams:async()=>['680163']})).some(x=>x.id===id),false);
 assert.equal((await handleFantasy(request('/join-public',{leagueId:id,nickname:'Tercero'}),e,{authorize:async()=> 'third',getTeams:async()=>['680163']})).status,404);
 const denied={authorize:async()=> 'not-admin',adminAuthorize:async()=>{throw Object.assign(Error('Denied'),{status:403})}};
 assert.equal((await handleFantasy(request(endpoint,{public:true,expectedPublic:false}),e,denied)).status,403);
});

test('Club can pause, archive and restore a Fantasy league without deleting balances or membership',async t=>{
 const {env:e,sql}=env(t);
 const created=await fixtureLeague(e,'owner-uid',classic('lifecycle-test-001'));
 const id=created.league.id;
 const path='/admin/leagues/'+id+'/lifecycle';
 const initial=await handleFantasy(request(path),e,owner);
 assert.equal(initial.status,200);
 assert.equal((await initial.json()).state,'active');
 const forbidden={authorize:async()=> 'guest-uid',adminAuthorize:async()=>{throw Object.assign(Error('Forbidden'),{status:403})}};
 assert.equal((await handleFantasy(request(path),e,forbidden)).status,403);
 const pause=await handleFantasy(request(path,{state:'paused',revision:0}),e,owner);
 assert.equal(pause.status,200,await pause.clone().text());
 assert.equal((await pause.json()).revision,1);
 assert.equal((await handleFantasy(request(path,{state:'active',revision:0}),e,owner)).status,409);
 const view=await handleFantasy(request('/leagues/'+id),e,owner);
 assert.equal(view.status,200,await view.clone().text());
 assert.equal((await view.json()).league.lifecycleState,'paused');
 const marketWrite=await handleFantasy(request('/leagues/'+id+'/bid',{amount:500}),e,owner);
 assert.equal(marketWrite.status,409);
 assert.throws(()=>sql.prepare('INSERT INTO fantasy_members VALUES(?,?,?,?)').run(id,'new-member','Nuevo',Date.now()),/FANTASY_LEAGUE_INACTIVE/);
 const before=sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(id).n;
 assert.equal(before,1);
 assert.equal((await handleFantasy(request(path,{state:'archived',revision:1}),e,owner)).status,400);
 const archived=await handleFantasy(request(path,{state:'archived',revision:1,confirmation:'ARCHIVAR Liga Aficionado'}),e,owner);
 assert.equal(archived.status,200,await archived.clone().text());
 assert.equal((await archived.json()).state,'archived');
 assert.equal((await handleFantasy(request('/leagues/'+id+'/lineup',{formation:'4-4-2'}),e,owner)).status,409);
 assert.equal((await handleFantasy(request('/leagues/'+id),e,owner)).status,200);
 const revive=await handleFantasy(request(path,{state:'active',revision:2}),e,owner);
 assert.equal(revive.status,200,await revive.clone().text());
 assert.equal((await revive.json()).state,'active');
 const timeline=await handleFantasy(request('/admin/leagues/history?league='+id),e,owner);
 assert.equal(timeline.status,200);
 const history=(await timeline.json()).events;
 const changes=history.filter(event=>event.kind==='lifecycle');
 assert.equal(changes.length,3);
 assert.deepEqual(new Set(changes.map(event=>event.after.state)),new Set(['active','paused','archived']));
 assert(changes.every(event=>event.actor==='owner-uid'));
 const activity=await handleFantasy(request('/admin/activity'),e,owner);
 assert.equal(activity.status,200);
 assert((await activity.json()).events.some(event=>event.type==='lifecycle'&&event.scope===id));
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_league_lifecycle_events WHERE league_id=?').get(id).n,3);

 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_members WHERE league_id=?').get(id).n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_leagues WHERE id=?').get(id).n,1);
});
test('Club pause/archive endpoint rejects unsupported states and unconfirmed archive',async t=>{
 const {env:e}=env(t);
 const created=await fixtureLeague(e,'owner-uid',classic('lifecycle-test-002'));
 const path='/admin/leagues/'+created.league.id+'/lifecycle';
 for(const input of [
  {state:'deleted',revision:0},{state:'paused',revision:-1},
  {state:'archived',revision:0,confirmation:'ARCHIVAR algo'},
  {state:'archived',revision:0,confirmation:''}
 ]){
  assert.equal((await handleFantasy(request(path,input),e,owner)).status,400);
 }
 assert.equal((await handleFantasy(request(path),e,owner)).status,200);
});

test('Club blocks new acquisitions per league and only the Club can lift the block',async t=>{
 const {env:e,sql}=env(t),playerId=catalog.teams[0].players[0].id;
 const data=await fixtureLeague(e,'owner-uid',classic('blocks-test-001')),leagueId=data.league.id;
 const path='/admin/leagues/'+leagueId+'/player-blocks';
 const forbidden={authorize:async()=> 'guest-uid',adminAuthorize:async()=>{throw Object.assign(Error('Forbidden'),{status:403})}};
 assert.equal((await handleFantasy(request(path),e,forbidden)).status,403);
 assert.equal((await handleFantasy(request(path,{playerId,blocked:true,expectedBlocked:false}),e,forbidden)).status,403);
 const first=await handleFantasy(request(path),e,owner);
 assert.equal(first.status,200);
 assert((await first.json()).players.some(p=>p.id===playerId));
 const locked=await handleFantasy(request(path,{playerId,blocked:true,expectedBlocked:false}),e,owner);
 assert.equal(locked.status,200,await locked.clone().text());
 assert.equal((await locked.json()).blocked,true);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_player_blocks WHERE league_id=? AND player_id=?').get(leagueId,playerId).n,1);
 assert.equal((await handleFantasy(request(path,{playerId,blocked:false,expectedBlocked:false}),e,owner)).status,409);
 const blockedResponse=await handleFantasy(request(path),e,owner);
 assert((await blockedResponse.json()).blocked.some(p=>p.playerId===playerId));
 assert.throws(()=>sql.prepare('INSERT INTO fantasy_offers(id,league_id,buyer_uid,seller_uid,ownership_id,player_id,amount_units,request_id,created_at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)').run(
  'offer-block-test',leagueId,'owner-uid','owner-uid','ownership-block-test',playerId,100,'blocked-offer-01',Date.now(),Date.now()+86400000
 ),/FANTASY_PLAYER_BLOCKED/);
 const released=await handleFantasy(request(path,{playerId,blocked:false,expectedBlocked:true}),e,owner);
 assert.equal(released.status,200,await released.clone().text());
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_player_blocks WHERE league_id=?').get(leagueId).n,0);
 assert.equal((await handleFantasy(request(path,{playerId:'unknown',blocked:true,expectedBlocked:false}),e,owner)).status,400);
});

test('Club controls Fantasy market dates; closed windows reject all new acquisitions',async t=>{
 const {env:e,sql}=env(t);
 const league=(await fixtureLeague(e,'owner-uid',classic('market-window-2026'))).league;
 const path='/admin/leagues/'+league.id+'/market-window';
 const fakeClock=()=>Date.parse('2026-11-18T12:00:00Z');
 const ownerClock={...owner,clock:fakeClock};
 const noAdmin={authorize:async()=> 'someone-else',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})},clock:fakeClock};
 assert.equal((await handleFantasy(request(path),e,noAdmin)).status,403);
 const initial=await handleFantasy(request(path),e,ownerClock);
 assert.equal(initial.status,200);
 assert.equal((await initial.json()).open,true);
 const future=await handleFantasy(request(path,{startDate:'2026-12-01',endDate:'2027-01-20',revision:0}),e,ownerClock);
 assert.equal(future.status,200,await future.clone().text());
 assert.equal((await future.json()).open,false);
 assert.equal((await handleFantasy(request(path,{startDate:'',endDate:'',revision:0}),e,ownerClock)).status,409);
 assert.equal((await handleFantasy(request(path,{startDate:'2026-02-30',endDate:'',revision:1}),e,ownerClock)).status,400);
 const bid=await handleFantasy(request('/leagues/'+league.id+'/bid',{requestId:'market-window-block-0001',amount:300}),e,ownerClock);
 assert.equal(bid.status,409);
 const offer=await handleFantasy(request('/leagues/'+league.id+'/offers',{requestId:'market-window-block-0002'}),e,ownerClock);
 assert.equal(offer.status,409);
 const clause=await handleFantasy(request('/leagues/'+league.id+'/clause',{requestId:'market-window-block-0003'}),e,ownerClock);
 assert.equal(clause.status,409);
 const sell=await handleFantasy(request('/leagues/'+league.id+'/sell',{requestId:'market-window-block-0004'}),e,ownerClock);
 assert.equal(sell.status,409);
 const open=await handleFantasy(request(path,{startDate:'',endDate:'',revision:1}),e,ownerClock);
 assert.equal(open.status,200,await open.clone().text());
 assert.equal((await open.json()).open,true);
 assert.equal(sql.prepare('SELECT revision FROM fantasy_market_windows WHERE league_id=?').get(league.id).revision,2);
 assert.equal((await handleFantasy(request('/leagues/'+league.id),e,ownerClock)).status,200);
});

test('Club configures the number of automatic market players per league',async t=>{
 const {env:e,sql}=env(t);
 const source=await fixtureLeague(e,'owner-uid',classic('market-size-2026'));
 const id=source.league.id,path='/admin/leagues/'+id+'/market-slots';
 const denied={authorize:async()=> 'not-club',adminAuthorize:async()=>{throw Object.assign(Error('Forbidden'),{status:403})}};
 assert.equal((await handleFantasy(request(path),e,denied)).status,403);
 const first=await handleFantasy(request(path),e,owner);
 assert.equal(first.status,200);
 assert.equal((await first.json()).slots,16);
 for(const slots of [15,25,16.5,'19',null]){
  assert.equal((await handleFantasy(request(path,{slots,revision:0}),e,owner)).status,400);
 }
 const changed=await handleFantasy(request(path,{slots:20,revision:0}),e,owner);
 assert.equal(changed.status,200,await changed.clone().text());
 assert.equal((await changed.json()).revision,1);
 assert.equal(sql.prepare('SELECT slots FROM fantasy_market_slot_settings WHERE league_id=?').get(id).slots,20);
 assert.equal((await handleFantasy(request(path,{slots:24,revision:0}),e,owner)).status,409);
 const listing=await handleFantasy(request('/leagues/'+id+'/market'),e,owner);
 assert.equal(listing.status,200,await listing.clone().text());
 assert.equal((await listing.json()).marketLimit,14);
 assert.equal((await handleFantasy(request(path,{slots:24,revision:1}),e,owner)).status,200);
 assert.equal((await handleFantasy(request(path,{slots:16,revision:2}),e,owner)).status,200);
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_leagues WHERE id=?').get(id).n,1);
});

test('cada equipo puede ocultar su foto en Rivales y Clasificación sin borrar su propio avatar',async t=>{
 const {env:e,sql}=env(t);
 const league=await fixtureLeague(e,'owner-uid',classic('photo-privacy-001'));
 const id=league.league.id,photo='data:image/jpeg;base64,/9j/4AAQ';
 sql.prepare('INSERT INTO fantasy_members VALUES(?,?,?,?)').run(id,'second-uid','Equipo rival',Date.parse('2026-11-17T10:00:00Z'));
 const profile='/leagues/'+id+'/team-profile',privacy='/leagues/'+id+'/team-privacy';
 assert.equal((await handleFantasy(request(profile,{name:'Mi equipo',photo}),e,owner)).status,200);
 let seen=await handleFantasy(request(profile),e,other);
 assert.equal(seen.status,200);
 assert.equal((await seen.json()).teams.find(t=>t.id==='owner-uid').photo,photo);
 const initial=await (await handleFantasy(request(profile),e,owner)).json();
 assert.equal(initial.teams.find(t=>t.me).privacyRevision,0);
 const locked=await handleFantasy(request(privacy,{visible:false,revision:0}),e,owner);
 assert.equal(locked.status,200,await locked.clone().text());
 assert.deepEqual(await locked.json(),{saved:true,visible:false,revision:1});
 assert.equal((await handleFantasy(request(privacy,{visible:true,revision:0}),e,owner)).status,409);
 const own=await (await handleFantasy(request(profile),e,owner)).json();
 assert.equal(own.teams.find(t=>t.me).photo,photo);
 assert.equal(own.teams.find(t=>t.me).photoVisible,false);
 const rival=(await (await handleFantasy(request(profile),e,other)).json()).teams.find(t=>t.id==='owner-uid');
 assert.equal(rival.photo,null);
 const rivals=await handleFantasy(request('/leagues/'+id+'/rivals'),e,other);
 assert.equal(rivals.status,200,await rivals.clone().text());
 assert.equal((await rivals.json()).rivals.find(t=>t.id==='owner-uid').photo,null);
 const table=await handleFantasy(request('/leagues/'+id+'/table'),e,other);
 assert.equal(table.status,200,await table.clone().text());
 const standings=await table.json();
 assert.equal(standings.rows.find(t=>!t.me).photo,null);
 assert.equal(sql.prepare('SELECT photo_data FROM fantasy_team_photos WHERE league_id=? AND uid=?').get(id,'owner-uid').photo_data,photo);
 assert.equal((await handleFantasy(request(privacy,{visible:true,revision:1}),e,owner)).status,200);
 assert.equal((await (await handleFantasy(request(profile),e,other)).json()).teams.find(t=>t.id==='owner-uid').photo,photo);
 const rejected=await handleFantasy(request(privacy,{visible:false,revision:2}),e,{authorize:async()=> 'intruder-uid'});
 assert.notEqual(rejected.status,200);
 assert.equal((await handleFantasy(request(privacy,{visible:'false',revision:2}),e,owner)).status,400);
});

test('Jornadas especiales: solo Club activa x2 antes del partido, sin duplicar premios',async t=>{
 const {env:e,sql}=env(t);
 const created=await fixtureLeague(e,'owner-uid',classic('double-round-2028'));
 const id=created.league.id,start=Date.parse('2028-01-10T16:00:00Z');
 const week=Math.floor((Math.floor(start/86400000)+3)/7);
 const source={id:'round-x2-test',teamId:'680163',week,startsAt:start,round:77};
 sql.prepare('INSERT OR REPLACE INTO fantasy_live_schedule VALUES(1,?)').run(JSON.stringify([source]));
 const path='/admin/leagues/'+id+'/special-rounds';
 const before={authorize:async()=> 'owner-uid',clock:()=>Date.parse('2028-01-03T10:00:00Z')};
 const outsider={authorize:async()=> 'guest',adminAuthorize:async()=>{throw Object.assign(Error('No club'),{status:403})},clock:before.clock};
 assert.equal((await handleFantasy(request(path),e,outsider)).status,403);
 const list=await handleFantasy(request(path),e,before);
 assert.equal(list.status,200,await list.clone().text());
 const first=(await list.json()).weeks.find(r=>r.week===week);
 assert.equal(first.round,77);
 assert.equal(first.multiplier,1);
 assert.equal(first.revision,0);
 assert.equal(first.editable,true);
 assert.equal((await handleFantasy(request(path,{week,multiplier:3,revision:0}),e,before)).status,400);
 assert.equal((await handleFantasy(request(path,{week:week+1,multiplier:2,revision:0}),e,before)).status,404);
 const changed=await handleFantasy(request(path,{week,multiplier:2,revision:0}),e,before);
 assert.equal(changed.status,200,await changed.clone().text());
 assert.equal((await changed.json()).revision,1);
 assert.equal((await handleFantasy(request(path,{week,multiplier:1,revision:0}),e,before)).status,409);
 assert.equal((await handleFantasy(request(path,{week,multiplier:1,revision:1}),e,{...before,clock:()=>start+1})).status,409);
 const ids=catalog.teams.find(t=>t.id==='680163').players.slice(0,11).map(p=>p.id);
 assert.equal(ids.length,11);
 sql.prepare('INSERT INTO fantasy_lineups VALUES(?,?,?,?,?,?,?,?,?)').run(id,'owner-uid',week,JSON.stringify(ids),ids[0],'test-coach',start,start-86400000,1);
 const players=ids.map(id=>({id,played:1,draw:true,win:false,goals:0,yellow:0,red:0,partial:false}));
 const snapshot={sports:{updatedAt:'2028-01-10T18:00:00Z',schedule:[source],matches:[{...source,closed:true,eligibleAt:start,players,coaches:[]}]},awards:[]};
 const league={id,createdAt:Date.parse('2026-11-13T12:00:00Z'),settings:policy.classicSettings};
 const result=await leagueStandings(e.CHAT_DB,league,start+86400000,snapshot);
 const points=result.rows.find(row=>row.uid==='owner-uid').rounds.find(row=>row.week===week).points;
 assert.equal(points,120,'once titular de 60 puntos debe sumar 120 en la jornada doble');
 assert.equal(sql.prepare('SELECT COUNT(*) AS n FROM fantasy_prize_events WHERE league_id=?').get(id).n,0);
});

test('official league is offered before creation and after deletion, only to eligible team members',async t=>{const {env:e,sql}=env(t),opts={...owner,getTeams:async()=>['680163']},get=async()=>{const r=await handleFantasy(request('/leagues'),e,opts);assert.equal(r.status,200);return r.json()};const first=await get(),choice=first.availableLeagues.find(l=>l.teamId==='680163');assert(choice?.canStart);assert.equal(sql.prepare('SELECT COUNT(*) n FROM fantasy_leagues').get().n,0);const join=async()=>{const r=await handleFantasy(request('/team-league',{teamId:choice.teamId,leagueId:choice.id,nickname:'Jugador'}),e,opts);assert.equal(r.status,200,JSON.stringify(await r.clone().json()));return r.json()};const created=await join();assert.equal(created.league.id,choice.id);assert(!(await get()).availableLeagues.some(l=>l.teamId==='680163'));/* Simulate a deleted official league without altering production. */sql.exec('PRAGMA foreign_keys=OFF');sql.prepare('DELETE FROM fantasy_official_leagues WHERE team_id=?').run(choice.teamId);sql.prepare('DELETE FROM fantasy_members WHERE league_id=?').run(choice.id);sql.prepare('DELETE FROM fantasy_league_groups WHERE league_id=?').run(choice.id);sql.prepare('DELETE FROM fantasy_leagues WHERE id=?').run(choice.id);assert((await get()).availableLeagues.some(l=>l.id===choice.id&&l.canStart));});

 test('private invitation leagues accept verified users without a real team and enforce 15 members',async t=>{const {env:e,sql}=env(t);sql.exec('UPDATE fantasy_league_creation_settings SET enabled=1');const opts=uid=>({authorize:async()=>uid,getTeams:async()=>[]});const created=await handleFantasy(request('/leagues',{name:'Amigos Fantasy',nickname:'Creador',requestId:'private-no-team-1'}),e,opts('creator'));assert.equal(created.status,201,await created.clone().text());const {league}=await created.json();assert.equal(league.settings.maxMembers,15);assert.equal((await handleFantasy(request('/leagues/'+league.id),e,opts('outsider'))).status,404);for(let i=0;i<14;i++){const r=await handleFantasy(request('/join',{code:league.code,nickname:'Invitado '+i}),e,opts('guest-'+i));assert.equal(r.status,200,await r.clone().text());}assert.equal((await handleFantasy(request('/join',{code:league.code,nickname:'Extra'}),e,opts('extra'))).status,409);assert.equal((await handleFantasy(request('/team-league',{teamId:'680163',nickname:'Invitado'}),e,opts('extra'))).status,403);const list=await(await handleFantasy(request('/leagues'),e,opts('guest-0'))).json();assert(list.leagues.some(l=>l.id===league.id));});
