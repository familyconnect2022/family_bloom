export function projectNativeSlots(layout,provided){
 if(!layout||!provided||typeof provided!=='object')throw Error('BCS native slots');
 const used=new Set();
 const present=name=>Object.hasOwn(provided,name)&&provided[name]!=null&&typeof provided[name]!=='boolean';
 function visit(node){
  if(node.type==='slot'){
   if(used.has(node.name))throw Error('BCS duplicate slot');
   used.add(node.name);
   return present(node.name)?{id:node.id,type:'slot',name:node.name,sizing:node.sizing}:null;
  }
  if(!['row','column','stack'].includes(node.type)||!Array.isArray(node.children)||(node.type==='stack'&&node.children.length!==1))throw Error('BCS native layout');
  const children=node.children.map(visit).filter(Boolean);
  return children.length?{id:node.id,type:node.type,gap:node.gap,align:node.align,sizing:node.sizing,children}:null;
 }
 const tree=visit(layout);
 const remaining=Object.keys(provided).filter(name=>present(name)&&!used.has(name));
 return {tree,remaining};
}
