type Point={x:number;y:number};
type Box={x:number;y:number;width:number;height:number};

export function pointTolerance(range:[number,number]){
 return Math.max(1e-9,(range[1]-range[0])*1e-7);
}
export function displayGraphNumber(value:number,tolerance:number){
 if(Math.abs(value)<=tolerance)return '0';
 const rounded=Number(value.toPrecision(5));
 return String(rounded);
}
export function distinctGraphPoints<T extends Point>(points:T[],xTolerance:number,yTolerance:number){
 return points.filter((p,i)=>points.findIndex(q=>Math.abs(p.x-q.x)<=xTolerance&&Math.abs(p.y-q.y)<=yTolerance)===i);
}
/** Position a label clear of existing labels and markers, within the plot. */
export function positionGraphLabel(x:number,y:number,width:number,height:number,placed:Box[]){
 const gap=6;
 for(const [dx,dy] of [[gap,-height-gap],[-width-gap,-height-gap],[gap,gap],[-width-gap,gap],[gap*2,-height*2],[-width-gap*2,height]]){
  const box={x:Math.min(600-width-4,Math.max(4,x+dx)),y:Math.min(400-height-4,Math.max(4,y+dy)),width,height};
  if(placed.every(p=>box.x+box.width+2<=p.x||p.x+p.width+2<=box.x||box.y+box.height+2<=p.y||p.y+p.height+2<=box.y)){
   placed.push(box);
   return box;
  }
 }
 return null;
}
