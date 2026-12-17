import {snapshot,rolling,ratio,flowProfile,candleScale} from './model.mjs';
const $=id=>document.getElementById(id);
const money=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2});
const stockPrice=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:3,maximumFractionDigits:3});
const signed=new Intl.NumberFormat('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:2,signDisplay:'exceptZero'});
const fmt=(v,s=false)=>Number.isFinite(v)?(s?signed:money).format(v):'—';
const pct=(v,s=false)=>v===null?'—':fmt(v,s)+'%';
const tone=v=>v>0?'pos':v<0?'neg':'';
const nspace='http://www.w3.org/2000/svg';

function elt(tag,txt,attrs={}){
  const el=document.createElement(tag);
  if(txt!==null) el.textContent=txt;
  for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  return el;
}
function svg(parent,tag,attrs={},text=null){
  const el=document.createElementNS(nspace,tag);
  for(const [k,v] of Object.entries(attrs)) el.setAttribute(k,v);
  if(text!==null) el.textContent=text;
  parent.append(el);return el;
}
function row(host,cells){
  const tr=elt('tr',null);host.append(tr);
  cells.forEach((c,i)=>tr.append(c instanceof Node?c:Array.isArray(c)?elt(i?'td':'th',c[0],i?{class:c[1]}:{scope:'row'}):elt(i?'td':'th',c,i?{}:{scope:'row'})));
}
function card(host,label,value,caption,sty='',lead=false,unit=''){
  const el=elt('article',null,{class:'card'+(lead?' lead':'')+(unit?' metric-card':'')});
  const number=elt('strong',value,{class:sty});
  const metric=unit?elt('p',null,{class:'metric-value'}):number;
  if(unit)metric.append(number,' ',elt('span',unit,{class:'metric-unit'}));
  el.append(elt('p',label,{class:'card-label'}),metric,elt('p',caption)); host.append(el);
}
function chart(host,title){
  const w=Math.max(host.clientWidth,200),h=Math.max(host.clientHeight,120);
  host.replaceChildren();
  const root=svg(host,'svg',{viewBox:[0,0,w,h].join(' '),role:'img','aria-label':title});
  return {root,w,h,left:w<400?49:65,right:w-11};
}
function line(root,x1,y1,x2,y2,attrs={}){
  return svg(root,'line',{x1,y1,x2,y2,stroke:'#d2dfe5',...attrs});
}
function axes(c,min,max,top,bottom,peak=null, tickLabel=v=>Math.round(v).toLocaleString('zh-CN')){
  const scale=v=>bottom-(v-min)/(max-min)*(bottom-top);
  for(let i=0;i<=4;i++){
    const v=min+(max-min)*i/4,y=scale(v);
    line(c.root,c.left,y,c.right,y);
    svg(c.root,'text',{x:c.left-6,y:y+4,'text-anchor':'end'},tickLabel(v));
    if(peak>0)svg(c.root,'text',{class:'peak-axis-tick',x:c.right+6,y:y+4},Math.round(ratio(v,peak))+'%');
  }
  return scale;
}
function datesAxis(c,dates,x,y,compact=false){
  const width=c.right-c.left;
  const short=compact&&width<280;
  const slots=compact?(short?1:width<470?2:5):(c.w<440?2:5);
  for(let i=0;i<=slots;i++){
    const ix=Math.round(i*(dates.length-1)/slots);
    svg(c.root,'text',{x:x(ix),y,'text-anchor':i===0?'start':i===slots?'end':'middle'},short?dates[ix].slice(0,7):dates[ix]);
  }
}
function limits(values,includeZero=false){
  const finite=values.filter(Number.isFinite);
  if(includeZero) finite.push(0);
  if(!finite.length) return [0,1];
  const min=Math.min(...finite),max=Math.max(...finite),pad=(max-min)*.06||1;
  if(min===0&&max===0)return [-1,1];
  return [includeZero&&min===0?0:min-pad,includeZero&&max===0?0:max+pad];
}
function flowBars(c,values,top,bottom,x){
  const [min,max]=limits(values,true);
  const scale=axes(c,min,max,top,bottom);
  const width=Math.max(.7,Math.min(22,(c.right-c.left)/values.length*.72));
  line(c.root,c.left,scale(0),c.right,scale(0),{stroke:'#667b85'});
  values.forEach((v,i)=>{
    if(!Number.isFinite(v)||v===0)return;
    const y=scale(v), bar=svg(c.root,'rect',{x:x(i)-width/2,y:Math.min(y,scale(0)),width,height:Math.max(.8,Math.abs(y-scale(0))),fill:v>0?'#b84950':'#258566'});
    svg(bar,'title',{},fmt(v,true)+' 亿元');
  });
}
function track(c,slider,len,x,start,end,read){
  const guide=line(c.root,x(0),start,x(0),end,{stroke:'#536d79','stroke-dasharray':'4 3','pointer-events':'none'});
  slider.max=len-1;
  slider.value=len-1;
  function update(i){
    i=Math.max(0,Math.min(len-1,i));
    slider.value=i;guide.setAttribute('x1',x(i));guide.setAttribute('x2',x(i));
    slider.setAttribute('aria-valuetext',read(i));
  }
  slider.oninput=()=>update(Number(slider.value));
  function pointer(e){
    if(e.target.closest('.flow-profile'))return;
    const bounds=c.root.getBoundingClientRect();
    const local=(e.clientX-bounds.left)*c.w/bounds.width;
    update(Math.round((local-x(0))/(x(len-1)-x(0)||1)*(len-1)));
  }
  c.root.addEventListener('pointermove', e=>{if(e.pointerType==='mouse')pointer(e);});
  c.root.addEventListener('pointerdown',pointer);
  update(len-1);
}
async function get(path){
  const r=await fetch(new URL(path,import.meta.url),{cache:'no-cache'});
  if(!r.ok) throw Error('HTTP '+r.status);
  return r.json();
}
$('refresh').addEventListener('click',()=>location.reload());
const broad=new URLSearchParams(location.search).get('basket')==='broad';
const prefix=broad?'index-broad-':'';
$('basket').value=broad?'broad':'core';
$('basket').onchange=()=>location.assign($('basket').value==='broad'?'?basket=broad':'./');
$('tags').hidden=broad;
if(broad) $('source').href+='broad.html';
function setup(market){
  if(market.schema!==2||!market.groups||!market.matrixOrder)throw Error('data schema mismatch');
  const s=snapshot(market);
  $('stamp').textContent='数据日 '+market.asOf+' · '+market.funds.length+' 只 ETF · 全市场净申赎 · 快照源更新时间 '+market.sourceUpdatedAt+'（北京时间）';
  $('coverage').textContent=s.holdDates[0]+' 至 '+market.asOf+' · 最长 '+s.holdDates.length+' 个交易日 · 亿元';
  const cards=$('cards');
  card(cards,'最新交易日 · 净申赎',fmt(market.flow.at(-1),true),market.asOf,tone(market.flow.at(-1)),false,'亿元');
  card(cards,'近一周净申赎',fmt(s.week,true),'最近 5 个交易日 · 亿元',tone(s.week));
  card(cards,'近一月净申赎',fmt(s.month,true),'最近 21 个交易日 · 亿元',tone(s.month));
  for(const [name,v] of [['近半年 · 120 日',rolling(market.flow,120)],['近一年 · 242 日',rolling(market.flow,242)],['今年以来',rolling(market.flow,market.dates.filter(d=>d.slice(0,4)===market.asOf.slice(0,4)).length)]]){
    card(cards,name,fmt(v,true),'净申赎 · 亿元',tone(v));
  }
  const positions=$('position-cards');
  card(positions,'持仓水位 · 当前 / 历史峰值',pct(s.level),fmt(s.current)+' / '+fmt(s.peak)+' 亿元', '',true);
  card(positions,'近一周加仓力度 · 5 个交易日',pct(s.weekStrength,true),fmt(s.week,true)+' 亿元净申赎 / 峰值',tone(s.week),true);
  card(positions,'近一月加仓力度 · 21 个交易日',pct(s.monthStrength,true),fmt(s.month,true)+' 亿元净申赎 / 峰值',tone(s.month),true);
  row($('ratios'),['历史峰值'+(s.peakDate?' · '+s.peakDate:''),fmt(s.peak),pct(s.level)]);
  function drawHold(){
    const c=chart($('hold-chart'),'累计持仓金额，左轴亿元，右轴为历史峰值比例');
    const peak=s.peak>0?s.peak:null,top=28;
    if(peak!==null)c.right=c.w-45;
    svg(c.root,'text',{x:c.left-6,y:12,'text-anchor':'end'},'亿元');
    if(peak!==null)svg(c.root,'text',{x:c.w-2,y:12,'text-anchor':'end'},'峰值比例');
    const count=Number($('hold-range').value)||s.holdDates.length;
    const start=Math.max(0,s.holdDates.length-count),dates=s.holdDates.slice(start),end=c.h-26;
    const x=i=>c.left+i*(c.right-c.left)/Math.max(1,dates.length-1);
    const [min,max]=peak===null?limits(market.holdings.slice(start)):[0,peak];
    const y=axes(c,min,max,top,end,peak);
    datesAxis(c,dates,x,c.h-6);
    let d='',seen=false;
    market.holdings.slice(start).forEach((v,i)=>{
      if(!Number.isFinite(v)){seen=false;return;}
      d+=(seen?'L':'M')+x(i).toFixed(1)+','+y(v).toFixed(1);seen=true;
    });
    svg(c.root,'path',{d,fill:'none',stroke:'#225cb0','stroke-width':2.15});
    track(c,$('hold-day'),dates.length,x,top,end,i=>{
      const value=market.holdings[start+i],level=ratio(value,peak);
      const str=dates[i]+' · 持仓金额 '+fmt(value)+(Number.isFinite(value)?' 亿元':'')+(level===null?'':'（'+pct(level)+'）');
      $('hold-read').textContent=str;return str;
    });
  }
  function drawDaily(){
    const c=chart($('daily-chart'),'近 21 个交易日净申购与净赎回');
    const dates=market.dates.slice(-21),flow=market.flow.slice(-21);
    const x=i=>c.left+(i+.5)*(c.right-c.left)/dates.length;
    flowBars(c,flow,14,c.h-25,x);
    dates.forEach((date,i)=>{
      const g=svg(c.root,'g');
      svg(g,'title',{},date+' · '+fmt(flow[i],true)+' 亿元');
      svg(g,'rect',{x:x(i)-(c.right-c.left)/dates.length/2,y:10,width:(c.right-c.left)/dates.length,height:c.h-11,fill:'transparent'});
      svg(g,'text',{x:x(i),y:c.h-6,'text-anchor':'middle'},date.slice(5));
    });
  }
  const select=$('index-select');
  market.indices.forEach((name,i)=>select.append(elt('option',name,{value:i})));
  const last=market.dates.length-1, begin=$('index-start'), finish=$('index-end');
  const rangeButtons=[...document.querySelectorAll('[data-days]')], indexHost=$('index-chart');
  let lookback=120, lo=Math.max(0,last-119), hi=last, plot=null, drag=null, redrawFrame=0;
  let indexRows=null, request=0;
  begin.max=finish.max=last;
  function setWindow(first,end,preset=null){
    const len=Math.min(last+1,Math.max(Math.min(5,last+1),end-first+1));
    lo=Math.min(last+1-len,Math.max(0,Math.round(first)));
    hi=lo+len-1;
    lookback=preset;
    if(redrawFrame)cancelAnimationFrame(redrawFrame);
    redrawFrame=requestAnimationFrame(()=>{redrawFrame=0;drawIndex();});
  }
  rangeButtons.forEach(b=>b.addEventListener('click',()=>{
    const n=Number(b.dataset.days);setWindow(n?Math.max(0,last+1-n):0,last,n);
  }));
  begin.addEventListener('input',()=>setWindow(Math.min(+begin.value,hi-4),hi));
  finish.addEventListener('input',()=>setWindow(lo,Math.max(lo+4,+finish.value)));
  indexHost.addEventListener('wheel',e=>{
    if(!e.shiftKey||e.ctrlKey||e.metaKey||!plot||!e.deltaY||e.target.closest('.flow-profile'))return;
    e.preventDefault();
    const rect=indexHost.getBoundingClientRect();
    const rel=Math.max(0,Math.min(1,(e.clientX-rect.left-plot.left)/(plot.right-plot.left)));
    const len=hi-lo+1, size=Math.min(last+1,Math.max(5,e.deltaY>0?Math.ceil(len*1.22):Math.floor(len/1.22)));
    const start=lo+Math.round(rel*(len-size));
    setWindow(start,start+size-1);
  },{passive:false});
  indexHost.addEventListener('pointerdown',e=>{
    if(!plot||e.pointerType!=='mouse'||e.button!==0||e.target.closest('.flow-profile'))return;
    drag={x:e.clientX,lo,hi,id:e.pointerId,plotWidth:plot.right-plot.left};
    indexHost.setPointerCapture(e.pointerId);
  });
  indexHost.addEventListener('pointermove',e=>{
    if(!drag||drag.id!==e.pointerId)return;
    const delta=e.clientX-drag.x;
    if(Math.abs(delta)<4)return;
    const n=Math.round(delta*(drag.hi-drag.lo+1)/drag.plotWidth);
    setWindow(drag.lo-n,drag.hi-n);
  });
  ['pointerup','pointercancel','lostpointercapture'].forEach(type=>indexHost.addEventListener(type,()=>{drag=null;}));
  async function selectIndex(){
    const id=++request;
    indexRows=null;plot=null;indexHost.replaceChildren();$('index-day').disabled=true;
    $('profile-band').disabled=true;$('profile-read').textContent='';
    $('index-read').textContent='正在加载指数数据…';
    try {
      const name=Number(select.value);
      const rows=await get('./data/'+prefix+'index-'+name+'.json');
      if(id!==request)return;
      if(rows.length!==market.dates.length)throw Error('date mismatch');
      indexRows=rows;$('index-day').disabled=false;drawIndex();
    }catch(e){if(id===request)$('index-read').textContent='指数数据暂不可用；持仓与资金流仍可查看。';}
  }
  function drawIndex(){
    if(!indexRows)return;
    const name=market.indices[Number(select.value)];
    const rows=indexRows.slice(lo,hi+1),dates=market.dates.slice(lo,hi+1);
    const {min,max,proxy}=candleScale(rows,name);
    const price=proxy?v=>Number.isFinite(v)?stockPrice.format(v):'—':fmt;
    const unit=proxy?'元':'点';
    $('proxy-note').hidden=!proxy;
    const c=chart($('index-chart'),name+(proxy?'（560050 ETF 价格代理，元）':'')+' 的日 K 线、净申赎和收盘价位分布');
    const profileWidth=Math.round(Math.min(208,Math.max(69,c.w*.21)));
    c.right=c.w-profileWidth-14;
    plot=c;
    begin.value=lo;finish.value=hi;
    begin.setAttribute('aria-valuetext',market.dates[lo]);finish.setAttribute('aria-valuetext',market.dates[hi]);
    $('index-window').textContent=market.dates[lo]+' 至 '+market.dates[hi];
    rangeButtons.forEach(b=>b.setAttribute('aria-pressed',String(lookback!==null&&Number(b.dataset.days)===lookback)));
    const split=c.h*.64,end=c.h-25;
    const x=i=>c.left+(i+.5)*(c.right-c.left)/rows.length;
    const top=25;
    const y=axes(c,min,max,top,split-14,null,proxy?price:undefined);
    const width=Math.max(.6,Math.min(9,(c.right-c.left)/rows.length*.72));
    rows.forEach((r,i)=>{
      if(r.length!==5)return;
      const [f,o,h,l,close]=r;const fill=close>=o?'#b84950':'#258566';
      line(c.root,x(i),y(h),x(i),y(l),{stroke:fill});
      svg(c.root,'rect',{x:x(i)-width/2,y:y(Math.max(o,close)),width,height:Math.max(.8,Math.abs(y(o)-y(close))),fill});
    });
    flowBars(c,rows.map(r=>r[0]),split,end,x);
    datesAxis(c,dates,x,c.h-6,true);
    track(c,$('index-day'),dates.length,x,top,end,i=>{
      const [f,o,h,l,cl]=rows[i];
      const str=dates[i]+' · '+(cl===undefined?'K线缺值':'开 '+price(o)+'　高 '+price(h)+'　低 '+price(l)+'　收 '+price(cl)+' '+unit)+'　净申赎 '+fmt(f,true)+' 亿';
      $('index-read').textContent=str;return str;
    });
    drawProfile(c,rows,min,max,y,top,split-14,price,unit);
  }
  function drawProfile(c,rows,min,max,y,top,bottom,price,unit){
    const {bins,observed,maxAmount}=flowProfile(rows,min,max);
    const group=svg(c.root,'g',{class:'flow-profile'});
    const start=c.right+12, end=c.w-4, lane=end-start;
    const slider=$('profile-band'), read=$('profile-read');
    svg(group,'rect',{class:'profile-backdrop',x:start,y:top,width:lane,height:bottom-top});
    svg(group,'text',{x:start,y:13,class:'profile-heading'},lane<76?'申赎额':'申赎额（亿）');
    line(group,start,top,start,bottom,{stroke:'#91a7ae'});
    if(!observed||!maxAmount){
      svg(group,'text',{x:start+4,y:(top+bottom)/2},observed?'无净申赎':'无数据');
      slider.disabled=true;
      read.textContent=observed?'所选区间无非零净申赎。':'所选区间无同日收盘价位与净申赎数据。';
      return;
    }
    const bars=bins.map((bin,i)=>{
      const band=svg(group,'g',{'data-band':i});
      const upper=y(bin.high),lower=y(bin.low),height=lower-upper;
      const buy=lane*(bin.buy/maxAmount),sell=lane*(bin.sell/maxAmount);
      const label=price(bin.low)+'–'+price(bin.high)+' '+unit+' · 净买入 '+fmt(bin.buy)+' 亿 · 净卖出 '+fmt(bin.sell)+' 亿';
      svg(band,'title',{},label);
      svg(band,'rect',{class:'profile-hit',x:start,y:upper,width:lane,height});
      if(buy>0)svg(band,'rect',{class:'profile-buy',x:start,y:upper+1,width:buy,height:height-2});
      if(sell>0)svg(band,'rect',{class:'profile-sell',x:start+buy,y:upper+1,width:sell,height:height-2});
      const activate=()=>{
        group.querySelector('.profile-selected')?.classList.remove('profile-selected');
        band.classList.add('profile-selected');
        slider.value=i;slider.setAttribute('aria-valuetext',label);read.textContent=label;
      };
      band.addEventListener('pointerenter',activate);
      band.addEventListener('pointerdown',activate);
      return activate;
    });
    svg(group,'text',{x:start,y:bottom+14},'0');
    svg(group,'text',{x:end,y:bottom+14,'text-anchor':'end'},maxAmount.toLocaleString('zh-CN',{maximumFractionDigits:maxAmount<10?2:0}));
    slider.disabled=false;slider.max=bins.length-1;
    slider.oninput=()=>bars[Number(slider.value)]();
    const lastClose=rows.findLast(r=>Number.isFinite(r[4]))?.[4];
    bars[Math.max(0,bins.findIndex((b,i)=>lastClose>=b.low&&(lastClose<b.high||i===bins.length-1)))]();
  }
  const signedCell=v=>[fmt(v,true),tone(v)];
  const groupLabel=(name,n)=>name==='全部'?'全部（'+(market.groups.length-1)+' 类 '+n+' 只）':name+' · '+n+' 只';
  const strength=(v,max)=>{
    const td=elt('td',null);
    if(!Number.isFinite(v)){td.textContent='—';return td;}
    const meter=elt('meter',null,{min:0,max,value:Math.min(Math.abs(v),max),class:tone(v),
      'aria-label':'近一月净申赎 '+fmt(v,true)+' 亿元，满格 '+max+' 亿元',title:fmt(v,true)+' 亿元'});
    td.append(meter);return td;
  };
  const fundLabel=([code,name,,,,,,,exchange,tag])=>{
    const th=elt('th',null,{scope:'row',class:'fund-label'});
    th.append(elt('span',exchange,{class:'exchange'}),' '+name+' ',elt('span',code,{class:'fund-code'}));
    if(tag)th.append(' ',elt('span',tag,{class:'tag'}));
    return th;
  };
  const sectionRow=(body,label,colspan)=>{
    const tr=elt('tr',null,{class:'group-row'});
    tr.append(elt('th',label,{colspan,scope:'colgroup'}));body.append(tr);
  };
  const matrixHead=id=>{
    const head=elt('tr',null);
    ['品种',...market.dates.slice(-10).map(d=>d.slice(5))].forEach(v=>head.append(elt('th',v,{scope:'col'})));
    $(id).append(head);
  };
  const matrixCell=([amount,multiple])=>{
    const td=elt('td',null);
    td.append(elt('span',Number.isFinite(amount)?fmt(amount,true)+' 亿':'—',{class:tone(amount)}));
    if(Number.isFinite(multiple))td.append(elt('small',fmt(multiple,true)+' 倍',{class:tone(multiple)}));
    return td;
  };
  const groupsByName=new Map(market.groups.map(([name,n])=>[name,n]));
  let previous=null;
  for(const f of market.funds){
    const [,,shares,day,week,month,,category]=f;
    if(category!==previous)sectionRow($('funds'),groupLabel(category,groupsByName.get(category)),6);
    previous=category;
    row($('funds'),[fundLabel(f),fmt(shares),...([day,week,month].map(signedCell)),strength(month,50)]);
  }
  matrixHead('matrix-head');
  matrixHead('group-matrix-head');
  const byCode=new Map(market.funds.map(f=>[f[0],f]));
  previous=null;
  for(const code of market.matrixOrder){
    const f=byCode.get(code),category=f[7];
    if(category!==previous)sectionRow($('matrix'),groupLabel(category,groupsByName.get(category)),11);
    previous=category;
    row($('matrix'),[fundLabel(f),...f[6].map(matrixCell)]);
  }
  for(const [name,n,day,week,month,oldShares,oldValue,shares,value,detail] of market.groups){
    const label=groupLabel(name,n);
    row($('groups'),[label,...[day,week,month].map(signedCell),...([oldShares,oldValue,shares,value].map(v=>fmt(v))),name==='全部'?'—':strength(month,200)]);
    row($('group-matrix'),[label,...detail.map(matrixCell)]);
  }
  $('report').hidden=false;
  if(market.trend)setupTrend(market.trend);
  $('hold-range').addEventListener('change',drawHold);
  select.addEventListener('change',selectIndex);
  [[ $('hold-chart'),drawHold ],[ $('daily-chart'),drawDaily ],[ $('index-chart'),drawIndex ]].forEach(([host,draw])=>{
    let width=0,height=0;
    new ResizeObserver(([entry])=>{
      const {width:w,height:h}=entry.contentRect;
      if(w!==width||h!==height){width=w;height=h;draw();}
    }).observe(host);
  });
  drawHold();drawDaily();selectIndex();
}
get('./data/'+prefix+'market.json').then(setup).catch(e=>{
  console.error(e);
  $('stamp').textContent='数据暂不可用，未显示任何未经核验的数值。请稍后刷新。';
});

function setupTrend(data){
  const host=$('trend-chart'), start=$('trend-start'), end=$('trend-end');
  const n=data.d.length;
  let lo=n-250,hi=n-1,drag;
  $('trend').hidden=false;
  $('original-trend').href=$('source').href.replace(/broad\.html$/,'')+(broad?'etf-flow-broad.html':'etf-flow.html');
  $('trend-note').textContent='累计净申赎沿用上游自 '+data.d[0]+' 起的序列，缩放不重置。'+
    (broad?'走势含更早的历史，持仓水位仍按下方报表覆盖期计算。':'');
  start.max=end.max=n-1;
  function change(first,size){
    size=Math.min(n,Math.max(5,size));
    lo=Math.max(0,Math.min(n-size,Math.round(first)));
    hi=lo+size-1;
    draw();
  }
  function draw(){
    const c=chart(host,'持仓金额、累计净申赎、上证指数和每日净申赎');
    const dates=data.d.slice(lo,hi+1);
    const x=i=>c.left+(i+.5)*(c.right-c.left)/dates.length;
    start.value=lo;end.value=hi;
    start.setAttribute('aria-valuetext',dates[0]);end.setAttribute('aria-valuetext',dates.at(-1));
    const section=(c.h-30)/3;
    const label=(v,y,color)=>svg(c.root,'text',{x:c.left,y,style:'fill:'+color},v);
    const series=(key,y,color)=>{
      let path='',move=true;
      data[key].slice(lo,hi+1).forEach((v,i)=>{
        if(!Number.isFinite(v)){move=true;return;}
        path+=(move?'M':'L')+x(i)+','+y(v);
        move=false;
      });
      svg(c.root,'path',{d:path,stroke:color,fill:'none','stroke-width':1.6});
    };
    const blue='#225da5',gold='#a3580b';
    label('持仓金额',14,blue);
    svg(c.root,'text',{x:c.right,y:14,'text-anchor':'end',style:'fill:'+gold},'累计净申赎');
    const y=axes(c,...limits([...data.h.slice(lo,hi+1),...data.c.slice(lo,hi+1)]),28,section-6);
    series('h',y,blue);series('c',y,gold);
    label('上证指数',section+14,'#675294');
    series('i',axes(c,...limits(data.i.slice(lo,hi+1)),section+28,2*section-6),'#675294');
    label('每日净申赎',2*section+14,'#324857');
    flowBars(c,data.f.slice(lo,hi+1),section*2+28,section*3,x);
    datesAxis(c,dates,x,c.h-7,true);
    track(c,$('trend-day'),dates.length,x,24,section*3,i=>{
      const j=lo+i;
      return $('trend-read').textContent=dates[i]+' · 持仓 '+fmt(data.h[j])+' · 累计 '+fmt(data.c[j],true)+
        ' · 上证 '+fmt(data.i[j])+' · 当日 '+fmt(data.f[j],true);
    });
  }
  $('recent').onclick=()=>change(n-250,250);
  $('full').onclick=()=>change(0,n);
  start.oninput=()=>{const a=Math.min(+start.value,hi-4);change(a,hi-a+1);};
  end.oninput=()=>change(lo,+end.value-lo+1);
  host.onwheel=e=>{
    if(!e.shiftKey||e.ctrlKey||e.metaKey)return;
    e.preventDefault();
    const size=hi-lo+1,next=Math.min(n,Math.max(5,Math.round(size*(e.deltaY>0?1.25:.8))));
    change(lo+(size-next)*(e.clientX-host.getBoundingClientRect().left)/host.clientWidth,next);
  };
  host.onpointerdown=e=>{
    if(e.pointerType!=='mouse'||e.button!==0)return;
    drag={x:e.clientX,lo,size:hi-lo+1};
    host.setPointerCapture(e.pointerId);
  };
  host.onpointermove=e=>{if(drag)change(drag.lo+(drag.x-e.clientX)*drag.size/host.clientWidth,drag.size);};
  host.onlostpointercapture=()=>{drag=null;};
  $('save-trend').onclick=async()=>{
    const copy=host.firstChild.cloneNode(true);
    const {clientWidth:w,clientHeight:h}=host;
    copy.setAttribute('width',w*3);copy.setAttribute('height',h*3);
    copy.setAttribute('font-size',11);
    const img=new Image();
    img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(new XMLSerializer().serializeToString(copy));
    await img.decode();
    const canvas=document.createElement('canvas');
    canvas.width=w*3;canvas.height=h*3+84;
    const ctx=canvas.getContext('2d');
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle='#234';ctx.font='bold 32px sans-serif';
    ctx.fillText((broad?'全市场宽基':'国家队观察样本')+' · '+data.d[lo]+' — '+data.d[hi]+'（亿元 / 点）',12,54,w*3-24);
    ctx.drawImage(img,0,84);
    const a=document.createElement('a');
    a.download=(broad?'broad':'core')+'-'+data.d[hi]+'.png';
    a.href=canvas.toDataURL();a.click();
  };
  new ResizeObserver(draw).observe(host);
  draw();
}
