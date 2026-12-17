'use strict';
// One instance per reader. Only combine demand already admitted by the scheduler.
// Leading image and manual retries never wait behind another image.
function createPairReader(request,live){
 let pending=null,first=true,enabled=true;
 return function read(body,turn,retry){
  if(first||retry||!enabled){first=false;return request(body);}
  return new Promise((resolve,reject)=>{
   const current={body,turn,resolve,reject};
   const other=pending;
   if(!other||other.turn!==turn){
    pending=current;
    void Promise.resolve().then(()=>{
     if(pending===current)pending=null;
     if(!current.paired)single(current);
    });
    return;
   }
   pending=null;
   other.paired=true;
   void dispatch(other,current);
  });
 };
 function check(job){
  if(!live(job.turn)||job.body._clientArticleSignal?.aborted)throw Error('READER_SCOPE_CHANGED');
 }
 async function single(job){
  try{check(job);const value=await request(job.body);check(job);job.resolve(value);}
  catch(error){job.reject(error);}
 }
 async function dispatch(a,b){
  try{
   check(a);check(b);
   const {assetId,...rest}=a.body;
   const assetIds=[assetId,b.body.assetId];
   const result=await request({...rest,action:'readArticleMediaBatch',assetIds});
   check(a);check(b);
   const images=result?.images;
   if(!Array.isArray(images)||images.length!==2||images.some((v,i)=>v?.assetId!==assetIds[i]))throw Error('INVALID_IMAGE_BATCH');
   a.resolve(images[0]);b.resolve(images[1]);
  }catch(error){
   if(error?.code==='ARTICLE_MEDIA_BATCH_DISABLED')enabled=false;
   if(error?.code==='ARTICLE_MEDIA_BATCH_TOO_LARGE'||error?.code==='ARTICLE_MEDIA_BATCH_DISABLED'){void single(a);void single(b);return;}
   a.reject(error);b.reject(error);
  }
 }
}
module.exports={createPairReader};
