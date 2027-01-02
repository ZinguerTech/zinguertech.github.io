// Carga fichas en la app del taller. Uso:
//   node claude.mjs lista                       fichas cargadas
//   node claude.mjs ficha <id>                  una ficha, para editarla y volver a mandarla
//   node claude.mjs enviar <archivo.json>       muestra qué cambiaría, sin tocar nada
//   node claude.mjs enviar <archivo.json> --si  lo manda a la app
//   node claude.mjs volver <id> <version> --si  vuelve a una versión anterior
//   node claude.mjs hojas <id> [hoja1.png hoja2.png ...] [--metros=66.71] [--lonja=69.46] [--chapas=15] [--estado=vigente|revision] [--trabajo=...] [--fecha=...] [--calibre=24] [--si]
//                                               la ficha se ve tal cual esas hojas, en ese orden. Sin hojas, cambia solo los datos
//   node claude.mjs hojas <id nuevo> hoja1.png ... --nueva --cliente=... --trabajo=... --fecha=2027-01-01 --material=... --calibre=24 --metros= --chapas= [--armado] [--estado=vigente]
//   node claude.mjs archivar <id> [<id> ...] [--si]  deja de verse en el taller. Eliminar del todo, solo Luis desde su app
//   node claude.mjs datos                       fichas, tiempos, horarios y notas en JSON
// La clave sale de la variable TALLER_CLAVE del entorno. Nunca escribirla en otro lado.
import fs from 'node:fs';
const cfg={"apiKey":"AIzaSyDkzdDsdFu0gDjvlYZ7YHQMpcpojlfcU7Q","authDomain":"taller-zinguertech.firebaseapp.com","projectId":"taller-zinguertech","storageBucket":"taller-zinguertech.firebasestorage.app","messagingSenderId":"386071818151","appId":"1:386071818151:web:32720b99d09272172d1082","prueba":false},S={fichas:[],avance:[]};const ficha=id=>S.fichas.find(f=>f.id===id);
const p2=n=>String(n).padStart(2,'0');
const dec=(n,d=1)=>(+n||0).toLocaleString('es-AR',{maximumFractionDigits:d});
const cm=n=>dec(n,2),suma1=a=>a.reduce((x,y)=>x+y,0);
const mala=v=>!(v>0);
const altoL=l=>Math.max(suma1(l.izq),l.der?suma1(l.der):0),r2=x=>Math.round(x*100)/100;
const calibre=m=>'N° '+m.calibre+(m.confirmar?' (a confirmar)':'');
function acomoda(f){for(const c of new Set(f.lonjas.filter(l=>!mala(l.chapa)).map(l=>l.chapa))){const ls=f.lonjas.filter(l=>l.chapa===c);if(ls.some(l=>l.largo>244))return'Una lonja no puede pasar los 244 cm de largo.';
    const filas=new Map();for(const l of ls){const k=l.pos?l.pos[1]:'n'+l.id;filas.set(k,[...(filas.get(k)||[]),l])}let y=0;
    for(const[,r]of[...filas].sort((a,b)=>(typeof a[0]==='string')-(typeof b[0]==='string')||a[0]-b[0])){let x=0,al=0;for(const l of r.sort((a,b)=>(a.pos?.[0]||0)-(b.pos?.[0]||0))){l.pos=[Math.round(x*100)/100,Math.round(y*100)/100];x+=l.largo;al=Math.max(al,suma1(l.izq),l.der?suma1(l.der):0)}if(x>244.001)return`En la chapa ${c}, la fila de ${r.map(l=>l.codigo).join(' y ')} suma ${cm(x)} cm de largo y la chapa tiene 244. Pasá una a otra chapa.`;y+=al}
    if(y>122.001)return`La chapa ${c} no alcanza: las lonjas suman ${cm(y)} cm de ancho y la chapa tiene 122. Pasá alguna a otra chapa.`}}
