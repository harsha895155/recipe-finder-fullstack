require('dotenv').config({quiet:true});
const {once}=require('node:events');
const db=require('./db');
const app=require('./app');
const {checkRecipes,checkAvatar}=require('./readiness');

async function start({database=db, application=app, phase=()=>{}}={}) {
 phase('configuration');
 require('./middleware/auth').secret();
 const port=Number(process.env.PORT||3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port.');
 phase('database-connect-and-schema');
 await database.connect();
 await checkRecipes(database);
 phase('avatar-driver-and-schema');
 if(process.env.NODE_ENV==='production') require('./avatar-store').store();
 await checkAvatar(database,process.env.AVATAR_STORAGE_DRIVER);
 phase('seed');
 if(process.env.SEED_DEMO==='1')await require('./seed')();
 phase('listen');
 const host=process.env.HOST||'127.0.0.1';
 const server=application.listen(port,host);
 await once(server,'listening');
 return server;
}
function safeCode(error) {
 if(typeof error.code==='string' && /^[A-Z0-9_]{1,40}$/.test(error.code))return error.code;
 return /timeout/i.test(error.message||'')?'TIMEOUT':'UNEXPECTED_ERROR';
}
if(require.main===module) {
 let current='configuration';
 start({phase:value=>{current=value;}}).then(server=>{
   const {address,port}=server.address();
   console.log(`Recipe Finder API listening on ${address}:${port}`);
   const stop=()=>server.close(async()=>{await db.close();process.exit(0);});
   process.once('SIGINT',stop);
   process.once('SIGTERM',stop);
 }).catch(error=>{
   console.error('Startup failed:',current,safeCode(error));
   process.exit(1);
 });
}
module.exports={start};
