const day=86400
const periods=[
 ['1m:5d',300,60],['1m:5d',3600,60],['1m:5d',21600,60],
 ['1m:5d',43200,60],['1m:5d',day,60],['1h:1mo',7*day,3600],
 ['1d:1y',30*day,day],['1d:1y',91*day,day],['1d:1y',366*day,day],
 ['1wk:5y',Infinity,7*day],['1mo:max',Infinity,30*day]
]
const baskets=[
 {USD:20,EUR:20,GBP:20,CHF:20,JPY:20},
 {USD:15,EUR:15,GBP:10,CHF:10,JPY:10,CAD:10,AUD:10,SGD:10,NOK:5,SEK:5}
]
function number(s){
 if(!/^\d*[.,]?\d*$/.test(s))return NaN
 return Number(s.replace(',','.'))
}
function convert(s,rate,reverse=false){
 return reverse?number(s)/rate:number(s)*rate
}
function format(x,n){
 if(!Number.isFinite(x))return ''
 if(x!==0 && Math.abs(x)<0.5*10**-n)return x.toFixed(Math.min(20,Math.max(n,7-Math.floor(Math.log10(Math.abs(x)))))).replace(/0+$/,'')
 return x.toFixed(n)
}
// Preserve the typed decimal instead of rounding it through a JS Number.
function money(input,rate,reverse,places){
 if(!/^\d*([.,]\d*)?$/.test(input)||!/[0-9]/.test(input)||!(rate>0)||!Number.isFinite(rate))return ''
 function fraction(x){
  const [mantissa,exp='0']=String(x).replace(',','.').split('e')
  const [a,b='']=mantissa.split('.'),shift=Number(exp)-b.length
  return [BigInt(a+b)*10n**BigInt(Math.max(shift,0)),10n**BigInt(Math.max(-shift,0))]
 }
 const [a,b]=fraction(input),[c,d]=fraction(rate)
 const top=a*(reverse?d:c),bottom=b*(reverse?c:d)
 let n=places
 if(top>0n&&top*10n**BigInt(n)<bottom){
  while(n<24&&top*10n**BigInt(n)<bottom*10000000n)n++
 }
 const rounded=(top*10n**BigInt(n)*2n+bottom)/(2n*bottom)
 const raw=String(rounded).padStart(n+1,'0')
 const out=n?raw.slice(0,-n)+'.'+raw.slice(-n):raw
 return n>places?out.replace(/0+$/,''):out
}
function series(data,p){
 const map=new Map(), step=periods[p][2]
 data.t.forEach((t,i)=>{
   // A lone live quote is not a historical close, even after rounding its timestamp.
   if(data.v[i]>0 && t<data.time){
     // Yahoo labels summer bars at 23:00 UTC on the previous date.
     const offset=p>=6&&data.source==='Y'?3600:0
     const d=new Date((t+offset)*1000)
     const key=p===10?Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1)/1000:
       Math.floor((t+offset+(p===9?3*day:0))/step)*step-(p===9?3*day:0)
     map.set(key,data.v[i])
   }
 })
 return map
}
// All quotes are units per USD. Use only dates available for every constituent.
function timeline(data,codes,p,span=periods[p][1]){
 const keys=[...new Set(codes)].filter(c=>c!=='USD')
 const maps=keys.map(c=>series(data[c],p))
 const last=Math.min(...keys.map(c=>data[c].time))
 const row=(t,values)=>[t,Object.fromEntries([['USD',1],...keys.map((c,i)=>[c,values[i]])])]
 const rows=[]
 for(const t of maps[0].keys()){
   if(t>=last || t<last-span)continue
   const values=maps.map(m=>m.get(t))
   if(values.every(v=>v>0))rows.push(row(t,values))
 }
 if(p>=6 && rows.length<2)rows.length=0
 rows.push(row(Math.max(...keys.map(c=>data[c].time)),keys.map(c=>data[c].rate)))
 return rows
}
function mismatch(data){
 const quotes=Object.values(data)
 if(quotes.length<2)return false
 const [a,b]=quotes
 return quotes.some(q=>q.source&&q.source!=='Y')?
  Math.floor(a.time/day)!==Math.floor(b.time/day):Math.abs(a.time-b.time)>900
}
function pair(data,[a,b],p){
 if(!mismatch(data))return timeline(data,[a,b],p).map(([t,r])=>[t,r[b]/r[a]])
 // Compare actual common closes. Never backdate the newer spot quote.
 const maps=Object.entries(data).map(([c,q])=>[c,series(q,p)])
 const [left,right]=[a,b].map(c=>maps.find(([k])=>k===c)[1])
 const end=Math.min(data[a].time,data[b].time)
 return [...left].filter(([t])=>right.has(t)&&t<=end&&t>=end-periods[p][1]).map(([t,v])=>[t,right.get(t)/v])
}
function current(data,[a,b],rows){
 if(mismatch(data)&&Object.values(data).some(q=>q.source!=='Y'))return rows[rows.length-1]
 return [Math.max(...Object.values(data).map(q=>q.time)),(data[b]?.rate||1)/(data[a]?.rate||1)]
}
function covered(rows,p){
 return rows.length>=3 && (p>4||rows[rows.length-1][0]-rows[0][0]>=periods[p][1]*.6)
}
// Rankings must end on a date available for every member, even on local holidays.
function rankingRows(data,codes,p=6){
 const keys=[...new Set(codes)].filter(c=>c!=='USD')
 const closing={}
 for(const c of keys){
  const q=data[c]
  closing[c]={...q,t:[...q.t,q.time],v:[...q.v,q.rate],time:q.time+1}
 }
 const rows=timeline(closing,keys,p===5?6:p,Infinity)
 rows.pop()
 return rows.filter(([t])=>t>=rows[rows.length-1][0]-periods[p][1])
}
function rankSeries(data,codes,p,weights){
 const rows=rankingRows(data,Object.keys(weights),p)
 if(rows.length<2||rows[rows.length-1][0]-rows[0][0]<(p===9?5*365*day:periods[p][1])*.7)return []
 const base=rows.map(([t,r])=>[t,Math.exp(Object.entries(weights).reduce((s,[k,w])=>s+w*Math.log(r[k]),0)/100)])
 const results=[]
 for(const c of codes){
  const q=data[c]
  if(c!=='USD'&&!q)continue
  const prices=q&&series({...q,t:[...q.t,q.time],v:[...q.v,q.rate],time:q.time+1},p===5?6:p)
  const samples=base.map(([t,v])=>[t,v/(c==='USD'?1:prices.get(t))])
  if(!Number.isFinite(samples[0][1])||!Number.isFinite(samples[samples.length-1][1]))continue
  const values=samples.filter(([,v])=>Number.isFinite(v)).map(([t,v])=>[t,100*(v/samples[0][1]-1)])
  if(values.length>=base.length*.75)results.push({c,values,score:values[values.length-1][1]})
 }
 return results.sort((a,b)=>b.score-a.score)
}
function strength(rows,c,weights=baskets[0]){
 const members=Object.entries(weights)
 const index=rows.map(([t,r])=>[t,Math.exp(members.reduce((sum,[k,w])=>sum+w*Math.log(r[k]),0)/100)/r[c]])
 return index.map(([t,v])=>[t,100*(v/index[0][1]-1)])
}
if(typeof module!=='undefined')module.exports={money,covered,current,mismatch,rankSeries,format,convert,pair,strength,timeline,baskets,series,rankingRows}
