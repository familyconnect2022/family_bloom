'use strict';
// Deterministic test-only metadata. No persistence, network or credentials.
const angles=['Những câu hỏi đầu tiên','Góc quan sát và thực hành','Tìm hiểu cùng gia đình','Từ lý thuyết đến cuộc sống','Một chủ đề để khám phá sâu hơn','Ghi chú và bài tập vận dụng'];
const hex=(n,size)=>n.toString(16).padStart(size,'0');
function createPerformanceRows(count,categoryGroups){
 if(![100,150,200].includes(count))throw new RangeError('UNSUPPORTED_FIXTURE_COUNT');
 const categories=categoryGroups.flatMap(g=>g.children);
 if(categories.length!==36||new Set(categories.map(c=>c.id)).size!==36||!categories.some(c=>c.id==='science.math'))throw new Error('INVALID_FIXTURE_CATEGORIES');
 const draftCount=Math.floor(count/3),publishedCount=count-draftCount;
 const balanced=Math.floor(count/categories.length)*categories.length;
 return Array.from({length:count},(_,i)=>{
  const category=i<balanced?categories[i%categories.length]:categories.find(c=>c.id==='science.math');
  const n=i+1,title='[TEST] '+String(n).padStart(3,'0')+' · '+category.title+' — '+angles[Math.floor(i/categories.length)%angles.length]+(n%11===0?' trong đời sống hằng ngày và những điều chúng ta có thể cùng nhau tìm hiểu tại nhà':'');
  const draftId=hex(n,32),published=i<publishedCount;
  const formula = category.id==='science.chemistry' ? 'chemistry' : category.id==='science.physics' ? 'physics'
   : category.id==='science.math'||n%8===0 ? 'math' : null;
  return {n,title,formula,albumSize:n%5===0?2+n%3:0,graph:n%9===0,categoryId:category.id,categoryTitle:category.title,draftId,published,articleId:hex(100000+n,64),coverMediaId:n%3===0?hex(200000+n,64):null};
 });
}
module.exports={angles,createPerformanceRows};
