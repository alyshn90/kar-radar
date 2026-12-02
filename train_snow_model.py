#!/usr/bin/env python3
"""KAR RADAR – eğitim/doğrulama hattı. İnternet olan bir bilgisayarda çalıştırın.
  pip install numpy pandas scikit-learn
  python train_snow_model.py --scope fatsa --start 2022-11-01 --end 2026-03-31
  python train_snow_model.py --scope ordu | --scope turkey   (+ --obs-csv mgm.csv)
Çıktı: model.json (uygulama okur), locations.json, rapor.txt
Özellikler GEÇMİŞ TAHMİN (historical-forecast API) verisinden, etiketler gözlem/reanaliz verisinden gelir.
Varsayılan etiket ERA5/ERA5-Land'dir (istasyon DEĞİL). MGM/istasyon CSV'niz varsa --obs-csv ile etiketlerin yerine geçer:
  sütunlar: time(UTC, saatlik), location, snowfall_cm, snow_depth_cm"""
import argparse,json,time,urllib.parse,urllib.request,sys
import numpy as np,pandas as pd
from sklearn.linear_model import LogisticRegression,Ridge
BASE=["temperature_2m","relative_humidity_2m","precipitation","snowfall","wind_speed_10m","pressure_msl","temperature_850hPa","temperature_700hPa","temperature_500hPa"]
FEATS=["temperature_2m","wb_stull","temperature_850hPa","temperature_700hPa","temperature_500hPa","relative_humidity_2m","precipitation","snowfall","wind_speed_10m","pressure_msl","elevation","t2m_minus_t850"]
ORDU="Altınordu Ünye Fatsa Perşembe Gülyalı Gölköy Aybastı Çamaş Çatalpınar Çaybaşı Akkuş Gürgentepe Kabadüz Kabataş Korgan Kumru Mesudiye Ulubey İkizce".split()
TR=("Adana Adıyaman Afyonkarahisar Ağrı Aksaray Amasya Ankara Antalya Ardahan Artvin Aydın Balıkesir Bartın Batman Bayburt Bilecik Bingöl Bitlis Bolu Burdur Bursa Çanakkale Çankırı Çorum Denizli Diyarbakır Düzce Edirne Elazığ Erzincan Erzurum Eskişehir Gaziantep Giresun Gümüşhane Hakkari Hatay Iğdır Isparta İstanbul İzmir Kahramanmaraş Karabük Karaman Kars Kastamonu Kayseri Kırıkkale Kırklareli Kırşehir Kilis Kocaeli Konya Kütahya Malatya Manisa Mardin Mersin Muğla Muş Nevşehir Niğde Ordu Osmaniye Rize Sakarya Samsun Siirt Sinop Sivas Şanlıurfa Şırnak Tekirdağ Tokat Trabzon Tunceli Uşak Van Yalova Yozgat Zonguldak").split()
def get(base,p):
    u=base+"?"+urllib.parse.urlencode(p)
    for k in range(4):
        try:
            with urllib.request.urlopen(u,timeout=90) as r:return json.load(r)
        except Exception as e:
            if k==3:raise
            time.sleep(65 if "429" in str(e) else 3*(k+1))
def geocode(name,admin=None):
    r=get("https://geocoding-api.open-meteo.com/v1/search",{"name":name,"count":10,"country_code":"TR","language":"tr"}).get("results",[])
    if admin:r=[x for x in r if x.get("admin1","").startswith(admin)] or r
    return r[0] if r else None
def locations(scope):
    out=[]
    if scope=="fatsa":names=[("Fatsa","Ordu")]
    elif scope=="ordu":names=[(n,"Ordu") for n in ORDU]
    else:names=[(n,None) for n in TR]
    for n,a in names:
        g=geocode(n,a)
        if g:out.append({"name":n,"admin":g.get("admin1",""),"lat":round(g["latitude"],4),"lon":round(g["longitude"],4),"elevation":g.get("elevation",0)})
        else:print("bulunamadı:",n,file=sys.stderr)
    return out
