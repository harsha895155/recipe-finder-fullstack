require('dotenv').config({quiet:true});
const db=require('./db');
(async()=>{
  db.connect();
  try { await db.migrate(); console.log('Recipe Finder schema is ready.'); }
  finally { await db.close(); }
})().catch(e=>{ console.error('Schema migration failed:',e.code || e.name); process.exitCode=1; });
