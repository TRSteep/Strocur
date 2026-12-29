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
 if(x!==0 && Math.abs(x)<0.5*10**-n)return x.toPrecision(2)
 return x.toFixed(n)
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
 rows.push(row(last,keys.map(c=>data[c].rate)))
 return rows
}
function pair(data,[a,b],p){
 return timeline(data,[a,b],p).map(([t,r])=>[t,r[b]/r[a]])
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
function strength(rows,c,weights=baskets[0]){
 const members=Object.entries(weights)
 const index=rows.map(([t,r])=>[t,Math.exp(members.reduce((sum,[k,w])=>sum+w*Math.log(r[k]),0)/100)/r[c]])
 return index.map(([t,v])=>[t,100*(v/index[0][1]-1)])
}
if(typeof module!=='undefined')module.exports={format,convert,pair,strength,timeline,baskets,series,rankingRows}