function ubica(f,l){const a=altoL(l),otras=f.lonjas.filter(x=>x!==l&&x.pos&&!mala(x.chapa)),M=Math.max(0,...otras.map(x=>x.chapa));
  for(let c=1;c<=M+1;c++){const fs=new Map();for(const x of otras)if(x.chapa===c)fs.set(x.pos[1],[...(fs.get(x.pos[1])||[]),x]);let y=0;
    for(const[py,r]of[...fs].sort((p,q)=>p[0]-q[0])){const al=Math.max(...r.map(altoL)),us=suma1(r.map(x=>x.largo));if(a<=al+.001&&us+l.largo<=244.001){l.chapa=c;l.pos=[r2(us),py];return}y=Math.max(y,py+al)}
    if(y+a<=122.001){l.chapa=c;l.pos=[0,r2(y)];return}}}
const ava=id=>S.avance.find(a=>a.id===id)||{id,etapas:{}};
function difs(a,b){const o=[],N={cliente:'Cliente',direccion:'Dirección',trabajo:'Trabajo',metros:'Metros terminados'},t=v=>typeof v==='number'?cm(v):v||'sin dato';
  for(const k in N)if(a[k]!==b[k])o.push(`${N[k]}: ${t(a[k])} pasa a ${t(b[k])}`);
  if(a.material.tipo!==b.material.tipo)o.push(`Material: ${a.material.tipo} pasa a ${b.material.tipo}`);if(calibre(a.material)!==calibre(b.material))o.push(`Calibre: ${calibre(a.material)} pasa a ${calibre(b.material)}`);
  if(a.estado!==b.estado)o.push(b.estado==='archivada'?'Ficha archivada':b.estado==='revision'?'Medidas a confirmar, no cortar':'Medidas confirmadas, lista para cortar');
  if(b.hojas){if(JSON.stringify(a.hojas)!==JSON.stringify(b.hojas))o.push(`Ficha ${a.hojas?'cambiada':'nueva'}: mirá las ${b.hojas.length} hojas`);if((a.material.chapas||0)!==(b.material.chapas||0))o.push(`Chapas a bajar: ${a.material.chapas||'sin dato'} pasa a ${b.material.chapas||'sin dato'}`);return o}if(a.hojas){o.push('La ficha vuelve a mostrarse por piezas');return o}
  const av=ava(a.id),ya=l=>av.chapas?.[l.chapa]?'. Ojo, ya estaba cortada':'';
  for(const l of b.lonjas){const v=a.lonjas.find(x=>x.id===l.id);if(!v){o.push(`Nueva: ${l.codigo}, ${ancho(l)} × ${cm(l.largo)} cm, chapa ${l.chapa}`);continue}const d=[];
    if(v.codigo!==l.codigo)d.push('antes se llamaba '+v.codigo);const fo=x=>JSON.stringify([x.izq.length,x.dirs,x.angs]);if(fo(v)!==fo(l))d.push('cambió la forma del plegado, ahora '+l.izq.map(cm).join(' / '));if(v.izq.length===l.izq.length)for(const q of['izq','der'])if(l[q]&&v[q])l[q].forEach((m,i)=>{if(m!==v[q][i])d.push(`medida ${i+1}${l.der?(q==='izq'?' arriba':' abajo'):''} de ${cm(v[q][i])} a ${cm(m)}`)});
    if(JSON.stringify(v.marcas)!==JSON.stringify(l.marcas))d.push('puntas '+(l.marcas||[]).join(' y '));if(v.largo!==l.largo)d.push(`largo de ${cm(v.largo)} a ${cm(l.largo)}`);if(v.chapa!==l.chapa)d.push(`va en la chapa ${l.chapa}, no en la ${v.chapa}`);if(d.length)o.push(l.codigo+': '+d.join(', ')+ya(v))}
  for(const v of a.lonjas)if(!b.lonjas.some(l=>l.id===v.id))o.push('Se saca '+v.codigo+ya(v));return o}
