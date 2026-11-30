import {test} from 'node:test';
import assert from 'node:assert/strict';
import {handleAdminRegistrations,publicRegistration} from './admin-registrations.mjs';
const request=(method='GET',body)=>new Request('https://club.test/api/admin/registrations',{method,...(body?{body:JSON.stringify(body)}:{})});
const user={localId:'person',email:'person@example.test',emailVerified:false,createdAt:'123456789',passwordHash:'never-return',salt:'never-return'};
const authorize=async()=> 'admin';
test('unverified registration uses authoritative Firebase state and exposes only necessary fields',async()=>{
 const response=await handleAdminRegistrations(request(),{},{authorize,call:async(env,path)=>{assert.match(path,/^accounts:batchGet\?maxResults=200/);return {users:[user],nextPageToken:'next'}}});
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'no-store');
 assert.deepEqual(await response.json(),{accounts:[{id:'person',email:'person@example.test',name:'',emailVerified:false,disabled:false,createdAt:123456789}],next:'next'});
 assert.equal(publicRegistration({...user,emailVerified:true}).emailVerified,true);
});
test('non-admin cannot read or modify registrations',async()=>{
 const deny=async()=>{throw Object.assign(Error('Forbidden'),{status:403})};
 for(const req of [request(),request('POST',{id:'person',action:'disable',confirm:true})])assert.equal((await handleAdminRegistrations(req,{},{authorize:deny,call:async()=>assert.fail('unauthorized access')})).status,403);
});
test('blocking requires confirmation and refuses protected accounts',async()=>{
 const calls=[];const call=async(env,path,options)=>{calls.push({path,options});return path==='accounts:lookup'?{users:[user]}:{}};
 const options={authorize,call,isProtected:async()=>true};
 assert.equal((await handleAdminRegistrations(request('POST',{id:'person',action:'disable'}),{},options)).status,400);
 assert.equal(calls.length,0);
 assert.equal((await handleAdminRegistrations(request('POST',{id:'person',action:'disable',confirm:true}),{},options)).status,403);
 assert.equal(calls.length,1);
 const result=await handleAdminRegistrations(request('POST',{id:'person',action:'disable',confirm:true}),{},{...options,isProtected:async()=>false});
 assert.deepEqual(await result.json(),{id:'person',disabled:true});
 assert.equal(calls.at(-1).options.body.disableUser,true);
 assert.equal(typeof calls.at(-1).options.body.validSince,'string');
});
test('missing server configuration is not presented as zero unverified users',async()=>{
 const response=await handleAdminRegistrations(request(),{},{authorize});assert.equal(response.status,503);assert.match((await response.json()).error,/Firebase Admin/);
});
