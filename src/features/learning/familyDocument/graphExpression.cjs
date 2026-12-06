'use strict';
const {compile}=require('./graphCore.cjs');

const functions=new Set(['sin','cos','tan','asin','acos','atan','sqrt','cbrt','abs','exp','ln','log','floor','ceil','sign','sinh','cosh','tanh','if']);
const parameters=['a','b','c'];
const variables=new Set(['x','y','pi','e',...parameters]);
const fault=message=>{throw new Error(message);};

function convert(source,depth=0){
 if(depth>20)fault('Biểu thức lồng quá sâu.');
 let at=0,result='';
 const skip=()=>{while(/\s/.test(source[at]||'#'))at++;};
 const group=(open='{',close='}')=>{
  skip();
  if(source[at]!==open)fault('Thiếu nội dung trong ngoặc.');
  const begin=++at;
  let nesting=1;
  while(at<source.length){
   const char=source[at++];
   if(char===open)nesting++;
   if(char===close&&--nesting===0)return source.slice(begin,at-1);
   if(char!==close&&char!==open)continue;
  }
  return fault('Dấu ngoặc chưa khớp.');
 };
 const atom=()=>{
  skip();
  if(source[at]==='{')return convert(group(),depth+1);
  const match=/^[0-9a-z]/i.exec(source.slice(at));
  if(!match)fault('Còn ô công thức chưa nhập.');
  at++;
  return match[0];
 };
 while(at<source.length){
  if(result.length>240)fault('Biểu thức vượt quá giới hạn tính toán.');
  const char=source[at++];
  if(/\s/.test(char)){result+=' ';continue;}
  if(char==='{'){at--;result+='('+convert(group(),depth+1)+')';continue;}
  if(char==='^'){
   skip();
   const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(at));
   if(number){at+=number[0].length;result+='^('+number[0]+')';}
   else if(source[at]==='(')result+='^('+convert(group('(',')'),depth+1)+')';
   else result+='^('+atom()+')';
   continue;
  }
  if(char==='}'||char==='_')fault('Đồ thị chưa hỗ trợ chỉ số dưới hoặc ngoặc này.');
  if(char!=='\\'){result+=char;continue;}
  const command=/^[A-Za-z]+|^./.exec(source.slice(at));
  if(!command)fault('Biểu thức còn ký hiệu chưa hoàn chỉnh.');
  const name=command[0];
  at+=name.length;
  if(['left','right','mleft','mright','displaystyle',',',';','!',' '].includes(name))continue;
  if(['frac','dfrac','tfrac'].includes(name)){result+='(('+atom()+')/('+atom()+'))';continue;}
  if(name==='sqrt'){
   skip();
   const n=source[at]==='['?group('[',']'):'2',body=atom();
   if(n==='2')result+='sqrt('+body+')';
   else if(n==='3')result+='cbrt('+body+')';
   else if(/^(?:[4-9]|1[0-2])$/.test(n)){
    const power=n+'^(-1)';
    result+=Number(n)%2?'(sign('+body+')*abs('+body+')^('+power+'))':'(('+body+')^('+power+'))';
   }else fault('Bậc căn cần là số nguyên từ 2 đến 12.');
   continue;
  }
  if(name==='begin'){
   if(group()!=='cases')fault('Kiểu công thức này chưa vẽ được.');
   const end=source.indexOf('\\end{cases}',at);
   if(end<0)fault('Hàm từng đoạn còn thiếu phần kết thúc.');
   const rows=source.slice(at,end).split(/\\\\/).map(row=>row.split('&'));
   if(rows.length<2||rows.length>4||rows.some(row=>row.length!==2))fault('Hàm từng đoạn cần 2 đến 4 hàng gồm biểu thức và điều kiện.');
   let otherwise='(0/0)';
   for(let i=rows.length-1;i>=0;i--){
    const value=convert(rows[i][0],depth+1);
    const condition=convert(rows[i][1],depth+1);
    if(i===rows.length-1&&['','else','otherwise'].includes(condition)){otherwise=value;continue;}
    const comparison=/^([^<>]+)(<=|>=|<|>)([^<>]+)$/.exec(condition);
    if(!comparison)fault('Điều kiện từng đoạn cần một dấu <, ≤, > hoặc ≥.');
    const [,a,op,b]=comparison;
    otherwise=op.length===1?'if('+a+op+b+','+value+','+otherwise+')':'if('+a+(op[0]==='<'?'>':'<')+b+','+otherwise+','+value+')';
   }
   result+=otherwise;
   at=end+'\\end{cases}'.length;
   continue;
  }
  if(['operatorname','mathrm','text','mathit'].includes(name)){result+=convert(group(),depth+1);continue;}
  const symbols={cdot:'*',times:'*',div:'/',pi:'pi ',le:'<=',leq:'<=',ge:'>=',geq:'>=',lvert:'|',rvert:'|',vert:'|',lparen:'(',rparen:')'};
  if(Object.hasOwn(symbols,name)){result+=symbols[name];continue;}
  if(functions.has(name)){result+=name+' ';continue;}
  if(name==='placeholder')fault('Còn ô công thức chưa nhập.');
  fault('Có ký hiệu chưa được Bloom Graph hỗ trợ.');
 }
 let absolute=false;
 const normalized=result.replace(/\|/g,()=>{absolute=!absolute;return absolute?'abs(':')';});
 if(absolute)fault('Thiếu dấu đóng giá trị tuyệt đối.');
 if(normalized.length>240)fault('Biểu thức vượt quá giới hạn tính toán.');
 return normalized;
}