const docHoja=(f,n,x)=>({tipo:'hoja',version:1,ficha:f.id,n,w:x.w,h:x.h,img:x.img,cliente:f.cliente,trabajo:'Hoja '+n,fecha:f.fecha,estado:'archivada',unidad:'m',metros:0,material:{tipo:'',calibre:'',chapas:0},etapas:[],lonjas:[],historial:[]});
function conHojas(f,hojas,d){const n=JSON.parse(JSON.stringify(f));for(const k of['tramos','retazos','tapas','metrosLonja','aclaraciones','imagenes'])delete n[k];n.hojas=hojas;n.lonjas=[];n.metros=d.metros;n.material.chapas=d.chapas;n.estado=d.estado;return n}
function revisa(x){const t=(v,n=200)=>String(v??'').slice(0,n),N=v=>typeof v==='number'&&v>0&&v<1e5,mal=m=>{throw Error((x?.cliente?t(x.cliente,40)+': ':'')+m)};
  if(!x||typeof x!=='object'||!/^[\w-]{3,80}$/.test(x.id||''))mal('falta el id de la ficha');if(!x.cliente)mal('falta el cliente');if(!/^\d{4}-\d\d-\d\d$/.test(x.fecha||''))mal('la fecha va como 2026-12-30');if(!N(x.metros))mal('faltan los metros');if(!Array.isArray(x.lonjas)||!x.lonjas.length)mal('no tiene lonjas');
  const ids=new Set(),lonjas=x.lonjas.map(l=>{const c=t(l.codigo,30);if(!/^[\w-]{1,80}$/.test(l.id||'')||ids.has(l.id))mal('hay una lonja sin id propio ('+c+')');ids.add(l.id);const ar=a=>Array.isArray(a)&&a.length>1&&a.every(N);if(!c||!ar(l.izq)||l.der&&(!ar(l.der)||l.der.length!==l.izq.length)||!N(l.largo)||l.largo>244||altoL(l)>122)mal('revisar las medidas de '+(c||'una lonja'));if(l.chapa!=null&&(!N(l.chapa)||l.chapa%1))mal('chapa incorrecta en '+c);
    const nn=(a,f)=>Array.isArray(a)&&a.length===l.izq.length&&a.every(f)?a:null,num=v=>typeof v==='number'&&isFinite(v),o={id:l.id,codigo:c,pieza:t(l.pieza||'Pieza',60),izq:l.izq,largo:l.largo,chapa:l.chapa??null};
    if(l.der)o.der=l.der;for(const k of['dirs','lado','vis'])if(nn(l[k],num))o[k]=l[k];if(nn(l.angs,a=>typeof a==='string'))o.angs=l.angs.map(a=>t(a,30));if(l.plantilla)o.plantilla=true;if(l.nota)o.nota=t(l.nota);if(l.tramo)o.tramo=t(l.tramo,40);if(Array.isArray(l.marcas)&&l.marcas.length===2&&l.marcas.every(m=>m==='N'||m==='>'))o.marcas=l.marcas;if(o.chapa&&Array.isArray(l.pos)&&l.pos.length===2&&l.pos.every(num))o.pos=l.pos;return o});
  const f={id:x.id,version:1,estado:['vigente','archivada'].includes(x.estado)?x.estado:'revision',cliente:t(x.cliente,80),direccion:t(x.direccion),fecha:x.fecha,trabajo:t(x.trabajo),unidad:'m',orden:+x.orden||50,material:{tipo:t(x.material?.tipo||'Galvanizada',60),calibre:t(x.material?.calibre,10),confirmar:x.material?.confirmar!==false,chapas:0},metros:x.metros,etapas:[['corte','Corte','taller'],['plegado','Plegado','taller'],...(lonjas.some(l=>l.tramo)?[['armado','Armado','taller']]:[]),['colocacion','Colocación','obra']].map(([id,nombre,lugar])=>({id,nombre,lugar})),lonjas,historial:[]};
  if(Array.isArray(x.tramos))f.tramos=x.tramos.map(q=>{if(!q.id||!N(q.metros))mal('hay un tramo sin metros');return{id:t(q.id,40),nombre:t(q.nombre||q.id,40),metros:q.metros,...(q.bajada?{bajada:t(q.bajada,40)}:{})}});
  if(Array.isArray(x.aclaraciones))f.aclaraciones=x.aclaraciones.slice(0,30).map(a=>t(a,300));
  if(x.retazos&&typeof x.retazos==='object'){f.retazos={};for(const k in x.retazos)if(/^\d+$/.test(k)&&Array.isArray(x.retazos[k]))f.retazos[k]=x.retazos[k].map(r=>t(r,40))}
  lonjas.filter(l=>l.chapa&&!l.pos).forEach(l=>{l.chapa=null});lonjas.filter(l=>!l.chapa).sort((a,b)=>altoL(b)-altoL(a)||b.largo-a.largo).forEach(l=>ubica(f,l));const e=acomoda(f);if(e)mal(e);
  f.metrosLonja=r2(suma1(lonjas.map(l=>l.largo))/100);f.material.chapas=new Set(lonjas.map(l=>l.chapa)).size;f.tapas=2*(f.tramos||[]).filter(q=>q.bajada).length;return f}