def stull(T,RH):
    RH=np.clip(RH,5,99);return T*np.arctan(0.151977*np.sqrt(RH+8.313659))+np.arctan(T+RH)-np.arctan(RH-1.676331)+0.00391838*RH**1.5*np.arctan(0.023101*RH)-4.686035
def build(locs,start,end,obs=None):
    frames=[]
    for L in locs:
        print("indiriliyor:",L["name"],flush=True)
        y0,y1=int(start[:4]),int(end[:4])
        for y in range(y0-1,y1+1):
            s0,e0=max(f"{y}-11-01",start),min(f"{y+1}-03-31",end)
            if s0>e0:continue
            c={"latitude":L["lat"],"longitude":L["lon"],"start_date":s0,"end_date":e0,"timezone":"GMT"}
            f=get("https://historical-forecast-api.open-meteo.com/v1/forecast",{**c,"hourly":",".join(BASE)});time.sleep(1)
            a=get("https://archive-api.open-meteo.com/v1/archive",{**c,"hourly":"snowfall,snow_depth"});time.sleep(1)
            d=pd.DataFrame(f["hourly"]);d["time"]=pd.to_datetime(d["time"])
            o=pd.DataFrame(a["hourly"]);o["time"]=pd.to_datetime(o["time"]);o=o.set_index("time").reindex(d["time"])
            d["obs_snowfall"]=o["snowfall"].values;d["obs_depth_cm"]=o["snow_depth"].values*100
            d["location"]=L["name"];d["elevation"]=f.get("elevation",L["elevation"]);frames.append(d)
    df=pd.concat(frames,ignore_index=True)
    if obs:
        ob=pd.read_csv(obs,parse_dates=["time"]);df=df.merge(ob,on=["time","location"],how="left")
        df["obs_snowfall"]=df["snowfall_cm"].fillna(df["obs_snowfall"]);df["obs_depth_cm"]=df["snow_depth_cm"].fillna(df["obs_depth_cm"])
    return df
def prep(df):
    df=df.sort_values(["location","time"]).copy()
    df["wb_stull"]=stull(df["temperature_2m"],df["relative_humidity_2m"])
    if "temperature_850hPa" in df:df["t2m_minus_t850"]=df["temperature_2m"]-df["temperature_850hPa"]
    g=df.groupby("location")
    df["y_cm"]=g["obs_snowfall"].transform(lambda s:s[::-1].rolling(6,min_periods=6).sum()[::-1])   # t..t+5 toplam yeni kar
    df["y_snow"]=(df["obs_snowfall"]>=0.1).astype(int)
    df["y_stick"]=((g["obs_depth_cm"].shift(-6)-df["obs_depth_cm"])>=1.0).astype(int)              # 6 saatte >=1 cm kalınlık artışı
    df=df[df["time"].dt.month.isin([11,12,1,2,3])&(df["precipitation"]>=0.05)]                     # yağış öngörülen kış saatleri
    return df.dropna(subset=["y_cm","obs_depth_cm"])
def metrics(y,p,t=0.5):
    y=np.asarray(y);p=np.asarray(p);pr=p>=t;tp=int((pr&(y==1)).sum());fp=int((pr&(y==0)).sum());fn=int((~pr&(y==1)).sum());tn=int((~pr&(y==0)).sum())
    br=float(np.mean((p-y)**2));bb=float(np.mean((y.mean()-y)**2))
    return {"n":len(y),"pozitif_oran":round(float(y.mean()),4),"brier":round(br,4),"brier_klimatoloji":round(bb,4),"brier_skill":round(1-br/bb,4) if bb>0 else None,
     "dogruluk":round((tp+tn)/len(y),4),"POD":round(tp/(tp+fn),4) if tp+fn else None,"yanlis_alarm_orani_FAR":round(fp/(tp+fp),4) if tp+fp else None,"yanlis_alarm_FPR":round(fp/(fp+tn),4) if fp+tn else None,"esik":t}
