// Cache one series per provider. Re-fetch an overlap to capture revised closes.
const DAY=86400
const coins={BTC:'Bitcoin',ETH:'Ethereum',LTC:'Litecoin',XRP:'XRP',BNB:'BNB',SOL:'Solana',DOGE:'Dogecoin'}
// Yahoo returns dollars per coin. The converter uses units per dollar.
function normalize(c,q){
 if(!coins[c]||!q)return q
 return {...q,rate:1/q.rate,v:(q.v||[]).map(v=>v>0?1/v:null)}
}
const horizons={'1m':5*DAY,'1h':31*DAY,'1d':366*DAY,'1wk':1828*DAY,'1mo':Infinity}
const overlaps={'1m':1800,'1h':DAY,'1d':10*DAY,'1wk':21*DAY,'1mo':93*DAY}
const seconds=()=>Math.floor(Date.now()/1000)
function combine(old,fresh,step,now){
 const points=new Map()
 for(const q of [old,fresh]){
  if(!q)continue
  ;(q.t||[]).forEach((t,i)=>{
   const v=q.v?.[i]
   if(q===old&&old.source==='Y'&&t===old.time)return
   if(Number.isFinite(v)&&v>0&&t>=now-horizons[step]&&t<=now+DAY)points.set(t,v)
  })
 }
 const t=[...points.keys()].sort((a,b)=>a-b)
 return {t,v:t.map(k=>points.get(k)),rate:fresh.rate,time:fresh.time}
}
function providers(mode,manual,codes){
 if(mode==='manual')return [manual]
 if(mode==='market')return ['Y']
 const banks=codes.includes('GEL')?['NBG','CBR','ECB']:codes.includes('RUB')?['CBR','NBG','ECB']:['ECB','CBR','NBG']
 return mode==='official'?banks:['Y',...banks,'FX']
}
function recent(q,now){
 return !!q&&q.rate>0&&q.time<=now+DAY&&q.time>=now-(q.source==='Y'?4:7)*DAY
}
function sparse(q,p){
 if(!q)return true
 const threshold=[2,2,2,2,2,12,12,40,180,220,60][p]
 const maxGap=p===10?65:p===9?13:4
 return q.t.length<threshold || q.t.some((t,i)=>i>0&&t-q.t[i-1]>maxGap*DAY)
}
function jump(q){
 let i=q.t.length-1
 while(i>=0&&q.t[i]>q.time-DAY)i--
 return i>=0&&q.time-q.t[i]<=5*DAY&&Math.abs(q.rate/q.v[i]-1)>.06
}
// Fill only missing date buckets. Retain observed prices and reject mismatched scales.
function supplement(primary,backup,p){
 const bucket=typeof module==='undefined'?series:require('./core').series
 const a=bucket(primary,p),b=bucket(backup,p)
 if(!b.size)return primary
 if(a.size<3)return {...primary,t:backup.t,v:backup.v,history:backup.source,offline:primary.offline||backup.offline}
 const ratios=[]
 for(const [t,v] of b)if(a.has(t))ratios.push(a.get(t)/v)
 if(ratios.length<3)return primary
 ratios.sort((x,y)=>x-y)
 if(Math.abs(ratios[Math.floor(ratios.length/2)]-1)>.03)return primary
 const n=a.size
 for(const [t,v] of b)if(!a.has(t)&&t<primary.time)a.set(t,v)
 if(n===a.size)return primary
 const t=[...a.keys()].sort((x,y)=>x-y)
 return {...primary,t,v:t.map(k=>a.get(k)),history:primary.source+'+'+backup.source,offline:primary.offline||backup.offline}
}
const cache=new Map(),loading=new Map()
function stored(key){
 if(!cache.has(key)){
  try{cache.set(key,JSON.parse(Android.read(key)))}catch{cache.set(key,null)}
 }
 return cache.get(key)
}
function fetchSeries(source,c,p){
 const period=periods[p][0],step=period.split(':')[0],key=source+'_'+c+'_'+step
 const entry=stored(key),now=seconds()
 if(!Android.online())return Promise.resolve(entry?.q?{...entry.q,offline:true}:null)
 if(entry&&now-entry.at<(source==='Y'?60:3600)&&entry.at<=now)return Promise.resolve(entry.q)
 if(loading.has(key))return loading.get(key)
 const since=entry?.q?.t?.length?Math.max(0,entry.q.t[entry.q.t.length-1]-overlaps[step],now-horizons[step]):0
 const task=new Promise(resolve=>{
  pending[++seq]=resolve
  Android.request(seq,c,period,source,since)
 }).then(raw=>{
  if(!raw||!(raw.rate>0)||!(raw.time>0)){
   if(entry?.q)return {...entry.q,offline:true}
   return null
  }
  const q={...combine(entry?.q,normalize(c,raw),step,now),source}
  if(entry?.q&&entry.q.time>q.time)return {...entry.q,offline:true}
  const item={q,at:now}
  cache.set(key,item)
  Android.write(key,JSON.stringify(item))
  return q
 }).finally(()=>loading.delete(key))
 loading.set(key,task)
 return task
}
async function fromSource(source,c,p){
 if(coins[c])source='Y'
 const daily=source!=='Y'
 const histP=daily&&p<6?6:p
 const [hist,spot]=await Promise.all([fetchSeries(source,c,histP),p>=9?fetchSeries(source,c,6):null])
 if(daily&&p>=9&&!spot)return null
 if(!hist&&!spot)return null
 const q={...(hist||{source,t:[],v:[]})}
 if(spot&&(daily||!hist||spot.time>=hist.time))Object.assign(q,{time:spot.time,rate:spot.rate,offline:spot.offline||q.offline})
 if(daily&&p<5)Object.assign(q,{t:[],v:[],dailyOnly:true})
 return q
}
function snapshot(c,p){
 const raw=normalize(c,JSON.parse(Android.snapshot(c,periods[p][0].split(':')[0])))
 return raw?{...raw,offline:true,source:'Y',history:c==='GEL'&&p>=6?'FX':'Y'}:null
}
async function load(codes,p,ranking=null){
 const mode=cfg.mode||'auto',manual=cfg.provider||'Y'
 const keys=[...new Set(codes)].filter(c=>c!=='USD')
 const all=async source=>Object.fromEntries(await Promise.all(keys.map(async c=>[c,await fromSource(source,c,p)])))
 const order=ranking&&mode==='auto'?['FX','NBG','CBR','ECB','Y']:providers(mode,manual,codes)
 let best=null,count=-1
 for(const source of order){
  const data=await all(source)
  const n=keys.filter(c=>recent(data[c],seconds())).length
  const eligible=!ranking||ranking.every(c=>c==='USD'||recent(data[c],seconds()))
  if(eligible&&n>count){best=data;count=n}
  if(eligible&&(n===keys.length||ranking))break
 }
 if(!best)best=Object.fromEntries(keys.map(c=>[c,null]))
 for(const c of keys){
  if(!recent(best[c],seconds())){
   const seed=mode==='auto'||(order[0]==='Y'&&!(c==='GEL'&&p>=6))?snapshot(c,p):null
   const saved=best[c]?.offline||mode==='auto'?best[c]:null
   best[c]=seed&&(!saved||seed.time>saved.time)?seed:saved
   if(best[c])best[c].expired=!recent(best[c],seconds())
  }
 }
 if(mode==='auto'&&!ranking){
  await Promise.all(keys.map(async c=>{
   let q=best[c]
   if(!q||q.source!=='Y'||coins[c])return
   if(p>=6&&sparse(q,p)){
    const backup=await fromSource('FX',c,p)
    const reserve=backup||snapshot(c,p)
    if(reserve)q=supplement(q,reserve.history?{...reserve,source:reserve.history}:reserve,p)
   }
   const daily=p>=9?stored('Y_'+c+'_1d')?.q:q
   if(daily&&jump(daily)){
    const check=await fromSource(providers('official',null,[c])[0],c,6)
    const verified=recent(check,seconds())&&Math.abs(check.rate/q.rate-1)<.03
    q={...q,warning:!verified,checked:verified?check.source:null}
   }
   best[c]=q
  }))
 }
 return best
}
if(typeof module!=='undefined')module.exports={combine,providers,recent,sparse,jump,supplement,normalize,coins}
