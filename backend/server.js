require('dotenv').config({quiet:true});
const mongoose=require('mongoose');
const app=require('./app');
async function start(){
 if(!process.env.MONGODB_URI)throw new Error('Set MONGODB_URI in .env.');
 const port=Number(process.env.PORT||3000);
 if(!Number.isInteger(port)||port<1||port>65535)throw new Error('Invalid port.');
 await mongoose.connect(process.env.MONGODB_URI,{serverSelectionTimeoutMS:5000});
 const server=app.listen(port,'127.0.0.1',()=>console.log(`Recipe Finder API listening on http://127.0.0.1:${port}`));
 const stop=()=>server.close(async()=>{await mongoose.disconnect();process.exit(0);});
 process.once('SIGINT',stop);process.once('SIGTERM',stop);
}
start().catch(e=>{console.error('Startup failed:',e.name);process.exit(1);});
