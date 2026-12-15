require('dotenv').config({quiet:true});
const mongoose=require('mongoose');
const Contributor=require('./models/Contributor');
const Recipe=require('./models/Recipe');
async function seed(){
 const { recipes }=await import('../frontend/src/recipe-data.mjs');
 const id='660000000000000000000001';
 await Contributor.updateOne({_id:id},{$set:{name:'Recipe Finder Demo Kitchen',bio:'Original teaching fixtures.'}},{upsert:true});
 for(const {id:key,...doc} of recipes)await Recipe.updateOne({_id:key},{$set:{...doc,contributor:id}},{upsert:true,runValidators:true});
 console.log(`Seeded 1 contributor and ${recipes.length} recipe fixtures.`);
}
if(require.main===module) (async()=>{
 if(!process.env.MONGODB_URI)throw new Error('MONGODB_URI is required.');
 await mongoose.connect(process.env.MONGODB_URI);
 try{await seed();}finally{await mongoose.disconnect();}
})().catch(e=>{console.error('Seed failed:',e.name);process.exitCode=1;});
module.exports=seed;