function splitAdjacentVariables(source){
 return source.replace(/(\d+(?:\.\d+)?[eE][+-]?\d+)|([a-z]+(?:\s+[a-z]+)*)/gi,(_match,scientific,words)=>{
  if(scientific)return scientific;
  return words.trim().split(/\s+/).map(word=>{
   if(functions.has(word)||variables.has(word)||word==='f')return word;
   if(/^[abcxye]+$/.test(word))return [...word].join('*');
   // MathLive permits a single argument before an explicit delimiter is entered.
   const applied=/^(sin|cos|tan|ln|log|exp|abs)([abcxye])$/.exec(word);
   if(applied)return applied[1]+'('+applied[2]+')';
   return fault('Tên “'+word+'” chưa được hỗ trợ. Dùng x, y, a, b, c hoặc hàm trong danh sách.');
  }).reduce((expression,word)=>{
   if(functions.has(expression)&&variables.has(word))return expression+'('+word+')';
   return expression?expression+'*'+word:word;
  },'');
 });
}

function parsed(source){
 if(typeof source!=='string'||!source.trim())fault('Hãy nhập một hàm số hoặc phương trình.');
 if(source.length>720)fault('Biểu thức quá dài. Hãy chia thành nhiều hàm.');
 const cleaned=convert(source.replace(/[−–]/g,'-').replace(/[×·]/g,'*').replace(/÷/g,'/').replace(/π/g,'pi ').replace(/²/g,'^2').replace(/³/g,'^3').replace(/≤/g,'<=').replace(/≥/g,'>='));
 let expression=splitAdjacentVariables(cleaned).replace(/\s+/g,'');
 if(expression.startsWith('y=')&&/(?:^|[^a-z])y(?![a-z])/.test(expression.slice(2)))expression='(y)='+expression.slice(2);
 if(expression.length>240)fault('Biểu thức vượt quá giới hạn tính toán.');
 const compiled=compile(expression);
 const used=new Set();
 // The bounded parser has already verified the formula. Only AST variables
 // can provide parameters, so function names and constants are never sliders.
 function inspect(node){
  if(!node||typeof node!=='object')return;
  if(node.op==='var'&&parameters.includes(node.a))used.add(node.a);
  inspect(node.a);inspect(node.b);inspect(node.c);
 }
 inspect(compiled.ast);
 return {expression,parameters:parameters.filter(parameter=>used.has(parameter)),compiled};
}

function parseGraphExpression(source){
 try{const result=parsed(source);return {ok:true,...result};}
 catch(error){return {ok:false,message:error.message==='GRAPH_INVALID_EXPRESSION'?'Biểu thức chưa đúng cú pháp. Kiểm tra dấu ngoặc, hàm số và tử/mẫu số.':error.message};}
}

function graphExpressionTex(expression){
 let out='';
 const exponentStack=[];
 const fences=[];
 for(let i=0;i<expression.length;i++){
  const char=expression[i];
  if(char==='^'){
   const number=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)/.exec(expression.slice(i+1));
   if(number){out+='^{'+number[0]+'}';i+=number[0].length;continue;}
  }
  if(char==='^'&&expression[i+1]==='('){out+='^{';exponentStack.push(0);i++;continue;}
  const level=exponentStack.length-1;
  if(level>=0&&char==='(')exponentStack[level]++;
  if(level>=0&&char===')'){
   if(exponentStack[level]===0){exponentStack.pop();out+='}';continue;}
   exponentStack[level]--;
  }
  if(char==='('){
   const fn=/(?:^|[^a-z])(?:sin|cos|tan|log|ln)$/.test(expression.slice(0,i));
   fences.push(fn);out+=fn?'\\left(':'(';continue;
  }
  if(char===')'){out+=fences.pop()?'\\right)':')';continue;}
  out+=char==='*'?(/[0-9abc]/.test(expression[i-1]||'')&&/[xy]/.test(expression[i+1]||'')?'':'\\cdot '):char;
 }
 return out.replace(/\b(sin|cos|tan|ln|log|exp|pi)\b/g,'\\$1 ');
}

function evaluateGraphNumber(source){
 const result=parseGraphExpression(source);
 if(!result.ok)return null;
 if(!/^[\d\s.()+\-*/^]+$/.test(result.expression))return null;
 const value=result.compiled.eval(0);
 return Number.isFinite(value)?value:null;
}

