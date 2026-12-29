const test=require('node:test'), assert=require('node:assert/strict')
const {format,convert,pair,strength,timeline,basket}=require('../assets/core')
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
