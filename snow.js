/* KAR RADAR – Kar Olasılık Motoru v1 (kural tabanlı, çoklu model + ensemble; KALİBRE EDİLMEMİŞ) */
const SnowEngine=(()=>{
let MODEL=null;const cmOK=()=>!!MODEL?.cm&&MODEL.cm.test_MAE_cm<0.9*MODEL.cm.test_MAE_sifir_tahmin;
let MODEL_ERR='';async function loadModel(){try{const r=await fetch('model.json?v='+Date.now(),{cache:'no-store'});if(!r.ok){MODEL_ERR='HTTP '+r.status;MODEL=null;return}const m=await r.json();if(!m.snow||!m.stick||!m.cm)throw new Error('model.json eksik alan');MODEL=m;MODEL_ERR=''}catch(e){MODEL=null;MODEL_ERR=String(e.message||e)}}
const stull=(T,RH)=>{RH=Math.min(99,Math.max(5,RH));return T*Math.atan(0.151977*Math.sqrt(RH+8.313659))+Math.atan(T+RH)-Math.atan(RH-1.676331)+0.00391838*Math.pow(RH,1.5)*Math.atan(0.023101*RH)-4.686035};
function lin(m,x){let z=m.intercept;for(let i=0;i<m.features.length;i++){const v=x[m.features[i]];if(!Number.isFinite(v))return null;z+=m.coef[i]*(v-m.mean[i])/m.std[i]}return z}

const lg=x=>1/(1+Math.exp(-x)),cl=(v,a=0,b=1)=>Math.min(b,Math.max(a,v)),fin=Number.isFinite;
const ex=(a,i)=>{const v=a?.[i];return fin(v)?v:null};
const wavg=p=>{const a=p.filter(x=>x[0]!==null);const s=a.reduce((t,x)=>t+x[1],0);return s?a.reduce((t,x)=>t+x[0]*x[1],0)/s:null};
async function enrich(ep,d){ // basınç seviyeleri ve donma seviyesi ayrı istenir; hata ana veriyi bozmaz
 if(!d||d.error||!d.hourly)return;
 const sets=[["temperature_850hPa,temperature_700hPa,temperature_500hPa,relative_humidity_700hPa"],["freezing_level_height"]];
 await Promise.allSettled(sets.map(async([v])=>{
  const x=await get(url(`https://api.open-meteo.com/v1/${ep}`,{latitude:LAT,longitude:LON,timezone:TZ,forecast_days:ep==="ecmwf"?15:16,hourly:v}));
  if(x.hourly&&x.hourly.time?.length===d.hourly.time.length)Object.keys(x.hourly).forEach(k=>{if(k!=="time")d.hourly[k]=x.hourly[k]});
 }));
}
function ensView(e){
 if(!e||e.error||!e.hourly)return null;const h=e.hourly,K=p=>Object.keys(h).filter(k=>k.startsWith(p)&&k!==p+"_unit");
 const pk=K("precipitation"),sk=K("snowfall");if(pk.length<3||sk.length<3)return null;
 const map={};h.time.forEach((t,i)=>map[t]=i);
 return{map,prec:pk.map(k=>h[k]),snow:sk.map(k=>h[k]),n:Math.min(pk.length,sk.length)};
}
function compute(primary,other,ens,start,hours,nowIdx){
 const h=primary.hourly,o=other?.hourly,E=ensView(ens),oMap={};
 if(o?.time)o.time.forEach((t,i)=>oMap[t]=i);
 const rows=[];
 for(let n=start;n<Math.min(start+hours,h.time.length);n++){
  const t=h.time[n],lead=Math.max(0,n-(nowIdx??start)),T=ex(h.temperature_2m,n),wb=ex(h.wet_bulb_temperature_2m,n),t850=ex(h.temperature_850hPa,n),fz=ex(h.freezing_level_height,n);
  const pr=ex(h.precipitation,n)??0,sn=ex(h.snowfall,n)??0,depth=ex(h.snow_depth,n),pp=ex(h.precipitation_probability,n);
  const ei=E?E.map[t]:undefined;let ePrec=null,eShare=null,eAny=null;
  if(ei!==undefined){const wet=E.prec.map((a,m)=>Number(a[ei])>=0.1?m:-1).filter(m=>m>=0);ePrec=wet.length/E.n;
   if(wet.length>=3)eShare=wet.filter(m=>Number(E.snow[m][ei])>0).length/wet.length;}
  // 1) yağış olasılığı
  const pPrec=ePrec!==null?ePrec:pp!==null?pp/100:(pr>=0.1?0.75:0.05);
  // 2) yağışın kar olma payı: fiziksel + ensemble + model uyumu
  const phys=wavg([[wb!==null?lg((0.8-wb)/0.8):null,0.4],[wb===null&&T!==null?lg((1-T)/1.0):null,0.4],[T!==null?lg((1.5-T)/1.0):null,0.15],[t850!==null?lg((-1-t850)/1.5):null,0.25],[fz!==null?lg((500-fz)/250):null,0.2]]);
  let det=null;const oi=oMap[t];if(oi!==undefined&&pr>=0.1&&Number(o.precipitation[oi])>=0.1)det=((sn>0?1:0)+(Number(o.snowfall[oi])>0?1:0))/2;else if(pr>=0.1)det=sn>0?1:0;
  const phase=wavg([[phys,0.4],[eShare,0.4],[det,0.2]])??0;
  let pSnow=cl(pPrec*phase),mStick=null,mCm=null;
  if(MODEL){const x={temperature_2m:T,wet_bulb_temperature_2m:T!==null&&ex(h.relative_humidity_2m,n)!==null?stull(T,h.relative_humidity_2m[n]):null,wb_stull:null,temperature_850hPa:t850,temperature_700hPa:ex(h.temperature_700hPa,n),temperature_500hPa:ex(h.temperature_500hPa,n),relative_humidity_2m:ex(h.relative_humidity_2m,n),precipitation:pr,snowfall:sn,wind_speed_10m:ex(h.wind_speed_10m,n),pressure_msl:ex(h.pressure_msl,n),elevation:primary.elevation??0,t2m_minus_t850:T!==null&&t850!==null?T-t850:null};x.wb_stull=x.wet_bulb_temperature_2m;
   const zs=lin(MODEL.snow,x),zk=lin(MODEL.stick,x),zc=lin(MODEL.cm,x);
   if(zs!==null){pSnow=cl(pPrec*lg(zs));if(zk!==null)mStick=cl(pPrec*lg(zk));if(zc!==null&&cmOK())mCm=Math.max(0,zc)*pPrec/6}}
  // 3) yerde tutma: yüzey sıcaklığı, yoğunluk, mevcut kar örtüsü
  let sT=T!==null?lg((1.2-T)/0.9):0.3;if(depth!==null&&depth>0.02)sT=Math.min(1,sT+0.15);
  const inten=sn>0?cl(0.35+sn/0.8):0.5,pStick=mStick!==null?Math.min(mStick,pSnow):cl(pSnow*sT*inten);
  const avail=[wb,t850,fz,E?1:null,oi!==undefined?1:null].filter(x=>x!==null).length;
  const conf=cl((1-lead/240))*(0.55+0.09*avail);
  rows.push({t,T,wb,pr,pPrec,pSnow,pStick,conf,ei,sn,cm:mCm});
 }
 // pencere olasılığı: ensemble üyelerinden "pencerede en az bir kar saati" payı + fiziksel maksimum
 const pmax=Math.max(0,...rows.map(r=>r.pSnow)),wsum=rows.reduce((s,r)=>s+r.pSnow,0);
 let pW=pmax*0.9;
 if(E){const idx=rows.map(r=>r.ei).filter(i=>i!==undefined);let c=0;for(let m=0;m<E.n;m++)if(idx.some(i=>Number(E.prec[m][i])>=0.1&&Number(E.snow[m][i])>0))c++;pW=0.6*(c/E.n)+0.4*pmax}
 const ratio=wsum?rows.reduce((s,r)=>s+r.pStick,0)/wsum:0,conf=rows.length?rows.reduce((s,r)=>s+r.conf,0)/rows.length:0;
 const cmTot=MODEL&&rows.every(r=>r.cm!==null)?rows.reduce((a,r)=>a+r.cm,0):null;
 return{cmTot,model:!!MODEL,rows,pSnowW:cl(pW),pStickW:cl(pW*ratio),conf,usedEns:!!E,usedOther:!!o,levels:rows.some(r=>r.wb!==null)};
}
return{enrich,compute,loadModel,get model(){return MODEL},get modelErr(){return MODEL_ERR}};
})();
