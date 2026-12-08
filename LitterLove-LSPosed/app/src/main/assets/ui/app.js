'use strict';
(() => {
 const $=id=>document.getElementById(id), pages=['home','trends','records','settings','server'];
 const state={page:'home',hours:24,metric:'bpm',data:null,keyVisible:false};
 const titles={bpm:'心率',steps:'累计步数',battery:'手环电量',charging:'充电状态',sleeping:'设备睡眠状态'};
 const units={bpm:'BPM',steps:'步',battery:'%',charging:'',sleeping:''};
 const valid=v=>v!==null&&v!==undefined&&Number.isFinite(Number(v));
 const num=(v,digits=0)=>valid(v)?Number(v).toLocaleString('zh-CN',{maximumFractionDigits:digits}):'—';
 const time=t=>t?new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false}):'—';
 const date=t=>t?new Date(t).toLocaleDateString('zh-CN',{month:'2-digit',day:'2-digit'}):'—';
 const text=(id,value)=>{$(id).textContent=String(value);};
 const age=(at,now=Date.now())=>!at?'未收到':now-at<60000?'刚刚':now-at<3600000?`${Math.floor((now-at)/60000)} 分钟前`:`${Math.floor((now-at)/3600000)} 小时前`;
 const statusNames={ok:'已采集',partial:'部分缺失',hook_unavailable:'模块未响应',disconnected:'未连接',delayed:'延迟落库'};
 const locationStatus={permission_required:'定位未授权',background_required:'需要始终允许定位',disabled:'手机定位已关闭',timeout:'本分钟未取得有效定位',error:'定位暂时不可用'};
 const appStatus={permission_required:'需要使用情况访问权限',screen_off:'屏幕已关闭',locked:'手机已锁屏',unknown:'暂无前台活动',unavailable:'使用情况暂不可用',error:'前台应用暂不可用'};
 const coordinates=r=>valid(r.phone_latitude)&&valid(r.phone_longitude)?`${Number(r.phone_latitude).toFixed(5)}, ${Number(r.phone_longitude).toFixed(5)}`:null;
 function blank(){return {enabled:false,now:Date.now(),version:'1.0.0',meta:{},latest:null,sleepReport:null,history:[],records:[],today:{records:0},storage:{count:0},databaseBytes:0,binMs:60000,rangeHours:state.hours};}
 function toast(s){text('toast',s);$('toast').classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>$('toast').classList.remove('show'),2400);}
 function nativeAction(action){if(window.LitterLoveNative)window.LitterLoveNative.action(action);else toast('此操作需要在手机中的 LitterLove 应用内完成');}
 window.refreshData=()=>{
  try{
   const range=state.page==='trends'?state.hours:24;
   const data=window.LitterLoveNative?JSON.parse(window.LitterLoveNative.snapshot(range)):blank();
   if(data.error){toast('读取数据失败，请稍后重试');return;}
   state.data=data;render();
  }catch(e){console.error('LitterLove render failed',e);toast('数据暂时不可用，请稍后重试');}
 };
 function navigate(page){
  if(!pages.includes(page))return;
  if(page!=='server')state.keyVisible=false;
  state.page=page;
  for(const p of pages){const el=$(`page-${p}`);el.hidden=p!==page;el.classList.toggle('active',p===page);}
  const navPage=page==='server'?'settings':page;
  document.querySelectorAll('.floating-nav button').forEach(b=>{const selected=b.dataset.nav===navPage;b.classList.toggle('selected',selected);if(selected)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  document.querySelector('.nav-indicator').style.transform=`translateX(${pages.indexOf(navPage)*100}%)`;
  window.scrollTo({top:0,behavior:'instant'});window.refreshData();
 }
 window.goHome=()=>{if(state.page==='home')return false;navigate(state.page==='server'?'settings':'home');return true;};
 document.addEventListener('click',e=>{
  const credential=e.target.closest('[data-credential]');if(credential){
   if(credential.dataset.credential==='toggle-key'){state.keyVisible=!state.keyVisible;renderReportCredentials();}
   else if(window.LitterLoveNative)window.LitterLoveNative.copyReportValue(credential.dataset.credential==='copy-id'?'collector_id':'api_key');
   else toast('此操作需要在手机中的 LitterLove 应用内完成');
   return;
  }
  const nav=e.target.closest('[data-nav]');if(nav){navigate(nav.dataset.nav);return;}
  const range=e.target.closest('[data-hours]');if(range){state.hours=Number(range.dataset.hours);document.querySelectorAll('[data-hours]').forEach(b=>b.classList.toggle('selected',b===range));window.refreshData();return;}
  const metric=e.target.closest('[data-metric]');if(metric){state.metric=metric.dataset.metric;document.querySelectorAll('[data-metric]').forEach(b=>b.classList.toggle('selected',b===metric));renderTrend();return;}
  const button=e.target.closest('[data-action]');if(!button)return;
  const action=button.dataset.action;
  if(action==='refresh'){window.refreshData();toast('已刷新本机数据');}
  else if(action==='toggle')nativeAction(state.data?.enabled?'stop':'start');
  else nativeAction(action);
 });
 function render(){
  const d=state.data,m=d.meta||{},r=d.latest||{},now=d.now||Date.now(),report=d.sleepReport;
  document.documentElement.dataset.theme=(typeof d.dark==='boolean'?d.dark:window.matchMedia('(prefers-color-scheme: dark)').matches)?'dark':'light';
  const hooked=Number(m.hook_seen)>now-150000, connected=hooked&&m.connected==='1';
  $('activation-notice').hidden=hooked;
  const status=d.enabled?(hooked?(connected?'手环已连接':'等待手环'):'等待模块'):'采集已暂停';
  $('status-pill').classList.toggle('connected',connected&&d.enabled);$('status-pill').querySelector('span').textContent=status;
  text('today-date',new Date(now).toLocaleDateString('zh-CN',{month:'long',day:'numeric',weekday:'long'}));
  text('heart-value',num(r.bpm));text('steps-value',num(r.steps));text('battery-value',num(r.battery));
  for(const [id,metric] of [['heart-value','bpm'],['steps-value','steps'],['battery-value','battery']])$(id).classList.toggle('stale-value',valid(r[metric])&&now-r[metric+'_at']>120000);
  text('heart-freshness',valid(r.bpm)?(now-r.bpm_at>120000?'旧读数':age(r.bpm_at,now)):'等待新读数');
  text('heart-caption',Number(m.collecting_until)>now?'正在获取本分钟读数…':r.captured_at?`${time(r.captured_at)} 采样 · 每分钟记录`:'开始后约 20 秒生成首条记录');
  $('collection-button').classList.toggle('paused',!!d.enabled);$('collection-button').querySelector('span').textContent=d.enabled?'暂停采集':'开始采集';$('collection-button').querySelector('use').setAttribute('href',d.enabled?'#i-pause':'#i-play');
  text('steps-note',valid(r.steps)?`${time(r.steps_at)} 更新`:'本分钟未收到新步数');
  $('battery-fill').style.width=valid(r.battery)?`${Math.max(0,Math.min(100,r.battery))}%`:'0';
  text('charging-value',valid(r.charging)?(Number(r.charging)===1?'正在充电':'未在充电'):'状态未知');
  text('charging-note',valid(r.charging)?`${time(r.charging_at)} 更新`:'本分钟未收到充电状态');
  text('sleep-value',valid(r.sleeping)?(Number(r.sleeping)===1?'设备报告睡眠':'设备报告清醒'):'状态未知');
  text('sleep-note',report?`${report.finished?'完整':'未完成'}片段 · 截至 ${time(report.end*1000)}`:'尚未收到睡眠片段');
  renderPhone(d,r,now);
  text('device-label',m.model?`${m.model.includes('n67')?'小米手环 9 Pro':m.model}${m.firmware?' · '+m.firmware:''}`:'等待小米运动健康连接');
  const sw=$('enabled-switch');sw.classList.toggle('on',!!d.enabled);sw.setAttribute('aria-checked',String(!!d.enabled));
  text('host-status',m.hostVersion?`运动健康 ${m.hostVersion} · ${connected?'手环已连接':'等待手环连接'}`:'连接手环，并保持后台运行');
  text('battery-setting-note',d.batteryUnrestricted?'系统优化已豁免；仍需在应用详情允许后台活动':'解除系统优化，并允许应用完全后台运行');
  text('diag-hook',hooked?`已连接 · ${age(Number(m.hook_seen),now)}`:'未连接，请检查模块作用域');
  text('diag-firmware',m.firmware||'—');text('diag-host',m.hostVersion||'—');text('diag-sample',r.captured_at?`${date(r.captured_at)} ${time(r.captured_at)}`:'—');
  text('diag-error',m.service_error||m.error||'无');
  text('report-address',m.report_url||'点击配置 ws:// 或 wss:// 地址');
  renderReportCredentials();
  text('report-status',!d.enabled?'采集暂停 · 上报已停止':m.report_status||'等待连接');
  text('report-detail',m.report_error||(Number(m.report_last_success)?`上次成功 ${date(Number(m.report_last_success))} ${time(Number(m.report_last_success))}`:'采集期间自动上报，断线后补传'));
  text('record-count',num(d.storage?.count||0));const bytes=d.databaseBytes||0;text('database-size',bytes>1048576?`${(bytes/1048576).toFixed(1)} MB`:`${Math.max(0,Math.round(bytes/1024))} KB`);
  if(state.page==='home')chart('home-chart',d.history||[],'bpm',24,d.binMs||60000);
  if(state.page==='trends')renderTrend();
  if(state.page==='records')renderRecords();
 }
 function renderReportCredentials(){
  const m=state.data?.meta||{};
  text('report-collector-id',m.collector_id||'—');
  text('report-key',!m.report_key_configured?'未配置':state.keyVisible&&window.LitterLoveNative?window.LitterLoveNative.reportApiKey():'••••••••••••');
  text('report-key-toggle',state.keyVisible?'隐藏':'显示');
  $('report-key-toggle').setAttribute('aria-label',state.keyVisible?'隐藏 API Key':'显示 API Key');
 }
 function renderPhone(d,r,now){
  const p=d.phonePermissions||{},coord=coordinates(r),at=r.phone_foreground_at;
  text('phone-location-value',coord||locationStatus[r.phone_location_status]||'等待定位');
  text('phone-location-note',coord?`纬度, 经度 · ±${num(r.phone_location_accuracy)} 米 · ${age(r.phone_location_at,now)}${r.phone_location_status==='cached'?' · 近期缓存':''}${r.phone_location_mock?' · 模拟位置':''}`:'每分钟请求定位，过期坐标会留空');
  text('phone-app-value',r.phone_foreground_package?(r.phone_foreground_label||r.phone_foreground_package):appStatus[r.phone_foreground_status]||'等待前台应用');
  text('phone-app-note',r.phone_foreground_package?`${r.phone_foreground_package} · ${age(at,now)}`:at?`${time(at)} 观测 · 锁屏与息屏单独标记`:'授权后按分钟记录应用名称和包名');
  $('phone-location-value').classList.toggle('stale-value',!!coord&&now-r.captured_at>120000);
  $('phone-app-value').classList.toggle('stale-value',!!r.phone_foreground_package&&now-at>120000);
  text('location-permission-note',!p.location?'未授权 · 点击允许手机定位':!p.backgroundLocation?'已允许定位 · 还需设为始终允许':`${p.precise?'精确定位':'大致定位'} · 已始终允许`);
  text('location-switch-note',p.locationEnabled?'系统定位已开启':'系统定位已关闭 · 点击开启');
  text('usage-permission-note',p.usage?'已允许 · 每分钟记录前台应用':'未授权 · 点击允许使用情况访问');
 }
 function renderTrend(){
  const d=state.data;if(!d)return;
  const metric=state.metric,history=d.history||[],values=history.filter(r=>valid(r[metric])).map(r=>Number(r[metric]));
  const binary=metric==='charging'||metric==='sleeping';
  text('trend-name',titles[metric]);
  text('trend-average',binary?(values.length?`${Math.round(values.filter(v=>v===1).length/values.length*100)}%`:'—'):num(values.length?(metric==='steps'?Math.max(...values):values.reduce((a,b)=>a+b,0)/values.length):null));
  text('trend-unit',binary?(state.hours===168?(metric==='charging'?'含充电的有效区间':'含睡眠的有效区间'):(metric==='charging'?'有效读数中处于充电':'有效读数中设备报告睡眠')):`${units[metric]} · ${metric==='steps'?'范围最高累计':'范围均值'}`);
  text('trend-count',`${values.length} 个${state.hours===168?'聚合点':'读数'}`);text('stat-count-name',state.hours===168?'有效区间':'有效读数');text('stat-min-name',binary?(metric==='charging'?'未充电':'清醒'):'最低');text('stat-max-name',binary?(metric==='charging'?'充电中':'睡眠'):'最高');
  text('stat-min',binary?values.filter(v=>v===0).length:num(values.length?Math.min(...values):null));text('stat-max',binary?values.filter(v=>v===1).length:num(values.length?Math.max(...values):null));text('stat-count',values.length);
  text('trend-range-label',`最近 ${state.hours===168?'7 天':state.hours+' 小时'}`);text('trend-resolution',state.hours===168?'10 分钟聚合 · 按记录缩放':'每分钟采样 · 按记录缩放');
  chart('trend-chart',history,metric,state.hours,d.binMs||60000);
  const report=d.sleepReport;
  text('report-finished',report?(report.finished?'已完成':'未完成'):'暂无片段');
  text('report-start',report?time(report.bed*1000):'—');text('report-end',report?time(report.end*1000):'—');
  $('sleep-timeline').querySelector('i').style.width=report?'100%':'0';
  text('report-observed',report?`内容首次捕获 ${date(report.first_seen)} ${time(report.first_seen)} · ${age(report.first_seen,d.now)}；重复处理不刷新此时间。`:'收到片段后显示更新时间。');
 }
 function renderRecords(){
  const target=$('records-list'),rows=state.data.records||[];target.replaceChildren();
  if(!rows.length){target.innerHTML='<div class="empty-records"><svg><use href="#i-record"/></svg><strong>等待第一条记录</strong><p>开始采集后，每分钟的数据会自动保存在这里。未收到的读数会留空。</p><button class="text-button" data-nav="home">返回概览</button></div>';return;}
  for(const r of rows){
   const el=document.createElement('article');el.className='record-row';
   const clock=document.createElement('div');clock.className='record-time';clock.append(document.createTextNode(time(r.bucket)));const day=document.createElement('small');day.textContent=date(r.bucket);clock.append(day);
   const info=document.createElement('div');info.className='record-info';info.append(document.createTextNode(`${num(r.bpm)} BPM  ·  ${num(r.steps)} 步`));const sub=document.createElement('p');sub.textContent=`电量 ${num(r.battery)}% · ${valid(r.charging)?r.charging?'充电中':'未充电':'充电未知'} · ${valid(r.sleeping)?r.sleeping?'设备报告睡眠':'设备报告清醒':'睡眠未知'}`;info.append(sub);
   const phone=document.createElement('p');phone.className='record-phone';phone.textContent=`${r.phone_foreground_label||r.phone_foreground_package||appStatus[r.phone_foreground_status]||'未采集手机数据'} · ${coordinates(r)||locationStatus[r.phone_location_status]||'无坐标'}`;info.append(phone);
   const status=document.createElement('span');status.className=`record-status ${r.status==='ok'?'':'partial'}`;status.textContent=statusNames[r.status]||'未知';el.append(clock,info,status);target.append(el);
  }
 }
 function chart(id,rows,metric,hours,bin){
  const el=$(id),available=rows.filter(r=>valid(r[metric]));
  if(!available.length){el.innerHTML=`<div class="chart-empty"><svg><use href="#i-${metric==='bpm'?'heart':metric==='sleeping'?'moon':'chart'}"/></svg><strong>${metric==='sleeping'?'尚无设备睡眠状态读数':'还没有'+titles[metric]+'读数'}</strong><p>${metric==='sleeping'?'睡眠片段可在下方单独查看':'有效采样会显示在这里，缺失值不会补成零'}</p></div>`;return;}
  const W=Math.max(260,Math.round(el.clientWidth)),H=id==='home-chart'?180:230,L=40,R=10,T=18,B=33,pw=W-L-R,ph=H-T-B;
  const now=state.data.now||Date.now(),end=now;
  // Fit the actual recording period; never squeeze a few new samples against a 24-hour edge.
  const start=Math.max(now-hours*3600000,rows.length?rows[0].bucket-60000:now-hours*3600000);
  const vals=available.map(r=>Number(r[metric])),binary=metric==='charging'||metric==='sleeping';
  let lo=binary?0:metric==='battery'?0:metric==='steps'?0:Math.max(0,Math.floor((Math.min(...vals)-10)/10)*10);
  let hi=binary?1:metric==='battery'?100:metric==='steps'?Math.max(100,Math.ceil(Math.max(...vals)/100)*100):Math.ceil((Math.max(...vals)+10)/10)*10;
  if(hi===lo)hi=lo+1;
  const x=t=>L+(t-start)/(end-start)*pw,y=v=>T+(hi-v)/(hi-lo)*ph;
  const color=metric==='bpm'?'var(--heart)':metric==='sleeping'?'#8b83ad':'var(--primary)';
  let svg=`<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${titles[metric]}趋势，可点击读数查看时间和数值"><defs><linearGradient id="fill-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${color}" stop-opacity=".13"/><stop offset="1" stop-color="${color}" stop-opacity="0"/></linearGradient></defs>`;
  for(let i=0;i<=(binary?1:3);i++){const v=lo+(hi-lo)*i/(binary?1:3),py=y(v);let label=num(v);if(binary)label=i?(metric==='charging'?'充电':'睡眠'):(metric==='charging'?'未充':'清醒');svg+=`<line x1="${L}" x2="${W-R}" y1="${py}" y2="${py}" stroke="var(--outline)" stroke-width=".7" stroke-dasharray="3 5"/><text x="${L-8}" y="${py+4}" text-anchor="end" fill="var(--muted)" font-size="12">${label}</text>`;}
  for(let i=0;i<4;i++){const t=start+(end-start)*i/3;svg+=`<text x="${L+pw*i/3}" y="${H-12}" text-anchor="${i===0?'start':i===3?'end':'middle'}" fill="var(--muted)" font-size="12">${hours===168&&end-start>=48*3600000?date(t):time(t)}</text>`;}
  const groups=[];let group=[];
  for(const r of rows){if(!valid(r[metric])||r.bucket<start||r.bucket>end){if(group.length){groups.push(group);group=[];}continue;}if(group.length&&r.bucket-group[group.length-1].bucket>bin*1.8){groups.push(group);group=[];}group.push(r);}if(group.length)groups.push(group);
  for(const g of groups){
   let path=`M ${x(g[0].bucket)} ${y(g[0][metric])}`;
   for(let i=1;i<g.length;i++)path+=binary?` H ${x(g[i].bucket)} V ${y(g[i][metric])}`:` L ${x(g[i].bucket)} ${y(g[i][metric])}`;
   if(g.length>1&&!binary)svg+=`<path d="${path} L ${x(g[g.length-1].bucket)} ${T+ph} L ${x(g[0].bucket)} ${T+ph} Z" fill="url(#fill-${id})"/>`;
   svg+=`<path d="${path}" stroke="${color}" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
   const step=Math.max(1,Math.ceil(g.length/50));g.forEach((r,i)=>{if(g.length<4||i%step===0||i===g.length-1)svg+=`<circle cx="${x(r.bucket)}" cy="${y(r[metric])}" r="${g.length<4?3.2:1.7}" fill="${color}"/>`;});
  }
  svg+='</svg>';el.innerHTML=svg;const tip=document.createElement('div');tip.className='chart-tip';el.style.flexDirection='column';el.append(tip);
  el.querySelector('svg').addEventListener('click',e=>{const bounds=e.currentTarget.getBoundingClientRect(),px=(e.clientX-bounds.left)/bounds.width*W;const selected=available.reduce((best,r)=>Math.abs(x(r.bucket)-px)<Math.abs(x(best.bucket)-px)?r:best,available[0]);tip.textContent=`${date(selected.bucket)} ${time(selected.bucket)} · ${binary?(selected[metric]?'是':'否'):num(selected[metric])+' '+units[metric]}`;});
 }
 window.refreshData();setInterval(()=>{if(!document.hidden)window.refreshData();},5000);
})();
