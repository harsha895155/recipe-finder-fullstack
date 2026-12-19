require('dotenv').config({quiet:true});
const db=require('./db');
const app=require('./app');
let phase='configuration';
async function start(){
 require('./middleware/auth').secret();
 const port=Number(process.env.PORT||3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port.');
 db.connect();
 phase='database-connect-and-schema';
 await db.query('SELECT id,cooked,planned_date,priority FROM recipe_finder.recipes LIMIT 1');
 phase='avatar-driver-and-schema';
 if(process.env.NODE_ENV==='production') require('./avatar-store').store();
 if(process.env.AVATAR_STORAGE_DRIVER==='postgres')await db.query('SELECT user_id FROM recipe_finder.avatar_bytes LIMIT 1');
 phase='seed';
 if(process.env.SEED_DEMO==='1')await require('./seed')();
 phase='listen';
 const host=process.env.HOST||'127.0.0.1';
 const server=app.listen(port,host,()=>console.log(`Recipe Finder API listening on ${host}:${port}`));
 const stop=()=>server.close(async()=>{await db.close();process.exit(0);});
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
start().catch(e=>{console.error('Startup failed:',phase,typeof e.code==='string' && /^[A-Z0-9_]+$/.test(e.code) ? e.code : /timeout/i.test(e.message||'') ? 'TIMEOUT' : e.name);process.exit(1);});
