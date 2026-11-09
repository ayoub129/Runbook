import 'server-only';
import {MongoClient} from 'mongodb';
export async function getDatabase(){
 const uri=process.env.MONGODB_URI;
 if(!uri)throw new Error('MongoDB is not configured');
 if(!globalThis.runbookMongoPromise){
  const client=new MongoClient(uri,{maxPoolSize:5,serverSelectionTimeoutMS:5000});
  globalThis.runbookMongoPromise=client.connect().catch(async error=>{globalThis.runbookMongoPromise=undefined;await client.close().catch(()=>{});throw error;});
 }
 const client=await globalThis.runbookMongoPromise;
 return client.db(process.env.MONGODB_DB||'runbook_pack');
}
