import {getDatabase} from '../../../lib/mongodb';
import {createContactHandler} from '../../../lib/contact';
export const runtime='nodejs';
export const POST=createContactHandler(async message=>{
 const db=await getDatabase();
 await db.collection('contact_messages').insertOne(message);
});
