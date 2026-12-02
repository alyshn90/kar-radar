let LAT=41.0278,LON=37.5014;const TZ="Europe/Istanbul";
const $=id=>document.getElementById(id);
let data={ecmwf:null,gfs:null,ensemble:null,season:null},charts={};
const hourlyVars=["temperature_2m","relative_humidity_2m","precipitation_probability","precipitation","rain","snowfall","snow_depth","wind_speed_10m","wind_direction_10m","pressure_msl","weather_code","wet_bulb_temperature_2m"];
const dailyVars=["temperature_2m_max","temperature_2m_min","precipitation_sum","precipitation_probability_max","snowfall_sum","wind_speed_10m_max"];
const pressureVars=["temperature_850hPa","temperature_700hPa","temperature_500hPa","relative_humidity_850hPa","relative_humidity_700hPa","relative_humidity_500hPa","wind_speed_850hPa","wind_direction_850hPa"];
function url(base,params){let u=new URL(base);Object.entries(params).forEach(([k,v])=>u.searchParams.set(k,v));return u.toString()}
async function get(urlstr){const r=await fetch(urlstr);if(!r.ok)throw new Error(`API ${r.status}: ${urlstr}`);return r.json()}
function fmt(v,d=1){return Number.isFinite(v)?v.toFixed(d):"—"}
function safe(v){return Number.isFinite(v)?v: null}
function avg(a){let b=a.filter(Number.isFinite);return b.length?b.reduce((x,y)=>x+y,0)/b.length:null}
function setChart(id,config){if(charts[id])charts[id].destroy();let el=$(id);if(el&&window.Chart)charts[id]=new Chart(el,{...config,options:{responsive:true,maintainAspectRatio:false,interaction:{mode:"index",intersect:false},plugins:{legend:{labels:{color:"#c6d7e8"}},...config.options?.plugins},scales:{x:{ticks:{color:"#9db1c9",maxTicksLimit:9},grid:{color:"#203650"}},y:{ticks:{color:"#9db1c9"},grid:{color:"#203650"},...config.options?.scales?.y},...config.options?.scales}}})}
function modelUrl(endpoint){return url(`https://api.open-meteo.com/v1/${endpoint}`,{latitude:LAT,longitude:LON,timezone:TZ,forecast_days:endpoint==="ecmwf"?15:16,hourly:hourlyVars.join(","),daily:dailyVars.join(","),temperature_unit:"celsius",wind_speed_unit:"kmh",precipitation_unit:"mm"})}
async function loadAll(){
 $("liveStatus").textContent="● VERİLER ALINIYOR";$("liveStatus").style.color="#ffc46b";
 const chosen=$("model").value;
 const jobs=[];
 if(chosen!=="gfs")jobs.push(get(modelUrl("ecmwf")).then(x=>data.ecmwf=x).catch(e=>data.ecmwf={error:e.message}));
 if(chosen!=="ecmwf")jobs.push(get(modelUrl("gfs")).then(x=>data.gfs=x).catch(e=>data.gfs={error:e.message}));
 jobs.push(get(url("https://ensemble-api.open-meteo.com/v1/ensemble",{latitude:LAT,longitude:LON,timezone:TZ,forecast_days:7,models:"ecmwf_ifs025_ensemble",hourly:"temperature_2m,precipitation,snowfall,snow_depth"})).then(x=>data.ensemble=x).catch(e=>data.ensemble={error:e.message}));
 jobs.push(seasonGet().then(x=>data.season=x).catch(e=>data.season={error:e.message}));
 await Promise.allSettled(jobs);
 const primary=data.ecmwf&&!data.ecmwf.error?data.ecmwf:data.gfs&&!data.gfs.error?data.gfs:null;
 if(!primary){$("liveStatus").textContent="● API BAĞLANTI HATASI";$("liveStatus").style.color="#ff7f87";$("condition").textContent="Veri alınamadı";$("currentDetails").textContent=[data.ecmwf?.error,data.gfs?.error].filter(Boolean).join(" | ");return}
 if(!SnowEngine.model)await SnowEngine.loadModel();await Promise.all([SnowEngine.enrich("ecmwf",data.ecmwf),SnowEngine.enrich("gfs",data.gfs)]);render(primary);renderModels();renderSnowEngine(primary);renderDaily(primary);renderEnsemble();renderSeason();$("liveStatus").textContent="● CANLI API BAĞLANTISI";$("liveStatus").style.color="#52d69a";$("updatedAt").textContent="Son sorgu: "+new Date().toLocaleString("tr-TR")+" · Kaynak: Open-Meteo · Model: "+(SnowEngine.model?"yüklü":"YOK ("+(SnowEngine.modelErr||"?")+")")+" · Konum: "+(window.LOCN||1);
}
function render(d){
 const h=d.hourly||{},day=d.daily||{},i=0;
 const now=new Date();let idx=h.time?.findIndex(t=>new Date(t)>=now);if(idx<0)idx=0;
 const temp=h.temperature_2m?.[idx],pr=h.precipitation?.[idx],snow=h.snowfall?.[idx],wind=h.wind_speed_10m?.[idx],wb=h.wet_bulb_temperature_2m?.[idx];
 $("currentTemp").textContent=fmt(temp,0)+"°";$("condition").textContent=(h.weather_code?.[idx]>=71?"Kar olasılığı bulunan hava":h.weather_code?.[idx]>=51?"Yağışlı hava":"Güncel model görünümü");
 $("currentDetails").textContent=`Nem ${fmt(h.relative_humidity_2m?.[idx],0)}% · Basınç ${fmt(h.pressure_msl?.[idx],0)} hPa · Islak termometre ${fmt(wb)}°C`;
 const snowSum=day.snowfall_sum?.[0],precipSum=day.precipitation_sum?.[0];
 $("snowfall").textContent=fmt(snowSum)+" cm";$("precip").textContent=fmt(precipSum)+" mm";$("wind").textContent=fmt(wind,0)+" km/sa";
 let snowHours=(h.snowfall||[]).slice(idx,idx+24).filter(x=>x>0).length;let snowSignal=snowHours?`${snowHours}/24 saat`:"Düşük";
 $("snowChance").textContent=snowSignal;
 const rows=[];for(let n=idx;n<Math.min(idx+48,h.time.length);n++){rows.push(`<tr><td>${new Date(h.time[n]).toLocaleString("tr-TR",{weekday:"short",day:"2-digit",month:"2-digit",hour:"2-digit"})}</td><td>${fmt(h.temperature_2m?.[n])}°</td><td>${fmt(h.precipitation?.[n])} mm</td><td>${fmt(h.snowfall?.[n])} cm</td><td>${fmt(h.wet_bulb_temperature_2m?.[n])}°</td><td>${fmt(h.wind_speed_10m?.[n],0)} km/sa</td></tr>`)}
 $("hourTable").querySelector("tbody").innerHTML=rows.join("")||"<tr><td colspan=6>Veri yok</td></tr>";
 let labels=h.time?.slice(idx,idx+48).map(t=>new Date(t).toLocaleString("tr-TR",{day:"2-digit",hour:"2-digit"}))||[];
 setChart("hourChart",{type:"line",data:{labels,datasets:[{label:"Sıcaklık °C",data:h.temperature_2m?.slice(idx,idx+48),borderColor:"#67d6ff",yAxisID:"y",tension:.25},{label:"Yeni kar cm",data:h.snowfall?.slice(idx,idx+48),borderColor:"#fff",backgroundColor:"#fff",yAxisID:"y1",tension:.25}]},options:{scales:{y:{position:"left",title:{display:true,text:"°C",color:"#9db1c9"}},y1:{position:"right",grid:{drawOnChartArea:false},title:{display:true,text:"cm",color:"#9db1c9"}}}}});
 let drows=(day.time||[]).map((t,n)=>`<tr><td>${new Date(t).toLocaleDateString("tr-TR",{weekday:"short",day:"2-digit",month:"short"})}</td><td>${fmt(day.temperature_2m_min?.[n])}° / ${fmt(day.temperature_2m_max?.[n])}°</td><td>${fmt(day.precipitation_sum?.[n])} mm</td><td>${fmt(day.precipitation_probability_max?.[n],0)}%</td><td>${fmt(day.snowfall_sum?.[n])} cm</td><td>${fmt(day.wind_speed_10m_max?.[n],0)} km/sa</td></tr>`);
 $("dailyTable").querySelector("tbody").innerHTML=drows.join("");
 setChart("dailyChart",{type:"line",data:{labels:day.time?.map(t=>new Date(t).toLocaleDateString("tr-TR",{day:"2-digit",month:"2-digit"})),datasets:[{label:"En düşük °C",data:day.temperature_2m_min,borderColor:"#4a9eff"},{label:"En yüksek °C",data:day.temperature_2m_max,borderColor:"#ffc46b"}]}});
 const p850=h.temperature_850hPa?.[idx],p700=h.temperature_700hPa?.[idx],p500=h.temperature_500hPa?.[idx];
 $("p850").textContent=fmt(p850)+"°";$("p700").textContent=fmt(p700)+"°";$("p500").textContent=fmt(p500)+"°";$("wetbulb").textContent=fmt(wb)+"°";
 $("atmosText").innerHTML=`<strong>Mevcut modelin atmosfer göstergeleri</strong>850 hPa: ${fmt(p850)}°C · 700 hPa: ${fmt(p700)}°C · 500 hPa: ${fmt(p500)}°C · Islak termometre: ${fmt(wb)}°C.<br>${p850<=-5&&temp<=2&&snowHours>0?"Soğuk hava ve modelin kar yağışı sinyali birlikte görülüyor. Yağış saatleri ve ensemble uyumu ayrıca kontrol edilmeli.":"Yoğun kar için gerekli koşullar henüz birlikte doğrulanmış değil veya bazı atmosfer verileri eksik."}`;
 let reasons=[];if(p850<=-5)reasons.push("850 hPa'da soğuk hava sinyali");if(temp<=2)reasons.push("yüzeye yakın sıcaklık kar için elverişli olabilir");if(snowHours>0)reasons.push("model saatlik kar yağışı öngörüyor");if(wb!==null&&wb<=0)reasons.push("ıslak termometre sıfırın altında");
 $("snowAnalysis").innerHTML=`<strong>${snowHours>0?"Modelde kar sinyali var":"Belirgin kar sinyali yok"}</strong>${reasons.length?reasons.join(" · "):"Mevcut veriler yoğun kar için yeterli sinyal vermiyor."}<div class="bar"><i style="width:${Math.min(100,snowHours*8)}%"></i></div><span class="note">Bu çubuk olasılık yüzdesi değildir; modelin saatlik kar gösterdiği zaman sayısının görsel özetidir. Yoğun kar kararı için ECMWF/GFS uyumu, ensemble ve yağış miktarı gerekir.</span>`;
}
function renderModels(){
 const a=data.ecmwf,b=data.gfs;let rows=[];
 for(const [name,d] of [["ECMWF",a],["GFS",b]]){if(!d||d.error){rows.push(`<tr><td>${name}</td><td colspan="6" class="error">${d?.error||"Seçilmedi"}</td></tr>`);continue}
 let h=d.hourly,idx=Math.max(0,h.time.findIndex(t=>new Date(t)>=new Date()));rows.push(`<tr><td>${name}</td><td>${fmt(h.temperature_2m?.[idx])}°C</td><td>${fmt(h.precipitation?.[idx])} mm</td><td>${fmt(h.snowfall?.[idx])} cm</td><td>${fmt(h.temperature_850hPa?.[idx])}°C</td><td>${fmt(h.temperature_700hPa?.[idx])}°C</td><td>${fmt(h.temperature_500hPa?.[idx])}°C</td></tr>`)}
 $("modelTable").querySelector("tbody").innerHTML=rows.join("");
 if(a?.hourly&&b?.hourly){let times=a.hourly.time.slice(0,72),labels=times.map(t=>new Date(t).toLocaleString("tr-TR",{day:"2-digit",hour:"2-digit"}));setChart("modelChart",{type:"line",data:{labels,datasets:[{label:"ECMWF °C",data:a.hourly.temperature_2m.slice(0,72),borderColor:"#67d6ff",pointRadius:0},{label:"GFS °C",data:b.hourly.temperature_2m.slice(0,72),borderColor:"#52d69a",pointRadius:0}]}})}
}
function renderEnsemble(){
 const e=data.ensemble;if(!e||e.error){$("ensSummary").textContent="Ensemble verisi alınamadı: "+(e?.error||"");return}
 const h=e.hourly||{},keys=Object.keys(h).filter(k=>k.startsWith("snowfall"));if(!keys.length){$("ensSummary").textContent="Ensemble API yanıt verdi ancak beklenen üye snowfall alanları bulunamadı.";return}
 const times=h.time||[],members=keys.map(k=>h[k]),prob=times.map((_,i)=>members.filter(a=>Number(a[i])>0).length/members.length*100);
 setChart("ensChart",{type:"line",data:{labels:times.slice(0,168).map(t=>new Date(t).toLocaleString("tr-TR",{day:"2-digit",hour:"2-digit"})),datasets:[{label:"Üyelerde kar gösterenlerin payı (%)",data:prob.slice(0,168),borderColor:"#67d6ff",backgroundColor:"#67d6ff33",fill:true,pointRadius:0}]},options:{scales:{y:{min:0,max:100,ticks:{callback:v=>v+"%"}}}}});
 $("ensSummary").innerHTML=`<strong>${members.length} ensemble serisi bulundu.</strong>Ensemble üyelerinin kar gösterdiği saatler hesaplandı. Bu oran, model senaryolarının payıdır; kalibre edilmiş yerel kar olasılığı olarak yorumlanmamalıdır.`;
}
function renderSeason(){
 const s=data.season;if(!s||s.error){$("seasonText").textContent="Mevsimsel API verisi alınamadı: "+(s?.error||"");return}
 const d=s.monthly||s.weekly||{};let labels=d.time||[],temp=d.temperature_2m_mean||d.temperature_2m_mean_anomaly||[],prec=d.precipitation_sum||[];
 if(!labels.length){$("seasonText").textContent="Seasonal API yanıt verdi ancak bu sürümün beklediği dönemsel alanlar bulunamadı.";return}
 setChart("seasonChart",{type:"bar",data:{labels,datasets:[{label:"Ortalama sıcaklık °C",data:temp,backgroundColor:"#4a9eff"}]}});
 $("seasonText").innerHTML=`<strong>Mevsimsel veri alındı.</strong>${labels.length} dönem bulundu. Bu ürünler geniş ölçekli eğilim gösterir; Fatsa için belirli bir günün kar yağışını veya santimetre cinsinden kar örtüsünü kesinleştirmez.`;
}
document.querySelectorAll(".tab[data-view]").forEach(b=>b.addEventListener("click",()=>{document.querySelectorAll(".tab").forEach(x=>x.classList.remove("active"));b.classList.add("active");document.querySelectorAll(".view").forEach(v=>v.classList.add("hidden"));$("view-"+b.dataset.view).classList.remove("hidden")}));
$("refresh").addEventListener("click",loadAll);$("model").addEventListener("change",loadAll);
let installPrompt=null;window.addEventListener("beforeinstallprompt",e=>{e.preventDefault();installPrompt=e;$("install").classList.remove("hidden")});
$("install").addEventListener("click",async()=>{if(installPrompt){installPrompt.prompt();await installPrompt.userChoice;installPrompt=null;$("install").classList.add("hidden")}});
if("serviceWorker"in navigator && location.protocol.startsWith("http"))navigator.serviceWorker.register("./sw.js").catch(()=>{});
loadAll();

