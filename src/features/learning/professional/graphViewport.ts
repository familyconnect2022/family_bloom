import {compile,validGraph,type GraphValue} from '../familyDocument/graphCore.cjs';

export const plotWidth=600,plotHeight=400;
export const gridModes={smart:'Thông minh',detailed:'Chi tiết',minimal:'Tối giản'} as const;
export type GridMode=keyof typeof gridModes;
export type PlotPoint={x:number;y:number};
export type Viewport=Pick<GraphValue,'xRange'|'yRange'>;
type Range=GraphValue['xRange'];
const hasTrig=(g:GraphValue)=>g.expressions.some(({expression})=>/\b(?:sin|cos|tan)\(/.test(expression));
const span=([min,max]:Range)=>max-min;
const expand=(range:Range,width:number):Range=>{
 const center=(range[0]+range[1])/2;
 return [center-width/2,center+width/2];
};

export function graphProjection(g:Viewport){
 const [l,r]=g.xRange,[b,t]=g.yRange;
 return {
  X:(x:number)=>(x-l)/(r-l)*plotWidth,Y:(y:number)=>(t-y)/(t-b)*plotHeight,
  xAt:(x:number)=>l+x/plotWidth*(r-l),yAt:(y:number)=>t-y/plotHeight*(t-b),
  visible:({x,y}:PlotPoint)=>x>=l&&x<=r&&y>=b&&y<=t,
 };
}

export function equalGraphScale(g:GraphValue):GraphValue{
 if(!g.expressions.some(({expression})=>compile(expression).mode==='implicit'))return g;
 const units=Math.min(2e6/plotWidth,Math.max(span(g.xRange)/plotWidth,span(g.yRange)/plotHeight));
 const fit=(range:Range,size:number):Range=>{
  const width=units*size;
  const low=Math.min(1e6-width,Math.max(-1e6,expand(range,width)[0]));
  return [low,low+width];
 };
 return {...g,xRange:fit(g.xRange,plotWidth),yRange:fit(g.yRange,plotHeight)};
}

export function automaticGraphViewport(g:GraphValue):Viewport{
 const curves=g.expressions.map(({expression})=>compile(expression));
 const trig=hasTrig(g),implicit=curves.some(curve=>curve.mode==='implicit');
 let xRange:Range=trig?[-2*Math.PI,2*Math.PI]:[-6,6];
 if(implicit){
  const bounds=equalGraphScale({...g,xRange,yRange:[-6,6]});
  // Look outwards for contours that are larger than the default window.
  for(const factor of [1,4,16,64]){
   const xRange=expand(bounds.xRange,span(bounds.xRange)*factor),yRange=expand(bounds.yRange,span(bounds.yRange)*factor);
   const visible=curves.filter(curve=>curve.mode==='implicit').every(curve=>{
    let min=Infinity,max=-Infinity;
    for(let j=0;j<=20;j++)for(let i=0;i<=20;i++){
     const v=curve.eval(xRange[0]+i*span(xRange)/20,yRange[0]+j*span(yRange)/20,g.params);
     if(Number.isFinite(v)){min=Math.min(min,v);max=Math.max(max,v);}
    }
    return min<0&&max>0;
   });
   if(visible||factor===64)return {xRange,yRange};
  }
 }
 if(curves.length===1&&!trig){
  const f=(x:number)=>curves[0].eval(x,0,g.params);
  const c=f(0),a=(f(1)+f(-1))/2-c,b=(f(1)-f(-1))/2;
  const close=(x:number)=>Math.abs(f(x)-(a*x*x+b*x+c))<=1e-10*Math.max(1,Math.abs(f(x)));
  if(Math.abs(a)>1e-8&&[-2,-.5,.5,2,3].every(close)){
   const vertex=-b/(2*a);
   if(Math.abs(vertex)<1000)xRange=[Math.min(-1,vertex-3),Math.max(1,vertex+3)];
  }
 }
 const bounded=curves.map(curve=>{
  const samples=Array.from({length:241},(_,i)=>curve.eval(xRange[0]+i*span(xRange)/240,0,g.params)).filter(Number.isFinite).sort((a,b)=>a-b);
  const trim=(samples.length-1)*.08;
  // Retain the measured extrema of bounded trigonometric curves. Use robust
  // bounds for rapidly growing functions and poles to keep useful ink visible.
  const margin=trig&&!g.expressions.some(e=>/\btan\(|\//.test(e.expression))?0:Math.max(0,Math.floor(trim));
  return [samples[margin],samples[samples.length-1-margin]];
 }).flat().filter(Number.isFinite);
 const low=Math.max(-999000,Math.min(0,...bounded)),high=Math.min(999000,Math.max(0,...bounded));
 const pad=Math.min(800,Math.max(.45,(high-low)*.14));
 return {xRange,yRange:[low-pad,high+pad]};
}

export function movedGraphViewport(g:GraphValue,scale:number,anchor={x:plotWidth/2,y:plotHeight/2},next=anchor):Viewport|null{
 const base=equalGraphScale(g),projection=graphProjection(base);
 const width=span(base.xRange)*scale,height=span(base.yRange)*scale;
 const l=projection.xAt(anchor.x)-next.x/plotWidth*width;
 const t=projection.yAt(anchor.y)+next.y/plotHeight*height;
 const viewport:Viewport={xRange:[l,l+width],yRange:[t-height,t]};
 return validGraph({...g,...viewport})?viewport:null;
}

export function radianLabel(value:number){
 const halves=Math.round(value/Math.PI*2);
 if(Math.abs(value-halves*Math.PI/2)>1e-9||halves===0)return null;
 const magnitude=Math.abs(halves),whole=magnitude%2===0,n=whole?magnitude/2:magnitude;
 return (halves<0?'−':'')+(n===1?'':n)+'π'+(whole?'':'/2');
}

const gridOptions={smart:{target:7,gap:44,minor:13},detailed:{target:9,gap:36,minor:9},minimal:{target:5,gap:67,minor:Infinity}};
function decimalSteps(ideal:number){
 const order=Math.floor(Math.log10(ideal));
 return [order-1,order,order+1].flatMap(power=>[1,2,5].map(n=>n*10**power));
}
function multiples(range:Range,step:number){
 const first=Math.ceil(range[0]/step-1e-9),last=Math.floor(range[1]/step+1e-9);
 return Array.from({length:Math.max(0,Math.min(last-first+1,90))},(_,i)=>(first+i)*step);
}

export function graphTicks(g:GraphValue,axis:'x'|'y',pixels:number,font:number,mode:GridMode,previous?:number){
 const range=axis==='x'?g.xRange:g.yRange,rangeSpan=span(range),options=gridOptions[mode];
 const horizontal=axis==='x',radians=horizontal&&hasTrig(g);
 const estimatedWidth=Math.max(font*3.6,...range.map(value=>font*.68*Number(value.toPrecision(4)).toString().length));
 const gap=Math.max(options.gap,horizontal?estimatedWidth+font*.55:font*1.5);
 const target=Math.min(options.target,Math.max(2,pixels/gap));
 const ideal=rangeSpan/target;
 const radiansUseful=radians&&ideal>=Math.PI/3&&ideal<=Math.PI*2.5;
 const keepUnit=!horizontal&&hasTrig(g)&&range[0]<-1&&range[1]>1&&ideal>=.27&&ideal<=1.35&&pixels/rangeSpan>=font*1.25;
 const choices=radiansUseful?[Math.PI/2,Math.PI,2*Math.PI,4*Math.PI]:decimalSteps(ideal);
 const best=keepUnit?1:choices.find(step=>step>=ideal*.88)??choices.at(-1)!;
 // Allow a small interval of zoom without changing the set of major lines.
 const previousFits=previous!==undefined&&choices.includes(previous)&&rangeSpan/previous<=target*1.24&&rangeSpan/previous>=target*.59;
 const step=keepUnit?1:previousFits?previous:best;
 const major=multiples(range,step);
 const subdivisions=step===Math.PI/2?2:radiansUseful?2:mode==='detailed'?5:step/10**Math.floor(Math.log10(step))===5?5:2;
 const minorStep=step/subdivisions;
 const minor=pixels*minorStep/rangeSpan>=options.minor?multiples(range,minorStep).filter(n=>Math.abs(n/step-Math.round(n/step))>1e-7):[];
 return {step,major,minor,radians:radiansUseful};
}
