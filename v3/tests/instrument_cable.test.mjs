// シールドの線が止まること（止まらないと、描き続けて重くなる）。実行: node v3/tests/instrument_cable.test.mjs
const n=()=>({setAttribute(){},toggleAttribute(){},append(){},style:{setProperty(){}}});
globalThis.document={createElementNS:n};globalThis.matchMedia=()=>({matches:false});
let q=[];globalThis.requestAnimationFrame=f=>{q.push(f);return q.length};globalThis.cancelAnimationFrame=()=>{};
let now=0;globalThis.performance={now:()=>now};
const {createCable}=await import('../assets/instrument_cable.js');
for (const [name,a,b] of [['pc',{x:900,y:300,bx:920,by:300,size:1,gx:930,gy:200},{x:300,y:100,bx:310,by:100,size:1}],['sp',{x:240,y:713,bx:241,by:716,size:.43,gx:280,gy:735},{x:190,y:109,bx:196,by:106,size:.38}],['床',{x:900,y:500,bx:920,by:500,size:1,gx:930,gy:400,floor:640},{x:300,y:200,bx:310,by:200,size:1,floor:560}],['jacks',{x:195,y:904,bx:195,by:884,size:1,hidden:true},{x:195,y:633,bx:195,by:696,size:1.4,loose:true}]]){

  const c=createCable();q=[];c.pull(a,b);let f=0;const run=()=>{while(q.length&&f<3000){const x=q.shift();now+=16.7;f++;x(now)}};run();const first=f;f=0;
 c.pull({...a,bx:a.bx+40,x:a.x+40},b);run();const ok = first < 300 && f < 300;
  console.log(`  ${ok ? 'ok ' : '失敗'}  シールド: ${name} は5秒以内に止まる`);
  if (!ok) process.exitCode = 1;
}
