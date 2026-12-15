const express=require('express');
const cors=require('cors');
const {HttpError,errorHandler}=require('./middleware/errors');
const app=express();
app.disable('x-powered-by');
if(process.env.CORS_ORIGIN)app.use(cors({origin:process.env.CORS_ORIGIN}));
app.use(express.json({limit:'32kb'}));
if(process.env.PUBLIC_READ_ONLY==='1')app.use('/api',(req,res,next)=>{
 if(!['GET','HEAD','OPTIONS'].includes(req.method))return next(new HttpError(405,'READ_ONLY','Public demo does not permit writes.'));
 next();
});
app.get('/health',(req,res)=>res.json({status:'ok'}));
for(const name of ['recipes','contributors','favorites'])app.use('/api/'+name,require('./routes/'+name));
app.use((req,res,next)=>next(new HttpError(404,'ROUTE_NOT_FOUND','Route not found.')));
app.use(errorHandler);
module.exports=app;
