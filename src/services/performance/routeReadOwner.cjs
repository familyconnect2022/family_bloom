'use strict';
// C10 route-local read ownership. No cache, storage, authorization or transport.
// A token is valid only during this mounted owner and only for its current read.
function createRouteReadOwner(){
 let active=false,current=null;
 return {
  open(){active=true;},
  close(){active=false;current=null;},
  isActive(){return active;},
  begin(replace=false){
   if(!active||(current&&!replace))return null;
   const token={};
   current=token;
   return {
    isCurrent:()=>active&&current===token,
    finish:()=>{if(active&&current===token){current=null;return true;}return false;},
   };
  },
 };
}
module.exports={createRouteReadOwner};
