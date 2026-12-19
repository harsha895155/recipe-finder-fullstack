const express=require('express');
const cors=require('cors');
const {HttpError,errorHandler}=require('./middleware/errors');
const app=express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);
app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');next();});
if(process.env.CORS_ORIGIN)app.use(cors({origin:process.env.CORS_ORIGIN}));
app.use(express.json({limit:'32kb'}));
if(process.env.PUBLIC_READ_ONLY==='1')app.use('/api',(req,res,next)=>{
 if(!['GET','HEAD','OPTIONS'].includes(req.method))return next(new HttpError(405,'READ_ONLY','Public demo does not permit writes.'));
 next();
});
app.get('/health',async(req,res)=>{
 try {
  await require('./db').query('SELECT id,cooked,planned_date,priority FROM recipe_finder.recipes LIMIT 1');
  if(process.env.AVATAR_STORAGE_DRIVER==='postgres')await require('./db').query('SELECT user_id FROM recipe_finder.avatar_bytes LIMIT 1');
  res.json({status:'ok'});
 } catch { res.status(503).json({status:'unavailable'}); }
});
app.use('/api/auth/me/avatar',require('./routes/avatar'));
app.use('/api/auth',require('./routes/auth'));
for(const name of ['recipes','contributors','favorites'])app.use('/api/'+name,require('./routes/'+name));
app.use((req,res,next)=>next(new HttpError(404,'ROUTE_NOT_FOUND','Route not found.')));
app.use(errorHandler);
module.exports=app;
