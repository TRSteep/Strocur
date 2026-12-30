const test=require('node:test'), assert=require('node:assert/strict')
const {format,convert,pair,strength,timeline,baskets}=require('../assets/core')
const basket=Object.keys(baskets[0])
test('classic and extended baskets use their assigned percentage weights',()=>{
 const base=Object.fromEntries(Object.keys(baskets[1]).map(c=>[c,1]))
 for(const weights of baskets)assert.equal(Object.values(weights).reduce((a,b)=>a+b),100)
 for(const [code,weight] of [['EUR',15],['CAD',10],['NOK',5]]){
  const rows=[[0,base],[1,{...base,[code]:2}]]
  const score=strength(rows,'USD',baskets[1])[1][1]
  assert.ok(Math.abs(score-100*(2**(weight/100)-1))<1e-10)
  if(code!=='EUR')assert.equal(strength(rows,'USD')[1][1],0)
 }
})
const {combine,providers,recent,sparse,jump,supplement}=require('../assets/sources')
test('crypto USD prices are inverted once, including history and missing values',()=>{
 const {normalize,coins}=require('../assets/sources')
 assert.equal(Object.keys(coins).length,7)
 const BTC=normalize('BTC',q(40000,50000)),RUB=q(80,90)
 assert.equal(BTC.v[1],null)
 assert.equal(pair({BTC,RUB},['BTC','RUB'],0).at(-1)[1],4500000)
 assert.equal(pair({BTC},['USD','BTC'],0).at(-1)[1],1/50000)
 assert.equal(normalize('DOGE',q(.2,.25)).rate,4)
})
test('strength periods use daily history for a week and weekly prices for five years',()=>{
 const {rankingRows}=require('../assets/core')
 const t=Array.from({length:1820},(_,i)=>(i+1)*86400)
 const data={EUR:{t,v:t.map(()=>1),rate:1,time:t.at(-1)}}
 for(const [p,n] of [[5,8],[6,31],[7,92],[8,367],[9,261]]){
  assert.equal(rankingRows(data,['USD','EUR'],p).length,n)
 }
})
test('ranking excludes a closing price from a different day',()=>{
 const d=86400
 const data={EUR:{t:[d,2*d,3*d],v:[1,2,3],time:4*d,rate:10},GBP:{t:[d,2*d],v:[2,3],time:3*d,rate:4}}
 const rows=require('../assets/core').rankingRows(data,['USD','EUR','GBP'])
 assert.deepEqual(rows.at(-1),[3*d,{USD:1,EUR:3,GBP:4}])
})
test('routing respects manual and bank priorities',()=>{
 assert.deepEqual(providers('manual','ECB',['RUB']),['ECB'])
 assert.deepEqual(providers('market',null,['GEL']),['Y'])
 assert.equal(providers('official',null,['GEL','RUB'])[0],'NBG')
 assert.equal(providers('official',null,['EUR','RUB'])[0],'CBR')
 assert.equal(providers('auto',null,['JPY'])[0],'Y')
})
test('incremental update keeps history, replaces corrected bars and ignores invalid prices',()=>{
 const merged=combine({t:[1,2],v:[5,6]},{t:[2,3,4],v:[7,null,8],time:4,rate:8},'1d',4)
 assert.deepEqual(merged.t,[1,2,4])
 assert.deepEqual(merged.v,[5,7,8])
 assert.ok(!recent(merged,864000))
 assert.ok(sparse(merged,9))
 assert.ok(jump({t:[1,2],v:[100,105],time:90000,rate:115}))
})
test('supplement does not overwrite market closes or mix incompatible scales',()=>{
 const d=86400
 const a={source:'Y',t:[d,2*d,4*d],v:[1,2,4],rate:5,time:5*d}
 const b={source:'FX',t:[d,2*d,3*d,4*d],v:[1,2.01,3,4],rate:5,time:5*d}
 assert.deepEqual(supplement(a,b,6).v,[1,2,3,4])
 assert.equal(supplement(a,{...b,v:[12,20,30,40]},6),a)
})
test('conversion',()=>{
 assert.equal(convert('2,5',80),200)
 assert.equal(convert('200',80,true),2.5)
 assert.equal(format(2,3),'2.000')
 assert.ok(Number(format(.00001,2))>0)
 assert.ok(Number.isNaN(convert('2..3',4)))
})
const q=(v,rate)=>({t:[600,660,720,780],v:[v,null,v,v],time:901,rate})
test('GEL/RUB: a single quote cannot become a five-year chart',()=>{
 const time=1798516901
 const GEL={t:[time],v:[2.576200008],time,rate:2.5762}
 const RUB={t:[1797206400,1797811200,1798416000],v:[78,81,82],time:time+60,rate:82.165}
 assert.deepEqual(pair({GEL,RUB},['GEL','RUB'],9),[[time+60,82.165/2.5762]])
 GEL.t=RUB.t
 GEL.v=[2.6,2.7,2.5]
 const rows=pair({GEL,RUB},['GEL','RUB'],9)
 assert.equal(rows.length,4)
 assert.equal(rows[0][1],78/2.6)
 assert.equal(rows[2][1],82/2.5)
})
test('cross rates and period',()=>{
 const data={EUR:q(.8,1),RUB:q(80,90)}
 assert.deepEqual(pair(data,['EUR','RUB'],0),[[720,100],[780,100],[901,90]])
 assert.equal(pair(data,['RUB','USD'],0).pop()[1],1/90)
})
test('a stronger ruble leaves the basket unchanged',()=>{
 const data=Object.fromEntries(basket.slice(1).map(c=>[c,q(1,1)]))
 data.RUB=q(100,80)
 const rows=timeline(data,[...basket,'RUB'],1)
 assert.equal(strength(rows,'USD').pop()[1],0)
 assert.equal(strength(rows,'RUB').pop()[1],25)
})
test('a falling dollar also lifts the other basket currencies',()=>{
 const rows=[[0,{USD:1,EUR:1,GBP:1,CHF:1,JPY:1}],[1,{USD:1,EUR:.9,GBP:.9,CHF:.9,JPY:.9}]]
 assert.ok(strength(rows,'USD')[1][1]<0)
 assert.ok(strength(rows,'EUR')[1][1]>0)
})
const {money,mismatch,current,covered,rankSeries}=require('../assets/core')
test('decimal inputs retain significant digits',()=>{
 assert.equal(money('9007199254740993',1,false,0),'9007199254740993')
 assert.equal(money('1',.00001234567,false,4),'0.00001234567')
 assert.equal(money('0,00001234567',.00001234567,true,4),'1.0000')
 assert.equal(money('1.005',1,false,2),'1.01')
 assert.equal(money('1',1e-8,false,4),'0.00000001')
})
test('asynchronous quotes do not backdate a new price',()=>{
 const d=86400
 const a={source:'Y',time:10*d,t:[d,2*d],v:[1,2],rate:3}
 const data={EUR:a,RUB:{...a,time:12*d,rate:90}}
 const rows=pair(data,['EUR','RUB'],6)
 assert.ok(mismatch(data))
 assert.deepEqual(rows,[[d,1],[2*d,1]])
 assert.deepEqual(current(data,['EUR','RUB'],rows),[12*d,30])
 assert.equal(covered([[0,1],[2,1],[4,1]],0),false)
})
test('16 weeks of GEL cannot shrink five years of RUB',()=>{
 const t=Array.from({length:260},(_,i)=>(i+1)*7*86400)
 const x={time:t.at(-1),t,v:t.map(()=>1),rate:1}
 const data={EUR:x,GBP:x,CHF:x,JPY:x,RUB:x,GEL:{...x,t:t.slice(-16),v:x.v.slice(-16)}}
 const results=rankSeries(data,['RUB','GEL'],9,baskets[0])
 assert.equal(results.length,1)
 assert.equal(results[0].c,'RUB')
 assert.equal(results[0].values.length,260)
})
test('reject malformed data before updating cache',()=>{
 const {validSeries}=require('../assets/sources')
 assert.ok(validSeries(q(2,2),1000))
 for(const change of [{v:[]},{rate:Infinity},{time:9999999},{t:[null,1,2,3]}])
  assert.ok(!validSeries({...q(2,2),...change},1000))
})
function providerFixture(mode,answer){
 const fs=require('node:fs'),vm=require('node:vm')
 const calls=[],pending={}
 const Android={
  read:()=>null,write:()=>{},online:()=>true,snapshot:()=>null,
  request(id,code,period,source,since){
   calls.push({code,period,source,since})
   pending[id](answer(code,source))
  }
 }
 const source=['core','sources'].map(f=>fs.readFileSync(__dirname+'/../assets/'+f+'.js','utf8')).join('\n')
 const load=vm.runInNewContext(source+'\n;load',{Android,cfg:{mode,provider:'CBR'},pending,seq:0,queueMicrotask})
 return {load,calls}
}
test('bank requests batch eight codes and select matching calendar dates',async()=>{
 const d=86400,t=Math.floor(Date.now()/1000/d)*d
 const {load,calls}=providerFixture('manual',codes=>Object.fromEntries(codes.split(',').map(c=>{
  const end=c==='RUB'?t:t-d
  return [c,{time:end,rate:4,t:[end-2*d,end-d,end],v:[1,2,4]}]
 })))
 const data=await load(['EUR','RUB'],6)
 assert.equal(data.RUB.time,t-d)
 assert.equal(data.RUB.rate,2)
 assert.equal(calls.length,1)
 await load(['GBP','CAD','JPY','CNY','KZT','CHF','NOK','SGD','SEK'],6)
 assert.equal(calls.length,3)
})
test('fresh market data and cached history share one request for a repeated pair',async()=>{
 const t=Math.floor(Date.now()/1000)
 const {load,calls}=providerFixture('market',()=>({time:t,rate:10,t:[t-900,t-600],v:[8,9]}))
 await Promise.all([load(['USD','RUB'],9),load(['RUB','USD'],9)])
 await load(['USD','RUB'],9)
 assert.equal(calls.length,1)
})