def fit_logit(tr,te,feats,tcol):
    mu=tr[feats].mean();sd=tr[feats].std().replace(0,1)
    m=LogisticRegression(C=1.0,max_iter=2000).fit((tr[feats]-mu)/sd,tr[tcol])
    ptr=m.predict_proba((tr[feats]-mu)/sd)[:,1];pte=m.predict_proba((te[feats]-mu)/sd)[:,1]
    th=next((float(t) for t in np.arange(0.5,0.99,0.01) if (ptr>=t).sum()>=50 and tr[tcol][ptr>=t].mean()>=0.9),None)   # eşik EĞİTİMDEN seçilir
    rel=[{"aralik":f"{lo:.1f}-{lo+.1:.1f}","n":int(((pte>=lo)&(pte<lo+.1+(lo>.85)*.01)).sum()),"gozlenen":round(float(te[tcol][(pte>=lo)&(pte<lo+.1+(lo>.85)*.01)].mean()),3)} for lo in np.arange(0,1,.1) if ((pte>=lo)&(pte<lo+.1+(lo>.85)*.01)).sum()>0]
    return {"features":feats,"mean":mu.tolist(),"std":sd.tolist(),"coef":m.coef_[0].tolist(),"intercept":float(m.intercept_[0]),"yuksek_guven_esigi":th,
            "test":metrics(te[tcol],pte),"test_yuksek_esik":metrics(te[tcol],pte,th) if th else None,"guvenilirlik":rel}
def train_eval(df,out="model.json"):
    df=prep(df);feats=[f for f in FEATS if f in df and df[f].isna().mean()<0.3];df=df.dropna(subset=feats)
    cut=df["time"].sort_values().iloc[int(len(df)*0.8)]           # ZAMAN BAZLI: son %20 eğitim dışı
    tr,te=df[df["time"]<cut],df[df["time"]>=cut]
    if len(tr)<500 or te["y_snow"].sum()<20:sys.exit(f"Yetersiz veri: eğitim {len(tr)}, test kar olayı {int(te['y_snow'].sum())}")
    M={"snow":fit_logit(tr,te,feats,"y_snow"),"stick":fit_logit(tr,te,feats,"y_stick")}
    mu=tr[feats].mean();sd=tr[feats].std().replace(0,1);r=Ridge(alpha=5.0).fit((tr[feats]-mu)/sd,tr["y_cm"].clip(0,30))
    pc=np.clip(r.predict((te[feats]-mu)/sd),0,None)
    M["cm"]={"features":feats,"mean":mu.tolist(),"std":sd.tolist(),"coef":r.coef_.tolist(),"intercept":float(r.intercept_),"test_MAE_cm":round(float(np.mean(abs(pc-te["y_cm"].clip(0,30)))),3),"test_MAE_sifir_tahmin":round(float(te["y_cm"].clip(0,30).mean()),3)}
    M["meta"]={"egitim_bitis":str(cut),"egitim_n":len(tr),"test_n":len(te),"lokasyon_sayisi":int(df["location"].nunique()),"etiket":"ERA5/ERA5-Land veya --obs-csv istasyon","uyari":"Kural: son %20 zaman dilimi eğitim dışı test."}
    json.dump(M,open(out,"w",encoding="utf-8"),ensure_ascii=False,indent=1)
    open("rapor.txt","w",encoding="utf-8").write(json.dumps({k:{kk:vv for kk,vv in v.items() if kk in("test","test_yuksek_esik","test_MAE_cm","test_MAE_sifir_tahmin","yuksek_guven_esigi","guvenilirlik","egitim_bitis","egitim_n","test_n")} for k,v in M.items()},ensure_ascii=False,indent=1))
    print(open("rapor.txt",encoding="utf-8").read());return M
if __name__=="__main__":
    ap=argparse.ArgumentParser();ap.add_argument("--scope",default="fatsa",choices=["fatsa","ordu","turkey"]);ap.add_argument("--start",default="2022-11-01");ap.add_argument("--end",default=str(__import__("datetime").date.today()-__import__("datetime").timedelta(days=4)));ap.add_argument("--obs-csv");a=ap.parse_args()
    locs=locations(a.scope);json.dump(locs,open("locations.json","w",encoding="utf-8"),ensure_ascii=False,indent=1);print(len(locs),"konum")
    train_eval(build(locs,a.start,a.end,a.obs_csv))
