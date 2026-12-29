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