function graphHasData(compiled,params){
 const dependsOnCoordinates=node=>node&&typeof node==='object'&&(node.op==='var'&&['x','y'].includes(node.a)||dependsOnCoordinates(node.a)||dependsOnCoordinates(node.b)||dependsOnCoordinates(node.c));
 function finiteWhereDefined(node){
  if(!node||typeof node!=='object')return true;
  if(!dependsOnCoordinates(node))return Number.isFinite(evaluateNode(node,0,params));
  if(node.op==='if')return true; // individual pieces can have limited domains
  if(node.op==='/'){
   if(!dependsOnCoordinates(node.b)&&evaluateNode(node.b,0,params)===0)return false;
   if(node.b.op==='-'&&nodeExpression(node.b.a)===nodeExpression(node.b.b))return false;
  }
  return finiteWhereDefined(node.a)&&finiteWhereDefined(node.b)&&finiteWhereDefined(node.c);
 }
 if(!dependsOnCoordinates(compiled.ast))return Number.isFinite(compiled.eval(0,0,params));
 return finiteWhereDefined(compiled.ast);
}

function nodeExpression(node){
 if(node.op==='num'||node.op==='var')return String(node.a);
 if(node.op==='pos'||node.op==='neg')return '('+(node.op==='neg'?'-':'+')+nodeExpression(node.a)+')';
 if(node.op==='if')return 'if('+[node.a,node.b,node.c].map(nodeExpression).join(',')+')';
 if(node.op==='fn')return node.a+'('+nodeExpression(node.b)+')';
 return '('+nodeExpression(node.a)+node.op+nodeExpression(node.b)+')';
}
function evaluateNode(node,x,params){
 try{return compile(nodeExpression(node)).eval(x,0,params);}catch{return NaN;}
}

function crossesPieceBoundary(compiled,params){
 const conditions=[];
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.op==='if'){
   try{conditions.push(compile(nodeExpression(node.a)));}catch{/* Preserve the engine path if the expanded condition exceeds its input budget. */}
  }
  visit(node.a);visit(node.b);visit(node.c);
 }
 visit(compiled.ast);
 return (start,end)=>conditions.some(condition=>{
  const before=condition.eval(start,0,params),after=condition.eval(end,0,params);
  if(before===after)return false;
  let left=start,right=end;
  for(let step=0;step<16;step++){
   const middle=(left+right)/2;
   if(condition.eval(middle,0,params)===before)left=middle;
   else right=middle;
  }
  const first=compiled.eval(left,0,params),second=compiled.eval(right,0,params);
  return !Number.isFinite(first)||!Number.isFinite(second)||Math.abs(first-second)>1e-4*Math.max(1,Math.abs(first),Math.abs(second));
 });
}

function tangentPoleGuards(ast){
 const argumentsOfTan=[];
 function visit(node){
  if(!node||typeof node!=='object')return;
  if(node.op==='fn'&&node.a==='tan'){
   try{argumentsOfTan.push(compile(nodeExpression(node.b)));}catch{/* The plot still applies its jump checks. */}
  }
  visit(node.a);visit(node.b);visit(node.c);
 }
 visit(ast);
 return argumentsOfTan;
}

function omitExcludedSegments(graph,curves,analysis){
 return curves.map((curve,index)=>{
  const expression=graph.expressions[index].expression;
  const excluded=analysis[index]?.algebra?.excluded??[];
  const compiled=/\b(?:if|tan)\(/.test(expression)?compile(expression):null;
  const explicit=compiled?.mode==='explicit'?compiled:null;
  const checkBoundary=explicit&&/\bif\(/.test(expression)?crossesPieceBoundary(explicit,graph.params):null;
  const tangents=explicit?tangentPoleGuards(explicit.ast):[];
  const crossesPole=(a,b)=>tangents.some(argument=>{
   const cos=x=>Math.cos(argument.eval(x,0,graph.params));
   const values=[a,(a+b)/2,b].map(cos);
   return values.some(v=>Math.abs(v)<1e-10)||values[0]*values[1]<0||values[1]*values[2]<0;
  });
  if(!excluded.length&&!checkBoundary&&!tangents.length)return curve;
  const [low,high]=graph.xRange;
  const pixels=excluded.map(value=>(value-low)/(high-low)*600);
  const toDomain=value=>low+value/600*(high-low);
  const path=curve.path.match(/M[^M]+/g)?.filter(segment=>{
   const [,start,end]=/^M(-?\d+(?:\.\d+)?) [^L]+L(-?\d+(?:\.\d+)?)/.exec(segment)||[];
   if(start===undefined)return true;
   const left=Math.min(+start,+end),right=Math.max(+start,+end);
   return !pixels.some(x=>x>=left-.01&&x<=right+.01)&&!checkBoundary?.(toDomain(left),toDomain(right))&&!crossesPole(toDomain(left),toDomain(right));
  }).map(segment=>segment.trimEnd()).join(' ')??'';
  return {...curve,path};
 });
}

module.exports={graphExpressionTex,parseGraphExpression,evaluateGraphNumber,graphHasData,omitExcludedSegments};
