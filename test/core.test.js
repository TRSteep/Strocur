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
 assert.deepEqual(pair({GEL,RUB},['GEL','RUB'],9),[[time,82.165/2.5762]])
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
