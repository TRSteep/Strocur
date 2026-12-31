const $=s=>document.querySelector(s), main=$('main'), dialog=$('dialog')
const flags={USD:'🇺🇸',RUB:'🇷🇺',EUR:'🇪🇺',GBP:'🇬🇧',CHF:'🇨🇭',JPY:'🇯🇵',CNY:'🇨🇳',KZT:'🇰🇿',TRY:'🇹🇷',AED:'🇦🇪',THB:'🇹🇭',GEL:'🇬🇪',AMD:'🇦🇲',BYN:'🇧🇾',UZS:'🇺🇿',INR:'🇮🇳',AUD:'🇦🇺',CAD:'🇨🇦',NZD:'🇳🇿',PLN:'🇵🇱',SEK:'🇸🇪',NOK:'🇳🇴',HKD:'🇭🇰',SGD:'🇸🇬',VND:'🇻🇳',BRL:'🇧🇷',KRW:'🇰🇷',IDR:'🇮🇩',ILS:'🇮🇱',CZK:'🇨🇿',MXN:'🇲🇽',ZAR:'🇿🇦'}
const cfg=JSON.parse(localStorage.settings||'null')||{lang:'ru',digits:4,list:Object.keys(flags).slice(0,12),curr:['USD','RUB'],pairs:[['USD','RUB'],['EUR','RUB'],['EUR','USD']]}
const save=()=>localStorage.settings=JSON.stringify(cfg)
function syncTheme(){
 document.documentElement.classList.toggle('dark',Android.isDark())
}
syncTheme()
Object.assign(flags,{BTC:'₿',ETH:'Ξ',LTC:'Ł',XRP:'✕',BNB:'◆',SOL:'≋',DOGE:'Ð'})
cfg.count=cfg.count||3
cfg.pairsPeriod=cfg.pairsPeriod||6
cfg.powerPeriod=cfg.powerPeriod||6
cfg.basket=cfg.basket===1?1:0
const defaults=[['GBP','USD'],['CNY','RUB'],['BTC','USD'],['ETH','USD']]
while(cfg.pairs.length<7)cfg.pairs.push(defaults[cfg.pairs.length-3])
const visiblePairs=()=>cfg.pairs.slice(0,cfg.count)
const groupOpen=new Set()
let page='home',period=9,short=4,long=9,active=0,amount='1',version=0,seq=0
const tr=(a,b)=>cfg.lang==='ru'?a:b
const nameOf=c=>coins[c]||(Intl.DisplayNames?new Intl.DisplayNames([cfg.lang],{type:'currency'}).of(c):c)
const paths={
 settings:'M10 2h4l.7 2.6 2 .9 2.4-1.1 2.6 3.7-1.9 2v3.8l1.9 2-2.6 3.7-2.4-1.1-2 .9L14 22h-4l-.7-2.6-2-.9-2.4 1.1-2.6-3.7 1.9-2v-3.8l-1.9-2 2.6-3.7 2.4 1.1 2-.9Z M15.5 12a3.5 3.5 0 1 0-7 0 3.5 3.5 0 1 0 7 0',
 swap:'M3 8h18l-5-5M21 16H3l5 5',x:'M6 6l12 12M6 18L18 6',down:'M6 9l6 6 6-6',back:'M20 12H4l7-7M4 12l7 7',
 pairs:'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
 power:'M4 20v-5M10 20V9M16 20V4M22 20V1',open:'M5 19 19 5M7 5h12v12',refresh:'M21 4v6h-6M21 10a9 9 0 1 0-1 7'}
