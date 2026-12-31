import { createRequire } from 'node:module'; import { writeFileSync } from 'node:fs';
const A=new URL('../../v3/assets/', import.meta.url).pathname, require=createRequire(A+'x.js');
globalThis.window=globalThis; globalThis.FaceParts=require(A+'face_parts.js');
const stub=()=>new Proxy({}, {get:(t,k)=>(k in t?t[k]:()=>stub()),set:(t,k,v)=>((t[k]=v),true)}); globalThis.document={createElement:()=>({width:0,height:0,getContext:stub})};
const {bodyOf,curveShape}=await import(A+'guitar_shapes.js'),{realNeck}=await import(A+'guitar_neck.js'),{soundOf}=await import(A+'instrument_sound.js'),{GRETSCHES}=await import(A+'guitar_rules.js');
// グレッチの絵は 1mm = 0.000885、ほかは 1mm = 1/920
const out={};
for(const [pre,list] of [['gt',FaceParts.F_HOLES.gtShape],['ba',FaceParts.F_HOLES.baShape]]) for(const i of list){
 const p={[pre+'Shape']:i,[pre+'FHole']:1,real:true,...(pre==='ba'?{baPuF:0,baPuR:0}:{})}; const body=bodyOf(p,pre==='ba'),neck=realNeck(pre,i,body);let s;try{s=soundOf(p,pre)}catch(e){console.log(pre,i,e.message)}
 const c=body.curves, mm=s.scale*1000/(neck.string*c.scale/1000); // 絵の長さ→mm
 const poly=(d)=>curveShape(d,c.scale).getPoints(24).map((v)=>[+(v.x*mm).toFixed(1),+((v.y-body.bridge)*mm).toFixed(1)]);
 const ol=poly(c.outline||c.body); const xs=ol.map(v=>v[0]),ys=ol.map(v=>v[1]);
 out[pre+i]={outline:ol,holes:c.fHoles.paths.map(poly),painted:!!c.fHoles.painted,thick:pre==='gt'&&GRETSCHES.includes(i)?body.thickness/.000885:(body.thickness||.049)*920,pickups:s.pickups.map(u=>+u.y.toFixed(1)),scale:s.scale*1000,frame:s.frame};
 console.log(pre+i,'幅',(Math.max(...xs)-Math.min(...xs)).toFixed(0),'長',(Math.max(...ys)-Math.min(...ys)).toFixed(0),'y',Math.min(...ys),Math.max(...ys),'穴',c.fHoles.paths.length,out[pre+i].painted,'厚',out[pre+i].thick.toFixed(0),'PU',s.pickups.map(u=>u.y.toFixed(0)).join(),s.frame.hollow,s.woods.body);
}
writeFileSync('geo.json',JSON.stringify(out));
