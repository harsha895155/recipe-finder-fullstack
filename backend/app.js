const express=require('express');
const cors=require('cors');
const {HttpError,errorHandler}=require('./middleware/errors');
const db=require('./db');
const {checkReadiness}=require('./readiness');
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
function probe(res, status, result) {
  res.set('Cache-Control','no-store').status(status).type('application/json');
  res.end(JSON.stringify({status:result}));
}
app.get('/live',(_req,res)=>probe(res,200,'live'));
app.get('/health',async(_req,res)=>{
  try {
    await checkReadiness(db,process.env.AVATAR_STORAGE_DRIVER);
    probe(res,200,'ok');
  } catch { probe(res,503,'unavailable'); }
});
app.use('/api/auth/me/avatar',require('./routes/avatar'));
app.use('/api/auth',require('./routes/auth'));
for(const name of ['recipes','contributors','favorites'])app.use('/api/'+name,require('./routes/'+name));
app.use((req,res,next)=>next(new HttpError(404,'ROUTE_NOT_FOUND','Route not found.')));
app.use(errorHandler);
module.exports=app;