function confLabel(c){return c>=0.7?"Yüksek":c>=0.45?"Orta":"Düşük"}
function renderSnowEngine(primary){
 const other=primary===data.ecmwf?data.gfs:data.ecmwf,h=primary.hourly;
 let idx=h.time.findIndex(t=>new Date(t)>=new Date());if(idx<0)idx=0;
 const hrs=Number($("win").value)||24,r=SnowEngine.compute(primary,other&&!other.error?other:null,data.ensemble,idx,hrs),pc=v=>Math.round(v*100);
 $("pSnowBig").textContent="%"+pc(r.pSnowW);$("pStickBig").textContent="%"+pc(r.pStickW);$("confBig").textContent=confLabel(r.conf);$("snowChance").textContent="%"+pc(r.pSnowW);
 const M=SnowEngine.model,te=M?.snow?.test;$("probSummary").innerHTML=`<strong>Sonraki ${hrs} saat · ${r.model?"eğitilmiş model":"kural tabanlı tahmin"}${r.cmTot!==null?" · beklenen yeni kar ≈ "+fmt(r.cmTot,1)+" cm":""}</strong>${te?`Test (son %20): Brier ${te.brier} (klimatoloji ${te.brier_klimatoloji}) · doğruluk ${te.dogruluk} · yanlış alarm oranı ${te.yanlis_alarm_orani_FAR}<br>`:""}Kullanılan girdiler: ıslak termometre${r.levels?"":" (eksik)"}, 850 hPa/donma seviyesi (varsa), ${r.usedEns?"ECMWF ensemble üyeleri":"ensemble yok"}, ${r.usedOther?"ikinci model uyumu":"tek model"}.<span class="note">${r.model?"Model geçmiş verilerle eğitildi ve son %20 dilimde test edildi; yine de resmî uyarı değildir.":"Bu yüzdeler henüz gözlemlerle kalibre edilmemiştir;"} ölçülmüş olasılık değil, model sinyali ve fiziksel kurallardan türetilmiş göstergedir. Resmî uyarı yerine geçmez.</span>`;
 setChart("probChart",{type:"line",data:{labels:r.rows.map(x=>new Date(x.t).toLocaleString("tr-TR",{day:"2-digit",hour:"2-digit"})),datasets:[{label:"Kar yağışı %",data:r.rows.map(x=>Math.round(x.pSnow*100)),borderColor:"#67d6ff",backgroundColor:"#67d6ff33",fill:true,pointRadius:0},{label:"Yerde tutma %",data:r.rows.map(x=>Math.round(x.pStick*100)),borderColor:"#ffc46b",pointRadius:0}]},options:{scales:{y:{min:0,max:100,ticks:{callback:v=>v+"%"}}}}});
}
$("win").addEventListener("change",()=>{const p=data.ecmwf&&!data.ecmwf.error?data.ecmwf:data.gfs;if(p&&!p.error)renderSnowEngine(p)});