const icon=k=>`<svg class="icon" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`
const btn=(action,label,cls='',title='')=>`<button class="${cls}" data-action="${action}" aria-label="${title||label.replace(/<[^>]+>/g,'')}">${label}</button>`
const labels=()=>({home:'Strocur',settings:tr('Настройки','Settings'),pairs:tr('Валютные пары','Currency pairs'),power:tr('Сила валюты','Currency strength'),detail:cfg.curr.join(' / ')})
const fmt=x=>format(x,cfg.digits)
document.addEventListener('click',e=>{
 const action=e.target.closest('button')?.dataset.action
 if(!action)return
 const [key,v,i,j]=action.split(':')
 switch(key){
  case 'back':return back()
  case 'go':return go(v)
  case 'close':return dialog.close()
  case 'reset':return reset()
  case 'select':return selectCode(v,+i,+j)
  case 'pick':return pick(+v,+i)
  case 'swap':cfg.curr.reverse();break
  case 'theme':
   Android.setThemeMode(+v)
   syncTheme()
   render()
   return
  case 'period':period=+v;break
  case 'short':short=+v;break
  case 'long':long=+v;break
  case 'history':if(page==='home')period=6;else long=6;break
  case 'count':case 'basket':case 'pairsPeriod':case 'powerPeriod':cfg[key]=+v;break
  case 'retry':break
  default:return
 }
 save();render()
})
document.addEventListener('input',e=>{if(e.target.hasAttribute('data-field'))update(+e.target.dataset.field)})
document.addEventListener('toggle',e=>{
 const i=+e.target.dataset.group
 if(e.target.isConnected&&Number.isInteger(i))e.target.open?groupOpen.add(i):groupOpen.delete(i)
},true)
document.addEventListener('change',({target:t})=>{
 const {code,setting}=t.dataset
 if(code)return toggle(code,t.checked)
 if(['digits','lang','mode','provider'].includes(setting)){
  cfg[setting]=setting==='digits'?+t.value:t.value
  save();render()
 }
})
const pending={}
function refresh(){
 if(document.hidden||dialog.open||page==='settings')return
 if(page==='home')draw('big',period,version,true)
 else if(page==='detail'){draw('top',short,version,true);draw('bottom',long,version,false)}
 else if(page==='pairs')visiblePairs().forEach((_,j)=>showPair(j,version))
 else power(version)
}
function receive(id,data){pending[id]?.(data);delete pending[id]}
const sources=()=>({Y:'Yahoo Finance',FX:'Frankfurter',CBR:tr('ЦБ РФ','Bank of Russia'),NBG:tr('Нацбанк Грузии','National Bank of Georgia'),ECB:tr('ЕЦБ','ECB')})
const modes=()=>({auto:tr('Автоматический','Automatic'),market:tr('Рыночный','Market'),official:tr('Официальный','Central bank'),manual:tr('Ручной выбор','Manual')})
function describe(data){
 const quotes=Object.values(data).filter(Boolean)
 const names=keys=>[...new Set(keys.flatMap(x=>x.split('+')))].map(k=>sources()[k]).join(' + ')
 const spot=names(quotes.map(q=>q.source))
 const history=names(quotes.map(q=>q.history||q.source))
 const checked=quotes.find(q=>q.checked)
 return [spot,quotes.some(q=>q.aligned)?tr('Общая дата','Common date'):'',history!==spot?tr('График ','Chart ')+history:'',
  checked?tr('Сверено с ','Checked with ')+sources()[checked.checked]:'',
  quotes.some(q=>q.warning)?tr('⚠ Скачок не подтверждён','⚠ Unconfirmed jump'):'',
  quotes.some(q=>q.expired)?tr('⚠ Устаревший курс','⚠ Stale quote'):'',
  stale(data)?offline():''].filter(Boolean).join(' · ')
}
function stamp(data,t){
 if(mismatch(data)&&Object.values(data).every(q=>q.source==='Y'))
  return '≈ '+Object.entries(data).map(([c,q])=>c+' '+date(q.time,false,true)+' '+date(q.time,true)).join(' / ')
 return Object.values(data).every(q=>q.source==='Y')?date(t,false,true)+' · '+date(t,true):date(t)
}
function options(items,value){
 return Object.entries(items).map(([k,v])=>'<option value="'+k+'" '+(k===value?'selected':'')+'>'+v+'</option>').join('')
}
const stale=d=>Object.values(d).some(x=>x?.offline)
const offline=()=>tr('Сохранённые данные','Cached data')
const error=()=>btn('retry',icon('refresh')+tr('Нет данных · Повторить','No data · Retry'),'retry')
const busy=()=>'<div class="busy"></div>'
function tabs(list,current,key){
 const names=tr(['5 мин','1 ч','6 ч','12 ч','1Д','1Н','1М','3М','1Г','5Л','Макс'],['5m','1h','6h','12h','1D','1W','1M','3M','1Y','5Y','Max'])
 return '<div class="tabs">'+list.map(i=>btn(key+':'+i,names[i],current===i?'on':'')).join('')+'</div>'
}
function date(t,time=false,local=false){
 return new Date(t*1000).toLocaleString(cfg.lang,time?{hour:'2-digit',minute:'2-digit'}:{timeZone:local?undefined:'UTC',day:'numeric',month:'short',year:'2-digit'})
}
function graph(rows,mini=false){
 if(rows.length<2)return '<small>'+tr('Мало данных','Too few quotes')+'</small>'
 const v=rows.map(r=>r[1]),lo=Math.min(...v),hi=Math.max(...v),span=hi-lo||Math.abs(hi)*.001||1
 const w=mini?120:320,h=mini?44:180,end=rows.length-1
 const x=i=>4+(w-8)*(rows[i][0]-rows[0][0])/(rows[end][0]-rows[0][0])
 const y=n=>6+(h-12)*(hi===lo?.5:(hi-n)/span)
 const color=v[end]>=v[0]?'var(--rise)':'var(--fall)',id='g'+(++seq)
 const line=v.map((n,i)=>(i?'L':'M')+x(i).toFixed(2)+' '+y(n).toFixed(2)).join('')
 const grid=mini?'':[0,1,2,3,4].map(i=>`<path stroke="var(--grid)" stroke-dasharray="4 4" d="M0 ${6+i*42}H320"/>`).join('')
 const svg=`<svg class="plot" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none"><defs><linearGradient id="${id}" x2="0" y2="1"><stop stop-color="${color}" stop-opacity=".22"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>${grid}<path d="${line}V${h}H4Z" fill="url(#${id})"/><path d="${line}" stroke="${color}" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round" fill="none"/><circle cx="${w-4}" cy="${y(v[end])}" r="3.4" fill="${color}"/></svg>`
 if(mini)return svg
 const intraday=rows[end][0]-rows[0][0]<=day
 const times=[rows[0][0],(rows[0][0]+rows[end][0])/2,rows[end][0]]
 return `<div class="canvas">${svg}<aside>${[0,1,2,3,4].map(i=>'<span>'+format(hi-i*(hi-lo)/4,Math.max(cfg.digits,Math.min(8,Math.ceil(-Math.log10(span/4))+1)))+'</span>').join('')}</aside></div><footer>${times.map(t=>'<span>'+date(t,intraday)+'</span>').join('')}</footer>`
}
function change(v){
 return `<b class="badge ${v<0?'negative':''}">${v>0?'+':''}${v.toFixed(2)}%</b>`
}
const delta=r=>change(100*(r[r.length-1][1]/r[0][1]-1))
function go(next){page=next;render();window.scrollTo(0,0)}
function back(){
 if(dialog.open){dialog.close();return true}
 if(page==='home')return false
 go('home');return true
}
function pick(i,j=-1){
 const list=j<0?cfg.list:Object.keys(flags)
 dialog.innerHTML='<header><h3>'+tr('Выбор валюты','Select currency')+'</h3>'+btn('close',icon('x'),'round',tr('Закрыть','Close'))+'</header>'+list.map(c=>btn(`select:${c}:${i}:${j}`,flags[c]+' '+c+' <small>'+nameOf(c)+'</small>','choice')).join('')
 dialog.showModal();dialog.scrollTop=0
}
function selectCode(c,i,j){
 const pair=j<0?cfg.curr:cfg.pairs[j]
 if(pair[1-i]===c)pair.reverse()
 else pair[i]=c
 dialog.close();save();render()
}
function selector(c,i,j=-1){
 return btn('pick:'+i+':'+j,'<span>'+flags[c]+'</span>'+c+icon('down'),'currency')
}
let rate
function update(i){
 const input=$('#i'+i)
 if(!input)return
 active=i;amount=input.value
 const target=$('#i'+(1-i))
 target.value=amount&&rate?money(amount,rate,i===1,cfg.digits):''
 for(const field of [input,target]){
  const size=Math.min(30,(field.clientWidth-8)/(.56*Math.max(1,field.value.length)))
  field.style.fontSize=Math.max(12,size)+'px'
 }
}
function reset(){ $('#i0').value='1';update(0) }
function panel(id,list,current,key){
 return `<section class="chart">${tabs(list,current,key)}<div id="${id}" class="body">${busy()}</div></section>`
}
async function draw(id,p,ver,headline){
 const [a,b]=cfg.curr,data=await load([a,b],p)
 if(version!==ver)return
 const box=$('#'+id)
 const rows=Object.values(data).includes(null)?null:pair(data,[a,b],p)
 const spot=rows&&current(data,[a,b],rows)
 if(!spot){
   box.onclick=null;box.innerHTML=error()
   if(headline){
    rate=null;$('#unit').textContent='—'
    if(page==='home')update(active)
    $('#stamp').textContent=tr('Курс недоступен','Rate unavailable')
   }
   return
 }
 const [t,value]=spot
 if(headline){
   rate=value
   if(page==='home')update(active)
   $('#stamp').textContent=stamp(data,t)
   $('#unit').textContent='1 '+a+' = '+fmt(value)+' '+b
 }
 const daily=Object.values(data).some(q=>q.dailyOnly)
 const enough=covered(rows,p)
 box.innerHTML='<div class="row"><strong>'+a+' / '+b+'</strong>'+(enough?delta(rows):'')+(page==='home'?icon('open'):'')+'</div>'+
  (p<5&&(!enough||daily)?btn('history',tr('Мало данных · Открыть 30 дней','Sparse data · Open 30 days'),'retry'):graph(rows))+
  '<div class="source">'+describe(data)+'</div>'
 box.onclick=page==='home'?e=>{if(!e.target.closest('button'))go('detail')}:null
}
async function showPair(j,ver){
 const p=cfg.pairsPeriod,codes=cfg.pairs[j],data=await load(codes,p)
 if(version!==ver)return
 const box=$('#p'+j)
 const rows=Object.values(data).includes(null)?null:pair(data,codes,p)
 const spot=rows&&current(data,codes,rows)
 if(!spot){box.nextElementSibling.textContent='';box.innerHTML=error();return}
 box.innerHTML='<div><strong>'+fmt(spot[1])+'</strong><br>'+(rows.length>1?delta(rows):'')+'</div>'+graph(rows,true)
 box.nextElementSibling.textContent=describe(data)+' · '+stamp(data,spot[0])
}
async function power(ver){
 const weights=baskets[cfg.basket],basket=Object.keys(weights)
 const p=cfg.powerPeriod,data=await load([...basket,...cfg.list],p===5?6:p,basket)
 if(version!==ver)return
 const box=$('#ranking')
 if(basket.some(c=>c!=='USD'&&!data[c])){box.innerHTML=error();return}
 const results=rankSeries(data,cfg.list,p,weights)
 const valid=results.map(r=>r.c)
 const rows=results[0]?.values
 if(!rows){box.innerHTML=error();return}
 box.innerHTML=results.map(({c,values,score},i)=>`<div class="rank"><small>${i+1}</small><strong>${flags[c]} ${c}</strong>${graph(values,true)}${change(score)}</div>`).join('')+
 '<div class="source">'+date(rows[0][0])+' — '+date(rows[rows.length-1][0])+' · '+describe(data)+'</div>'+
 (valid.length<cfg.list.length?'<small>'+tr('Недостаточно истории за период для ','Insufficient history for ')+cfg.list.filter(c=>!valid.includes(c)).join(', ')+'</small>'+error():'')
}
function toggle(c,on){
 cfg.list=Object.keys(flags).filter(x=>x===c?on:cfg.list.includes(x))
 for(let i=0;i<2;i++)if(!cfg.list.includes(cfg.curr[i]))cfg.curr[i]=cfg.list.find(x=>x!==cfg.curr[1-i])
 save();render()
}
function switcher(key,values,names=values,selected=cfg[key]){
 return '<div class="tabs switcher">'+values.map((v,i)=>btn(key+':'+v,String(names[i]),selected===v?'on':'')).join('')+'</div>'
}
function rangeBar(){
 return switcher(page+'Period',[5,6,7,8,9],tr(['Неделя','30 дней','Квартал','Год','5 лет'],['Week','30 days','Quarter','Year','5 years']))
}
function groups(){
 const free='USD EUR GBP CHF JPY AUD CAD NZD PLN SEK NOK HKD SGD ILS CZK MXN ZAR AED'.split(' ')
 const rest=Object.keys(flags).filter(c=>!coins[c]&&!free.includes(c))
 const titles=tr(['Свободно конвертируемые','Неконвертируемые','Криптовалюты'],['Freely convertible','Non-convertible','Cryptocurrencies'])
 const notes=['',tr('Включая валюты с частичными ограничениями. Группировка условная.','Includes partially restricted currencies. Groups are indicative.'),tr('Для криптовалют во всех режимах используется Yahoo Finance.','Crypto prices use Yahoo Finance in every mode.')]
 return [free,rest,Object.keys(coins)].map((list,i)=>{
  const count=list.filter(c=>cfg.list.includes(c)).length
  const items=list.map(c=>`<label>${flags[c]} ${c} <small>${nameOf(c)}</small><input type="checkbox" data-code="${c}" ${cfg.list.includes(c)?'checked '+(cfg.list.length===2?'disabled':''):''}></label>`).join('')
  return `<details ${groupOpen.has(i)?'open':''} data-group="${i}"><summary>${titles[i]} <small>${count}/${list.length}</small></summary>${notes[i]?'<small>'+notes[i]+'</small>':''}${items}</details>`
 }).join('')
}
function settings(){
 main.innerHTML+=`<section class="appearance"><h3>${tr('Тема','Theme')}</h3>${switcher('theme',[0,1,2],tr(['Системная','Светлая','Тёмная'],['System','Light','Dark']),Android.theme())}</section>
 <section><label>${tr('Язык','Language')}<select data-setting="lang"><option value="ru" ${cfg.lang==='ru'?'selected':''}>Русский</option><option value="en" ${cfg.lang==='en'?'selected':''}>English</option></select></label>
 <label>${tr('Знаков после точки','Decimal places')}<select data-setting="digits">${Array.from({length:9},(_,i)=>'<option '+(i===cfg.digits?'selected':'')+'>'+i+'</option>').join('')}</select></label></section>
 <section><label>${tr('Режим курса','Rate mode')}<select data-setting="mode">${options(modes(),cfg.mode||'auto')}</select></label>
 ${cfg.mode==='manual'?'<label>'+tr('Источник','Provider')+'<select data-setting="provider">'+options(sources(),cfg.provider||'Y')+'</select></label>':''}
 <small>${tr('Центробанки публикуют дневные курсы. Данные банков доступны через Frankfurter.','Banks publish daily rates via Frankfurter.')}</small></section>
 <h3>${tr('Валюты','Currencies')} · ${cfg.list.length}</h3><section class="groups">${groups()}</section><div class="source">Strocur ${Android.version()}</div>`
}
function render(){
 const ver=++version,L=labels()
 document.documentElement.lang=cfg.lang
 main.className=page
 const home=page==='home',detail=page==='detail'
 main.innerHTML='<header>'+(home?'<div class="brand">'+icon('swap')+'</div>':btn('back',icon('back'),'round',tr('Назад','Back')))+
 '<div><h2>'+L[page]+'</h2>'+((home||detail)?'<small id="stamp">…</small>':'')+'</div>'+
 (home?btn('go:settings',icon('settings'),'round',L.settings):'')+'</header>'
 if(home||detail){
  const [a,b]=cfg.curr
  rate=null
  const field=i=>`<input id="i${i}" type="text" inputmode="decimal" maxlength="18" aria-label="${cfg.curr[i]}" data-field="${i}">`
  const unit='<div id="unit">…</div>'
  if(home){
   main.innerHTML+=`<section class="converter"><div class="inputs">${selector(a,0)}${btn('swap',icon('swap'),'round blue',tr('Поменять местами','Swap'))}${selector(b,1)}${field(0)}${btn('reset',icon('x'),'round',tr('Сбросить','Reset'))}${field(1)}</div>${unit}</section>`+
    panel('big',[4,5,6,7,8,9,10],period,'period')+
    '<nav>'+['pairs','power'].map(k=>btn('go:'+k,icon(k)+L[k])).join('')+'</nav>'
   $('#i'+active).value=amount;update(active)
   draw('big',period,ver,true)
  }else{
   main.innerHTML+=unit+panel('top',[0,1,2,3,4],short,'short')+panel('bottom',[5,6,7,8,9,10],long,'long')
   draw('top',short,ver,true);draw('bottom',long,ver,false)
  }
 }else if(page==='settings')settings()
 else if(page==='pairs'){
  main.classList.toggle('compact',cfg.count>=5)
  const countBar='<div class="count" role="group" aria-label="'+tr('Количество пар','Number of pairs')+'">'+switcher('count',[3,5,7])+'</div>'
  main.querySelector('header').insertAdjacentHTML('beforeend',countBar)
  main.innerHTML+=rangeBar()+visiblePairs().map(([a,b],j)=>
   `<section class="watch"><div class="row">${selector(a,0,j)} / ${selector(b,1,j)}</div><div class="spark" id="p${j}">${busy()}</div><div class="source"></div></section>`).join('')
  visiblePairs().forEach((_,j)=>showPair(j,ver))
 }else{
  const members=Object.keys(baskets[cfg.basket])
  main.innerHTML+=rangeBar()+switcher('basket',[0,1],tr(['Классическая','Расширенная'],['Classic','Extended']))+
   '<div class="compare"><b>'+members.slice(0,5).join(' · ')+(members.length>5?'<br>'+members.slice(5).join(' · '):'')+
   '</b></div><section id="ranking">'+busy()+'</section>'
  power(ver)
 }
 if(page!=='settings')main.insertAdjacentHTML('beforeend','<div class="source">Strocur '+Android.version()+' · '+tr('Возможна задержка котировок','Quotes may be delayed')+'</div>')
}
render()
setInterval(refresh,65000)
document.addEventListener('visibilitychange',refresh)
