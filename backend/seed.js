require('dotenv').config({quiet:true});
const db=require('./db');
async function seed(){
 const {recipes}=await import('../frontend/src/recipe-data.mjs');
 const contributor='66000000-0000-4000-8000-000000000001';
 await db.query('INSERT INTO recipe_finder.contributors (id,name,bio) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING',
 [contributor,'Recipe Finder Demo Kitchen','Original teaching fixtures.']);
 for(const {id,title,minutes,category,ingredients,steps} of recipes)
  await db.query(`INSERT INTO recipe_finder.recipes (id,title,minutes,category,ingredients,steps,contributor_id)
    VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT DO NOTHING`,[id,title,minutes,category,ingredients,steps,contributor]);
 console.log(`Checked ${recipes.length} original sample recipes.`);
}
if(require.main===module)(async()=>{
 db.connect();
 try{await seed();}finally{await db.close();}
})().catch(e=>{console.error('Seed failed:',e.code||e.name);process.exitCode=1;});
module.exports=seed;