const auth=cfg.prueba?'http://127.0.0.1:9099/identitytoolkit.googleapis.com':'https://identitytoolkit.googleapis.com',base=(cfg.prueba?'http://127.0.0.1:8085':'https://firestore.googleapis.com')+'/v1/',raiz=`projects/${cfg.projectId}/databases/(default)/documents`;
const sale=m=>{console.error(m);process.exit(1)};
if(!process.env.TALLER_CLAVE)sale('Falta la variable TALLER_CLAVE en el entorno. La carga Luis en la configuración del proyecto.');
const pide=async(u,o={})=>{const r=await fetch(u,{...o,headers:{'content-type':'application/json',...(tk?{authorization:'Bearer '+tk}:{})}}),j=await r.json();if(!r.ok)throw Error((j.error?.status||r.status)+' '+(j.error?.message||''));return j};
let tk='';try{tk=(await pide(`${auth}/v1/accounts:signInWithPassword?key=${cfg.apiKey}`,{method:'POST',body:JSON.stringify({email:'claude@zinguertech.com',password:process.env.TALLER_CLAVE,returnSecureToken:true})})).idToken}catch(e){sale('No pude entrar: '+e.message)}
const de=v=>'mapValue'in v?obj(v.mapValue.fields):'arrayValue'in v?(v.arrayValue.values||[]).map(de):'integerValue'in v?+v.integerValue:'nullValue'in v?null:Object.values(v)[0],obj=(f={})=>Object.fromEntries(Object.entries(f).map(([k,v])=>[k,de(v)]));
const a=v=>v===null?{nullValue:null}:Array.isArray(v)?{arrayValue:{values:v.map(a)}}:typeof v==='object'?{mapValue:{fields:campos(v)}}:typeof v==='number'?Number.isInteger(v)?{integerValue:String(v)}:{doubleValue:v}:typeof v==='boolean'?{booleanValue:v}:{stringValue:v},campos=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>v!==undefined).map(([k,v])=>[k,a(v)]));
const trae=async c=>{let l=[],p='';do{const r=await pide(`${base}${raiz}/${c}?pageSize=300${p&&'&pageToken='+p}`);l.push(...(r.documents||[]));p=r.nextPageToken||''}while(p);return l.map(d=>({id:d.name.split('/').pop(),...obj(d.fields),_:d})).filter(x=>x.tipo!=='hoja')};
const limpia=({id,_,...x})=>x,[,,que,arg,arg2]=process.argv,si=process.argv.includes('--si');
async function manda(l){for(const{f,v}of l){const n=`${raiz}/fichas/${f.id}`,w=[{update:{name:n,fields:campos(limpia(f))},currentDocument:v?{updateTime:v._.updateTime}:{exists:false}}];
  if(v)w.unshift({update:{name:`${n}/versiones/${v.version}`,fields:v._.fields},currentDocument:{exists:false}});
  try{await pide(`${base}${raiz}:commit`,{method:'POST',body:JSON.stringify({writes:w})})}catch(e){sale(`${f.cliente}: no se guardó. ${/PERMISSION|permission/.test(e.message)?'Luis tiene frenado el acceso de Claude o el cambio no está permitido.':'La ficha cambió mientras tanto o falló la conexión: volver a leerla y reintentar. '+e.message}`)}console.log('Guardada:',f.cliente,f.id,'versión',f.version)}}
