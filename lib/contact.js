const subjects=new Set(['general','support','feedback','pricing']);
export function validateContact(data){
 if(!data||typeof data!=='object'||Array.isArray(data))return {error:'Please enter your contact details.'};
 const name=typeof data.name==='string'?data.name.trim():'';
 const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
 const message=typeof data.message==='string'?data.message.trim():'';
 if(name.length<2||name.length>100)return {error:'Please enter a name between 2 and 100 characters.'};
 if(email.length>254||! /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return {error:'Please enter a valid email address.'};
 if(!subjects.has(data.subject))return {error:'Please select a valid subject.'};
 if(message.length<10||message.length>5000)return {error:'Please enter a message between 10 and 5,000 characters.'};
 return {value:{name,email,subject:data.subject,message}};
}
export function createContactHandler(save){return async function POST(request){
 const contentType=request.headers.get('content-type')?.toLowerCase()||'';
 const nativeForm=contentType.startsWith('application/x-www-form-urlencoded');
 const respond=(payload,status=200)=>{
  if(!nativeForm)return Response.json(payload,{status});
  const target=new URL('/contact',request.url);
  target.searchParams.set('result',payload.ok?'sent':'error');
  if(payload.error)target.searchParams.set('reason',payload.error);
  return new Response(null,{status:303,headers:{Location:target.pathname+target.search,'Cache-Control':'no-store'}});
 };
 const origin=request.headers.get('origin');
 if(origin){
  let allowed=false;
  try{
   const source=new URL(origin);
   const target=new URL(request.url);
   // Next.js may normalize request.url to localhost behind its HTTP server.
   // Host retains the address used by the browser, including the LAN port.
   allowed=source.host===(request.headers.get('host')||target.host)&&source.protocol===target.protocol;
  }catch{}
  if(!allowed)return respond({error:'This request is not allowed.'},403);
 }
 if(!nativeForm&&!contentType.startsWith('application/json'))return respond({error:'Unsupported request format.'},415);
 let data;
 try{
  const reader=request.body?.getReader();if(!reader)throw Error('Missing body');
  const chunks=[];let size=0;
  while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>32768){await reader.cancel();return respond({error:'Your message is too large.'},413);}chunks.push(value);}
  const body=new Uint8Array(size);let offset=0;for(const chunk of chunks){body.set(chunk,offset);offset+=chunk.length;}
  const text=new TextDecoder().decode(body);
  data=nativeForm?Object.fromEntries(new URLSearchParams(text)):JSON.parse(text);
 }catch{return respond({error:'Invalid request. Please try again.'},400);}
 if(typeof data?.website==='string'&&data.website.trim())return respond({ok:true});
 const result=validateContact(data);if(result.error)return respond({error:result.error},400);
 try{await save({...result.value,createdAt:new Date(),status:'new'});return respond({ok:true},201);}
 catch{return respond({error:'Your message could not be saved right now. Please try again or email us directly.'},503);}
};}