(async()=>{try{const r=await fetch("locations.json?v="+Date.now(),{cache:"no-store"});if(!r.ok)return;const L=await r.json(),s=$("loc");window.LOCN=L.length;L.forEach((x,i)=>s.add(new Option(x.name+(x.admin?" · "+x.admin:""),i)));const f=L.findIndex(x=>x.name==="Fatsa");if(f>=0)s.value=f;s.classList.remove("hidden");s.addEventListener("change",()=>{const x=L[s.value];LAT=x.lat;LON=x.lon;$("place").textContent=x.name;loadAll()})}catch(e){}})();

function prim(){return data.ecmwf&&!data.ecmwf.error?data.ecmwf:data.gfs&&!data.gfs.error?data.gfs:null}
function othr(p){const o=p===data.ecmwf?data.gfs:data.ecmwf;return o&&!o.error?o:null}
function nowIdxOf(h){const n=new Date();const i=h.time.findIndex(t=>new Date(t)>=n);return i<0?0:i}
function verdict(p){const th=SnowEngine.model?.snow?.yuksek_guven_esigi;const hc=th&&p>=th?" · yüksek güven (modelin ≥%90 isabet eşiği)":"";
 return(p>=0.75?"❄️ Kar yağması çok olası":p>=0.5?"🌨️ Kar olası":p>=0.25?"🌧️ Karla karışık yağmur / düşük-orta kar ihtimali":p>=0.08?"Düşük kar ihtimali":"Kar beklenmiyor")+hc}