if(que==='datos'){const o={};for(const c of['fichas','avance','tramos','jornadas','notas','config'])o[c]=(await trae(c)).map(({_,...x})=>x);console.log(JSON.stringify(o))}
else{[S.fichas,S.avance]=await Promise.all([trae('fichas'),trae('avance')]);
  if(que==='lista')for(const f of S.fichas)console.log([f.id,f.cliente,f.trabajo,'versión '+f.version,f.estado].join(' | '));
  else if(que==='ficha'){const f=ficha(arg);if(!f)sale('No existe '+arg);const{_,...x}=f;console.log(JSON.stringify(x,null,1))}
  else if(que==='enviar'){const x=JSON.parse(fs.readFileSync(arg,'utf8'));const l=[];let ns;try{ns=(Array.isArray(x)?x:x.fichas||[x]).map(y=>({y,f:revisa(y)}))}catch(e){sale('No se mandó nada. '+e.message)}
    for(const{y,f}of ns){const v=ficha(f.id);if(!v){f.por='claude';l.push({f});console.log(`NUEVA ${f.cliente}, ${f.trabajo}: ${f.metros} m, ${f.material.chapas} chapas, ${f.estado}`);continue}
      if(y.version&&y.version!==v.version)sale(`${f.cliente}: el archivo es de la versión ${y.version} y la app va por la ${v.version}. Leerla de nuevo antes de cambiarla.`);
      f.orden=v.orden;if(v.por)f.por=v.por;if(v.imagenes)f.imagenes=v.imagenes;const c=difs(v,f);if(!c.length){console.log('SIN CAMBIOS',f.cliente);continue}
      f.version=v.version+1;f.historial=[...(v.historial||[]),{v:f.version,ts:Date.now(),por:'claude',cambios:c}];l.push({f,v});console.log(`CAMBIA ${f.cliente}:\n- ${c.join('\n- ')}`)}
    if(si)await manda(l);else console.log('Vista previa, no se mandó nada. Agregar --si para mandarlo.')}
  else if(que==='hojas'){const op=n=>process.argv.find(x=>x.startsWith('--'+n+'='))?.split('=').slice(1).join('='),nueva=process.argv.includes('--nueva');let v=ficha(arg);if(nueva?v:!v)sale((nueva?'Ya existe ':'No existe ')+arg);
    if(nueva){if(!/^[\w-]{3,80}$/.test(arg)||!op('cliente')||!op('trabajo')||!/^\d{4}-\d\d-\d\d$/.test(op('fecha')||'')||!op('calibre'))sale('Faltan datos de la ficha nueva.');
      v={id:arg,version:0,estado:'revision',cliente:op('cliente'),direccion:op('direccion')||'',fecha:op('fecha'),trabajo:op('trabajo'),unidad:'m',orden:Math.max(0,...S.fichas.map(f=>f.orden||0))+1,material:{tipo:op('material')||'Galvanizada',calibre:op('calibre'),confirmar:false,chapas:0},metros:0,lonjas:[],historial:[],etapas:[['corte','Corte','taller'],['plegado','Plegado','taller'],...(process.argv.includes('--armado')?[['armado','Armado','taller']]:[]),['colocacion','Colocación','obra']].map(([id,nombre,lugar])=>({id,nombre,lugar}))}};const ar=process.argv.slice(4).filter(x=>!x.startsWith('--'));
    const l=ar.map(p=>{const b=fs.readFileSync(p),png=b.readUInt32BE(0)===0x89504e47;let w,h;if(png){w=b.readUInt32BE(16);h=b.readUInt32BE(20)}else if(b.readUInt16BE(0)===0xffd8){for(let i=2;i<b.length;){const m=b[i+1];if(m>=0xc0&&m<=0xcf&&![0xc4,0xc8,0xcc].includes(m)){h=b.readUInt16BE(i+5);w=b.readUInt16BE(i+7);break}i+=2+b.readUInt16BE(i+2)}}else sale(p+': tiene que ser PNG o JPG');const img=`data:image/${png?'png':'jpeg'};base64,`+b.toString('base64');if(img.length>95e4)sale(p+': pesa de más, tiene que quedar por debajo de 700 KB');return{img,w,h}});
    if(!l.length&&!v.hojas)sale('Faltan las hojas.');const ids=l.map((x,i)=>({id:`hoja-${Date.now().toString(36)}-${i+1}`,w:x.w,h:x.h})),{_,...lim}=v;
    const f=conHojas(lim,l.length?ids:v.hojas,{metros:+(op('metros')||v.metros),chapas:+(op('chapas')??v.material.chapas),estado:op('estado')||v.estado});if(!(f.metros>0)||!Number.isInteger(f.material.chapas)||!['vigente','revision','archivada'].includes(f.estado))sale('Revisar metros, chapas o estado.');
    const ml=op('lonja')||(l.length?0:v.metrosLonja);if(ml)f.metrosLonja=+ml;for(const k of['trabajo','fecha'])if(op(k))f[k]=op(k);if(op('calibre')){f.material.calibre=op('calibre');f.material.confirmar=false}
    const c=difs(v,f);if(!c.length)sale('Sin cambios.');f.version=v.version+1;if(nueva)f.por='claude';else f.historial=[...(v.historial||[]),{v:f.version,ts:Date.now(),por:'claude',cambios:c}];console.log(`CAMBIA ${f.cliente}:\n- ${c.join('\n- ')}`);
    if(!si)console.log('Vista previa, no se mandó nada. Agregar --si para mandarlo.');else{for(const[i,x]of l.entries()){await pide(`${base}${raiz}/fichas?documentId=${ids[i].id}`,{method:'POST',body:JSON.stringify({fields:campos({...docHoja(v,i+1,x),por:'claude'})})});console.log('Hoja',i+1,'subida')}await manda([nueva?{f}:{f,v}])}}
  else if(que==='archivar'){const l=process.argv.slice(3).filter(x=>!x.startsWith('--')).map(id=>{const v=ficha(id);if(!v)sale('No existe '+id);const{_,...x}=v,f={...x,estado:'archivada',version:v.version+1};f.historial=[...(v.historial||[]),{v:f.version,ts:Date.now(),por:'claude',cambios:['Ficha archivada']}];console.log('ARCHIVA',f.cliente,f.id);return{f,v}});if(si)await manda(l);else console.log('Vista previa, no se mandó nada.')}
  else if(que==='volver'){const v=ficha(arg);if(!v)sale('No existe '+arg);const o=obj((await pide(`${base}${raiz}/fichas/${arg}/versiones/${arg2}`)).fields),f={...o,id:arg,version:v.version+1};const c=['Se volvió a la versión '+arg2,...difs(v,f)];f.historial=[...v.historial,{v:f.version,ts:Date.now(),por:'claude',cambios:c}];console.log(c.join('\n'));if(si)await manda([{f,v}]);else console.log('Vista previa, no se mandó nada.')}
  else sale('Comandos: lista, ficha, enviar, hojas, archivar, volver, datos')}
