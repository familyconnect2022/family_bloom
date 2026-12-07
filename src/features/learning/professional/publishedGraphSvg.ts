import {plot,survey,type GraphValue} from '../familyDocument/graphCore.cjs';
import {omitExcludedSegments} from '../familyDocument/graphExpression.cjs';
import {equalGraphScale,graphProjection,graphTicks,plotWidth,plotHeight,radianLabel} from './graphViewport';
import {displayGraphNumber,distinctGraphPoints,pointTolerance,positionGraphLabel} from './graphLabels';

const xml=(value:string|number)=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

export function publishedGraphSvg(value:GraphValue,foreground:string,fontScale:number,displayWidth:number){
 const mode='smart';
 const scale=Math.max(1,displayWidth)/plotWidth;
 const g=equalGraphScale(value),[l,r]=g.xRange,[b,t]=g.yRange;
 const {X,Y}=graphProjection(g);
 const elements:string[]=[];
 const add=(tag:string,attrs:Record<string,string|number>,label?:string)=>{
  const attributes=Object.entries(attrs).map(([key,value])=>key+'="'+xml(value)+'"').join(' ');
  elements.push('<'+tag+' '+attributes+'>'+xml(label??'')+'</'+tag+'>');
 };
 const font=Math.min(25,Math.max(8,(g.labelSize??14)*.76*fontScale));
 const axes=g.flags.includes('axes');
 const xTicks=graphTicks(g,'x',plotWidth*scale,font,mode);
 const yTicks=graphTicks(g,'y',plotHeight*scale,font,mode);

 const gridLine=(axis:'x'|'y',v:number,level:'major'|'minor'|'axis')=>{
  if(level!=='axis'&&axes&&Math.abs(v)<1e-12)return;
  const line=axis==='x'?{x1:X(v),x2:X(v),y1:0,y2:plotHeight}:{x1:0,x2:plotWidth,y1:Y(v),y2:Y(v)};
  add('line',{...line,stroke:'currentColor',opacity:level==='axis'?.58:level==='major'?.19:.075,'stroke-width':level==='axis'?1.1:1,'vector-effect':'non-scaling-stroke','data-grid-level':level});
 };
 if(g.flags.includes('grid')){
  for(const level of ['minor','major'] as const){
   for(const x of xTicks[level])gridLine('x',x,level);
   for(const y of yTicks[level])gridLine('y',y,level);
  }
 }
 if(axes){
  if(l<=0&&r>=0)gridLine('x',0,'axis');
  if(b<=0&&t>=0)gridLine('y',0,'axis');
 }
 const analysis=survey(g);
 const result={curves:omitExcludedSegments(g,plot(g),analysis),analysis};
 result.curves.forEach((curve,i)=>add('path',{d:curve.path,stroke:curve.color,'stroke-width':g.expressions[i].strokeWidth??2,fill:'none','stroke-linecap':'round'}));
 for(const a of result.analysis){if(g.flags.includes('asymptotes'))for(const v of a.algebra?.asymptotes||[]){if(v.kind==='vertical'&&v.x!==undefined&&v.x>=l&&v.x<=r)add('line',{x1:X(v.x),x2:X(v.x),y1:0,y2:400,stroke:g.expressions[a.index].color,'stroke-dasharray':'5 5',opacity:.7});else if(v.slope!==undefined&&v.intercept!==undefined)add('line',{x1:0,x2:600,y1:Y(v.slope*l+v.intercept),y2:Y(v.slope*r+v.intercept),stroke:g.expressions[a.index].color,'stroke-dasharray':'5 5',opacity:.7});}if(g.flags.includes('symmetry'))for(const v of a.algebra?.symmetry||[]){if(v.kind==='axis'&&v.x>=l&&v.x<=r)add('line',{x1:X(v.x),x2:X(v.x),y1:0,y2:400,stroke:'#9c86ce','stroke-dasharray':'4 4'});else if(v.kind==='center'&&v.y!==undefined&&v.x>=l&&v.x<=r&&v.y>=b&&v.y<=t)add('circle',{cx:X(v.x),cy:Y(v.y),r:5,fill:'#9c86ce'});}if(a.tangent){const v=a.tangent;add('line',{x1:0,y1:Y(v.y+v.slope*(l-v.x)),x2:600,y2:Y(v.y+v.slope*(r-v.x)),stroke:g.expressions[a.index].color,'stroke-dasharray':'6 4'});}}

 const xTolerance=pointTolerance(g.xRange),yTolerance=pointTolerance(g.yRange);
 const points=distinctGraphPoints(result.analysis.flatMap(a=>a.points.filter(p=>p.x>=l-xTolerance&&p.x<=r+xTolerance&&p.y>=b-yTolerance&&p.y<=t+yTolerance).map(p=>({...p,color:g.expressions[a.index].color}))),xTolerance,yTolerance);
 const markers=points.filter(p=>p.x>=l&&p.x<=r&&p.y>=b&&p.y<=t).map(point=>({x:X(point.x),y:Y(point.y),point}));
 const placed=markers.map(({x,y})=>({x:x-4,y:y-4,width:8,height:8}));
 const size=font/scale;
 const label=(x:number,y:number,caption:string,fontSize:number,point=false)=>{
  const position=positionGraphLabel(x,y,Math.ceil(caption.length*fontSize*.66),fontSize*1.23,placed);
  if(position)add('text',{x:position.x,y:position.y+fontSize,fill:'currentColor','font-size':fontSize,opacity:point ? .88 : .77,...(point?{'data-graph-point-label':caption}:{'data-graph-axis-label':caption})},caption);
 };
 if(axes){
  const centerX=Math.min(plotWidth,Math.max(0,X(0))),centerY=Math.min(plotHeight,Math.max(0,Y(0)));
  for(const x of xTicks.major)label(X(x),centerY,(xTicks.radians&&radianLabel(x))||displayGraphNumber(x,xTolerance),size);
  for(const y of yTicks.major)if(y!==0||!xTicks.major.includes(0))label(centerX,Y(y),displayGraphNumber(y,yTolerance),size);
 }
 for(const {x,y,point} of markers){
  add('circle',{cx:x,cy:y,r:4,fill:point.color,stroke:'currentColor','stroke-width':1});
 }
 for(const {x,y,point} of markers.slice(0,Math.max(1,Math.floor(plotWidth*scale/75)))){
  label(x,y,'('+displayGraphNumber(point.x,xTolerance)+'; '+displayGraphNumber(point.y,yTolerance)+')',size*.9,true);
 }

 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+plotWidth+' '+plotHeight+'" color="'+xml(foreground)+'">'+elements.join('')+'</svg>';
}
