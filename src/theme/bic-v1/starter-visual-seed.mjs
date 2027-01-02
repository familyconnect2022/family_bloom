// CORE-04 isolated visual seed authoring; no runtime admission.
export function makeStarterVisualSeed(base){
 const d=JSON.parse(JSON.stringify(base));
 const c=k=>({token:"color."+k});
 const t=d.tokens.color;
 const mix=(a,b,w)=>"#"+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-w)+parseInt(b.slice(i,i+2),16)*w).toString(16).padStart(2,"0")).join("");
 for(const [name,a,b,w] of [["hover","surface","primary",.08],["pressed","surface","primary",.16],["disabled","surface","page",.5]])t[name]=Object.fromEntries(["light","dark"].map(m=>[m,mix(t[a][m],t[b][m],w)]));
 const set=(cid,style,states={})=>{const cl=d.classes[cid];if(!cl)throw Error("missing "+cid);cl.style={...cl.style,...style};cl.states={...cl.states,...states};};
 const buttonStates={hover:{style:{background:c("hover"),foreground:c("text")}},pressed:{style:{background:c("pressed"),foreground:c("text")}},loading:{style:{border:c("focus")}},disabled:{style:{background:c("disabled"),foreground:c("text")}}};
 for(const cid of ["button.primary","button.secondary","button.ghost","button.icon","button.back"]){
  const primary=cid==="button.primary",ghost=cid==="button.ghost",icon=cid==="button.icon"||cid==="button.back";
  set(cid,{background:c(primary?"primary":ghost?"page":"surface"),foreground:c(primary?"onprimary":"text"),border:c(ghost?"page":"focus"),radius:icon?24:16,padding:icon?8:12,fontWeight:"600",minHeight:48},buttonStates);
 }
 set("card.standard",{radius:20,padding:16,gap:12});
 set("input.outlined",{radius:16,minHeight:48,padding:12},{hover:{style:{background:c("hover")}},disabled:{style:{background:c("disabled")}},readOnly:{style:{background:c("disabled")}}});
 set("text.heading",{fontSize:24,fontWeight:"700",padding:0});
 set("text.body",{fontSize:16,fontWeight:"400",padding:0});
 set("status.toast",{radius:12,padding:12},{error:{style:{border:c("error")}}});
 return d;
}
