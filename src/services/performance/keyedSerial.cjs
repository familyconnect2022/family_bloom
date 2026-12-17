'use strict';
// Local read/modify/write only. A queue belongs to one store. Different
// keys run independently. Never merge writes or retain their result.
function createKeyedSerial(){
 const tails=new Map();
 return function serial(key,work){
  if(typeof key!=='string'||!key||typeof work!=='function')return Promise.reject(Error('INVALID_LOCAL_OPERATION'));
  const tail=tails.get(key)??Promise.resolve();
  const task=tail.then(()=>work());
  function release(){if(tails.get(key)===barrier)tails.delete(key);}
  const barrier=task.then(release,release);
  tails.set(key,barrier);
  return task;
 };
}
module.exports={createKeyedSerial};
