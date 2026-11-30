import {SignJWT,importPKCS8} from 'jose';
import {verifyAdmin,ADMIN_EMAILS} from './free-notifications.mjs';
const fail=(message,status=400)=>Object.assign(Error(message),{status});
const project='villalbillacf';
let cached=null;
async function credentials(env){
 const raw=env.FIREBASE_ADMIN_SERVICE_ACCOUNT;
 if(!raw)throw fail('La consulta de registros requiere configurar Firebase Admin en el servidor.',503);
 let key;try{key=JSON.parse(raw)}catch{throw fail('Firebase Admin no está configurado correctamente.',503)}
 if(key.project_id!==project||!key.client_email||!key.private_key)throw fail('Firebase Admin no está configurado correctamente.',503);
 if(cached?.email===key.client_email&&cached.expires>Date.now()+60000)return cached.token;
 const assertion=await new SignJWT({scope:'https://www.googleapis.com/auth/cloud-platform'}).setProtectedHeader({alg:'RS256'}).setIssuer(key.client_email).setAudience('https://oauth2.googleapis.com/token').setIssuedAt().setExpirationTime('1h').sign(await importPKCS8(key.private_key,'RS256'));
 const response=await fetch('https://oauth2.googleapis.com/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion})});
 if(!response.ok)throw fail('No se pudo autorizar la consulta de Firebase Admin.',503);
 const token=await response.json();if(!token.access_token)throw fail('No se pudo autorizar la consulta de Firebase Admin.',503);
 cached={email:key.client_email,token:token.access_token,expires:Date.now()+Number(token.expires_in||3600)*1000};return cached.token;
}
async function authApi(env,path,{method='GET',body}={}){
 const token=await credentials(env);
 const response=await fetch('https://identitytoolkit.googleapis.com/v1/projects/'+project+'/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});
 if(!response.ok)throw fail('Firebase no pudo completar la operación de cuentas.',response.status===404?404:503);
 return response.json();
}
export function publicRegistration(user){
 const ms=Number(user.createdAt);
 return {id:String(user.localId||''),email:String(user.email||''),name:String(user.displayName||''),emailVerified:user.emailVerified===true,disabled:user.disabled===true,createdAt:Number.isFinite(ms)&&ms>0?ms:null};
}
async function protectedAccount(request,uid,user){
 if(uid===user.localId)return true;
 const email=String(user.email||'').trim().toLowerCase();
 if(!email||ADMIN_EMAILS.includes(email))return true;
 const response=await fetch('https://firestore.googleapis.com/v1/projects/'+project+'/databases/(default)/documents/clubAdmins/'+encodeURIComponent(email),{headers:{Authorization:request.headers.get('Authorization')}});
 if(response.ok)return true;
 if(response.status!==404)throw fail('No se pudieron comprobar los permisos de esta cuenta.',503);
 return false;
}
export async function handleAdminRegistrations(request,env,{authorize=verifyAdmin,call=authApi,isProtected=protectedAccount}={}){
 const url=new URL(request.url);if(url.pathname!=='/api/admin/registrations')return null;
 const reply=(value,status=200)=>Response.json(value,{status,headers:{'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
 try{
  const actor=await authorize(request,env);
  if(request.method==='GET'){
   const cursor=url.searchParams.get('cursor')||'';
   if(cursor.length>4000)throw fail('Página no válida.');
   const params=new URLSearchParams({maxResults:'200'});if(cursor)params.set('nextPageToken',cursor);
   const data=await call(env,'accounts:batchGet?'+params.toString());
   return reply({accounts:(data.users||[]).map(publicRegistration).filter(u=>u.id&&u.email),next:data.nextPageToken||null});
  }
  if(request.method!=='POST')throw fail('Método no permitido.',405);
  const origin=request.headers.get('Origin');if(origin&&origin!==url.origin)throw fail('Origen no permitido.',403);
  const raw=await request.text();if(raw.length>2000)throw fail('Solicitud demasiado grande.',413);
  let value;try{value=JSON.parse(raw)}catch{throw fail('Solicitud no válida.')}
  const id=value?.id;
  if(value?.confirm!==true||typeof id!=='string'||!id||id.length>128||!['disable','enable'].includes(value.action))throw fail('Cuenta o acción no válida.');
  const result=await call(env,'accounts:lookup',{method:'POST',body:{localId:[id]}}),user=result.users?.find(u=>u.localId===id);
  if(!user)throw fail('Cuenta no encontrada.',404);
  if(await isProtected(request,actor,user))throw fail('No puedes modificar el inicio de sesión de un administrador.',403);
  await call(env,'accounts:update',{method:'POST',body:{localId:id,disableUser:value.action==='disable',...(value.action==='disable'?{validSince:String(Math.floor(Date.now()/1000))}:{})}});
  return reply({id,disabled:value.action==='disable'});
 }catch(e){return reply({error:e.status?e.message:'No se pudieron consultar o modificar las cuentas.'},e.status||503)}
}
