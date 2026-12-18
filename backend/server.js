require('dotenv').config({quiet:true});
const db=require('./db');
const app=require('./app');
async function start(){
 require('./middleware/auth').secret();
 const port=Number(process.env.PORT||3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port.');
 db.connect();
 await db.query('SELECT id FROM recipe_finder.recipes LIMIT 1');
 if(process.env.SEED_DEMO==='1')await require('./seed')();
 const host=process.env.HOST||'127.0.0.1';
 const server=app.listen(port,host,()=>console.log(`Recipe Finder API listening on ${host}:${port}`));
 const stop=()=>server.close(async()=>{await db.close();process.exit(0);});
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
start().catch(e=>{console.error('Startup failed:',e.name);process.exit(1);});