function box(v,l){return `<div><div class="temp">${v}</div><div class="sub">${l}</div></div>`}
function runQuery(){
 const p=prim(),out=$("qOut");if(!p){out.textContent="Önce veriler yüklenmeli (yenile).";return}
 const h=p.hourly,fl=x=>x.slice(0,13)+":00";let a=$("qStart").value,b=$("qEnd").value||a;
 if(!a){out.textContent="Başlangıç tarih/saatini seç.";return}
 a=fl(a);b=fl(b);if(b<a)b=a;
 const last=h.time[h.time.length-1],first=h.time[0];
 if(a>last){out.innerHTML=`Seçtiğin zaman tahmin ufkunun dışında. En geç ${last.replace("T"," ")} sorgulanabilir.`;return}
 if(b<first){out.textContent="Geçmiş tarih için tahmin yapılamaz.";return}
 const s=Math.max(0,h.time.findIndex(t=>t>=a)),cnt=h.time.filter(t=>t>=a&&t<=b).length;
 if(!cnt){out.textContent="Bu aralıkta veri yok.";return}
 const ni=nowIdxOf(h),r=SnowEngine.compute(p,othr(p),data.ensemble,s,cnt,ni),rows=r.rows,pc=v=>"%"+Math.round(v*100);
 const best=rows.reduce((x,y)=>y.pSnow>x.pSnow?y:x,rows[0]),raw=rows.reduce((t,x)=>t+(Number(x.sn)||0),0),pm=Math.max(...rows.map(x=>x.pPrec)),mm=rows.reduce((t,x)=>t+(Number(x.pr)||0),0);
 const Ts=rows.map(x=>x.T).filter(Number.isFinite),leadH=Math.max(0,s-ni),warn=leadH>168?"⚠️ 7 günden uzak: güven düşük, eğilim olarak oku.":leadH>72?"ℹ️ 3 günden uzak: belirsizlik artıyor.":"";
 out.innerHTML=`<div style="display:grid;grid-template-columns:repeat(2,1fr);gap:10px;text-align:center;margin:8px 0">${box(pc(r.pSnowW),"Kar yağışı olasılığı")}${box(pc(r.pStickW),"Yerde tutma olasılığı")}${box(r.cmTot!==null?"≈ "+fmt(r.cmTot,1)+" cm":"≈ "+fmt(raw,1)+" cm","Beklenen yeni kar"+(r.cmTot===null?(r.model?" (ham model tahmini; eğitilmiş cm modeli yeterince doğru değil)":" (ham model; eğitilmiş model yok)"):""))}${box(confLabel(r.conf),"Tahmin güveni")}</div>
 <strong>${verdict(r.pSnowW)}</strong>Yağış olasılığı: ${pc(pm)} · toplam yağış ≈ ${fmt(mm,1)} mm · sıcaklık ${Ts.length?fmt(Math.min(...Ts),0)+"° ~ "+fmt(Math.max(...Ts),0)+"°":"—"}<br>En olası kar saati: ${best.t.replace("T"," ")} (${pc(best.pSnow)})<br>${warn}
 <span class="note">${r.model?"Eğitilmiş model + ensemble kullanıldı.":"Eğitilmiş model yok: kural tabanlı tahmin."} Yerde tutma = 6 saatte ≥1 cm kalınlık artışı olasılığı. Resmî uyarı değildir.</span>`;
}
function renderDaily(p){
 const h=p.hourly,ni=nowIdxOf(h),o=othr(p),byDay={};
 h.time.forEach((t,i)=>{if(i>=ni)(byDay[t.slice(0,10)]??=[]).push(i)});
 const days=Object.keys(byDay).map((d,k)=>{const ix=byDay[d],r=SnowEngine.compute(p,o,data.ensemble,ix[0],ix.length,ni);return{d,k,r,part:ix.length<20}});
 $("snowDailyTable").querySelector("tbody").innerHTML=days.map(x=>`<tr><td>${new Date(x.d).toLocaleDateString("tr-TR",{weekday:"short",day:"2-digit",month:"short"})}${x.part?" *":""}</td><td>${Math.round(x.r.pSnowW*100)}%</td><td>${Math.round(x.r.pStickW*100)}%</td><td>${x.r.cmTot!==null?fmt(x.r.cmTot,1):"—"}</td><td>${confLabel(x.r.conf)}${x.k>=7?" (eğilim)":""}</td></tr>`).join("")||"<tr><td colspan=5>Veri yok</td></tr>";
 const wk=[days.slice(0,7),days.slice(7,14)].map((w,n)=>{if(!w.length)return"";const top=w.reduce((a,b)=>b.r.pSnowW>a.r.pSnowW?b:a),likely=w.filter(x=>x.r.pSnowW>=0.4).length,cm=w.every(x=>x.r.cmTot!==null)?w.reduce((t,x)=>t+x.r.cmTot,0):null;
  return `<strong>${n?"2. hafta (gün 8–14) · düşük güven, eğilim":"1. hafta (gün 1–7)"}</strong>Kar olası gün sayısı (≥%40): ${likely}/${w.length} · en yüksek günlük kar olasılığı: %${Math.round(top.r.pSnowW*100)} (${new Date(top.d).toLocaleDateString("tr-TR",{weekday:"long",day:"2-digit",month:"long"})})${cm!==null?" · toplam beklenen yeni kar ≈ "+fmt(cm,1)+" cm":""}<br><br>`}).join("");
 $("weekOut").innerHTML=wk+'<span class="note">* Bugünün kalan saatleri. Haftalık özet günlük olasılıklardan türetilir; ayrı bir model değildir.</span>';
}
(function(){const d=new Date(),z=x=>String(x).padStart(2,"0"),f=x=>`${x.getFullYear()}-${z(x.getMonth()+1)}-${z(x.getDate())}T${z(x.getHours())}:00`;d.setHours(d.getHours()+1);$("qStart").value=f(d);d.setHours(d.getHours()+5);$("qEnd").value=f(d);$("qGo").addEventListener("click",runQuery)})();

async function seasonGet(){
 const sets=["temperature_2m_mean,temperature_2m_anomaly,precipitation_sum","temperature_2m_mean,precipitation_sum","temperature_2m_mean"];let err;
 for(const m of sets){try{return await get(url("https://seasonal-api.open-meteo.com/v1/seasonal",{latitude:LAT,longitude:LON,timezone:TZ,models:"ecmwf_seas5",monthly:m,temperature_unit:"celsius",precipitation_unit:"mm"}))}catch(e){err=e}}
 throw err;
}
