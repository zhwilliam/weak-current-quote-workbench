const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const storageKey = 'weak-current-quote-workbench-v1';

const library = [
  {id:'cam-dome-4m',category:'视频监控',name:'400万半球监控摄像头',spec:'DS-2CD1345V2-LA 2.8mm',unit:'台',cost:220,price:270},
  {id:'cam-bullet-4m',category:'视频监控',name:'400万筒式监控摄像头',spec:'DS-2CD1245-LA 4mm',unit:'台',cost:220,price:270},
  {id:'nvr-8',category:'视频监控',name:'8路网络硬盘录像机',spec:'8路H.265网络录像机',unit:'台',cost:530,price:680},
  {id:'disk-4t',category:'视频监控',name:'监控专用硬盘',spec:'4TB 24×7监控级硬盘',unit:'块',cost:430,price:520},
  {id:'bracket',category:'视频监控',name:'监控支架',spec:'壁装监控支架',unit:'个',cost:16,price:25},
  {id:'pole-2m',category:'施工配套',name:'2米监控立杆',spec:'围墙2米单枪横臂立杆',unit:'根',cost:190,price:250},
  {id:'poe-split',category:'网络设备',name:'POE分线器',spec:'1分3 POE分线器',unit:'个',cost:68,price:90},
  {id:'poe-8',category:'网络设备',name:'8口POE交换机',spec:'千兆上联 / 8口POE供电',unit:'台',cost:420,price:550},
  {id:'cat6',category:'综合布线',name:'六类非屏蔽网线',spec:'国标六类无氧铜 305米/箱',unit:'箱',cost:620,price:760},
  {id:'pipe',category:'综合布线',name:'线材管材',spec:'配套线材、PVC管及辅材',unit:'批',cost:140,price:200},
  {id:'access',category:'门禁通道',name:'门禁一体机',spec:'刷卡/密码/指纹一体机',unit:'套',cost:520,price:680},
  {id:'lock',category:'门禁通道',name:'磁力锁及支架',spec:'280kg磁力锁配LZ支架',unit:'套',cost:210,price:280},
  {id:'labor',category:'施工服务',name:'安装布线及调试',spec:'设备安装、布线、系统调试',unit:'项',cost:780,price:1200},
  {id:'testing',category:'施工服务',name:'系统测试及交付',spec:'点位测试、资料整理、培训交付',unit:'项',cost:300,price:500}
];

const sampleProject = () => ({
  id:'sample-kindergarten', customerName:'凯旋幼儿园', projectName:'幼儿园监控增加项目',
  companyName:'珠海市思达讯科技有限公司', contact:'林炳伟 13612233996', quoteDate:'2026-10-28',
  validDays:30, taxMode:'inclusive', invoiceType:'增值税普通发票', taxRate:3, warranty:12,
  quoteTemplate:'standard',
  requirement:'幼儿园新增2个400万摄像头，安装1根立杆，含布线和施工调试。',
  quoteNotes:'1. 本报价含设备费、材料费及施工费；如现场条件变化导致工程量增加，双方另行协商。\n2. 报价有效期为30天；付款方式、工期及质保条款以双方最终确认合同为准。\n3. 本报价为含税价，含增值税普通发票。',
  items:[
    item('视频监控','400万半球监控摄像头','DS-2CD1345V2-LA 2.8mm','台',1,220,270),
    item('视频监控','400万筒式监控摄像头','DS-2CD1245-LA 4mm','台',1,220,270),
    item('视频监控','监控支架','壁装监控支架','个',2,16,25),
    item('施工配套','立杆','围墙2米单枪横臂立杆','根',1,190,250),
    item('网络设备','POE分线器','1分3 POE分线器','个',1,68,90),
    item('综合布线','线材管材','配套线材及管材','批',1,140,200),
    item('施工服务','施工费','设备安装、布线及调试','项',1,780,1200)
  ], updatedAt:Date.now()
});

function item(category,name,spec,unit,qty,cost,price,note=''){return {id:crypto.randomUUID(),category,name,spec,unit,qty,cost,price,note};}

/* ===== 每日空白报价单（1.0.25）=====
   规则：跨天打开时新建空白报价单，历史报价全部留在「项目归档」；
   当天内反复开关仍恢复正在编辑的项目，避免丢失未完成的工作。 */
const EMPTY_PROJECT_NAME = '新建弱电项目';
function localDayKey(ts){
  const d = ts ? new Date(ts) : new Date();
  return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
}
function isBlankProject(p){
  if(!p) return false;
  const named = String(p.projectName||'').trim();
  return !(p.items||[]).length
    && !String(p.customerName||'').trim()
    && !String(p.requirement||'').trim()
    && (named === '' || named === EMPTY_PROJECT_NAME || named === '未命名项目');
}
/* ===== 报价项目服务端持久化 =====
   安装版的页面地址是 http://127.0.0.1:随机端口，localStorage 按 origin 隔离，
   端口一变数据就成了另一份（实测 LevelDB 里已堆积 22 个端口的数据）。
   因此把项目列表存到服务端 projects.json，作为跨端口、跨重启的权威数据。 */
let serverSaveTimer = null;
function queueServerSave(){
  clearTimeout(serverSaveTimer);
  serverSaveTimer = setTimeout(()=>{ pushProjectsToServer().catch(()=>{}); }, 700);
}
async function pushProjectsToServer(){
  await fetch('/api/projects', {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ projects: store.projects, activeId: store.activeId })
  });
}
function projectSavePayload(){return {projects:store.projects,activeId:store.activeId}}
function flushProjectsBeforeClose(){
  clearTimeout(serverSaveTimer);
  // Electron 安装版通过同步 IPC 直接落盘，避免窗口关闭时网络请求来不及完成。
  if(window.desktopBridge?.saveProjectsSync){
    try{return window.desktopBridge.saveProjectsSync(projectSavePayload())?.ok===true}catch{}
  }
  // 浏览器开发版用 keepalive beacon 兜底；服务端 /api/projects 接受 JSON 请求体。
  try{
    const blob=new Blob([JSON.stringify(projectSavePayload())],{type:'application/json'});
    return navigator.sendBeacon('/api/projects',blob);
  }catch{return false}
}
window.addEventListener('pagehide',flushProjectsBeforeClose);
window.addEventListener('beforeunload',flushProjectsBeforeClose);
function mergeStores(local, remote){
  const map = new Map();
  for (const p of [...(remote?.projects || []), ...(local?.projects || [])]) {
    if (!p || !p.id) continue;
    const prev = map.get(p.id);
    if (!prev || (p.updatedAt || 0) > (prev.updatedAt || 0)) map.set(p.id, p);
  }
  let projects = [...map.values()].filter(p => p.id !== 'sample-kindergarten');
  const wanted = local?.activeId || remote?.activeId || '';
  // 只要存在真实项目，就不保留多余的空白录入单，避免空卡片挤占归档
  const realOnes = projects.filter(p => !isBlankProject(p));
  if (realOnes.length) {
    const activeBlank = projects.find(p => isBlankProject(p) && p.id === wanted);
    projects = activeBlank ? [...realOnes, activeBlank] : realOnes;
  }
  const activeId = projects.some(p => p.id === wanted) ? wanted : (projects[0]?.id || '');
  return { projects, activeId };
}
async function hydrateFromServer(){
  let remote = null;
  try { remote = await apiFetch('/api/projects'); } catch { return; }
  const hasRemote = !!(remote && Array.isArray(remote.projects) && remote.projects.length);
  const hasLocal = !!(store.projects && store.projects.length);
  if (!hasRemote && !hasLocal) return;
  // 两边都取，按项目 id 保留 updatedAt 较新的一份：既不会丢本地刚编辑的内容，
  // 也不会因为换了端口/清空缓存就看不到服务端的历史。
  const merged = mergeStores(store, remote || {});
  if (!merged.projects.length) return;
  store = merged;
  store.projects.forEach(p => { if (!p.quoteTemplate) p.quoteTemplate = 'standard'; });
  try { localStorage.setItem(storageKey, JSON.stringify(store)); } catch {}
  if (!hasRemote) { try { await pushProjectsToServer(); } catch {} }
}
let dailyResetInfo = null;
function bootstrapActiveProject(){
  const today = localDayKey();
  // ① 今天已经动过的项目 → 继续用它（当天内反复开关不丢数据）
  const todays = store.projects.filter(p => p.dayKey === today);
  if(todays.length){
    // 真实项目优先于空白录入单，其次才比更新时间
    todays.sort((a,b)=>{
      const ab = isBlankProject(a) ? 1 : 0, bb = isBlankProject(b) ? 1 : 0;
      if(ab !== bb) return ab - bb;
      return b.updatedAt - a.updatedAt;
    });
    return todays[0];
  }
  // ② 跨天：复用一条已有的纯空白录入单，避免归档堆满空卡片
  const archivedCount = store.projects.filter(p=>!isBlankProject(p)).length;
  let picked = store.projects.slice().sort((a,b)=>b.updatedAt-a.updatedAt).find(isBlankProject);
  if(!picked){ picked = createEmptyProject(); store.projects.push(picked); }
  picked.dayKey = today;
  picked.updatedAt = Date.now();
  if(archivedCount) dailyResetInfo = { archived: archivedCount, date: today };
  return picked;
}

let store = loadStore();
let project = null;   // 等 hydrateFromServer() 拿到权威数据后再绑定
let activeCategory = '全部';
let serviceState = { local:false, keyConfigured:false, model:'deepseek-flash' };
let knowledgeState = { documents:[], formatProfile:'' };
let aiSuggestion = null;
let importedProducts = [];
let catalogMeta = { count:0, sources:[], duplicateCount:0 };
const allProducts = () => [...library, ...importedProducts];

async function apiFetch(url, options={}){
  const response=await fetch(url,{headers:{'Content-Type':'application/json',...(options.headers||{})},...options});
  const data=await response.json().catch(()=>({error:'本地服务返回内容无法解析'}));
  if(!response.ok)throw new Error(data.error||`请求失败（${response.status}）`);
  return data;
}

function loadStore(){
  try { const value=JSON.parse(localStorage.getItem(storageKey)); if(value?.projects?.length){value.projects.forEach(p=>{if(!p.quoteTemplate)p.quoteTemplate='standard'});return value;} } catch(e){}
  const first=createEmptyProject(); return {projects:[first],activeId:first.id};
}
function persist(message='已自动保存', touchDay=true){
  project.updatedAt=Date.now();
  if(touchDay) project.dayKey=localDayKey();
  store.activeId=project.id;
  localStorage.setItem(storageKey,JSON.stringify(store));
  // 安装版每次修改都同步写入磁盘，确保输入后立即关闭程序也不会丢最后一次修改。
  // 浏览器开发版没有 Electron bridge，仍使用服务端防抖保存。
  if(window.desktopBridge?.saveProjectsSync){
    try{window.desktopBridge.saveProjectsSync(projectSavePayload())}catch{queueServerSave()}
  }else queueServerSave();
  $('#saveState').textContent='● '+message;
  $('#savedTime').textContent='刚刚';
  renderRecent(); renderArchive();
}
function money(n){return new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY',minimumFractionDigits:2}).format(Number(n)||0);}
function escapeXml(s=''){return String(s).replace(/[<>&'\"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));}
function escapeHtml(s=''){const d=document.createElement('div');d.textContent=String(s);return d.innerHTML;}

function cnUpperMoney(value){
  // 中文大写金额（按分四舍五入）。规则要点：角位为 0、分位非 0 时，元后必须补“零”，如 壹佰元零伍分。
  let n=Math.round((Number(value)||0)*100); if(n===0)return '零元整';
  const nums='零壹贰叁肆伍陆柒捌玖', units=['分','角','元','拾','佰','仟','万','拾','佰','仟','亿','拾','佰','仟'];
  let str='', zero=false;
  for(let i=0;n>0;i++){const d=n%10;if(d===0){if(i===2||i===6||i===10){str=units[i]+str;zero=false}else if(!zero&&str){str='零'+str;zero=true}}else{str=nums[d]+units[i]+str;zero=false}n=Math.floor(n/10)}
  return str.replace(/零+/g,'零')
    .replace(/零(万|亿)/g,'$1')
    .replace(/亿万/g,'亿')
    .replace(/零元/,'元')
    .replace(/零分$/,'')   // 无分位不显示“零分”
    .replace(/零角/,'零')   // 无角位补“零”，得到“元零X分”
    .replace(/元$/,'元整');
}

function compute(){
  const base=project.items.reduce((s,x)=>s+(+x.qty||0)*(+x.price||0),0);
  const cost=project.items.reduce((s,x)=>s+(+x.qty||0)*(+x.cost||0),0);
  const tax=project.taxMode==='exclusive'?base*(+project.taxRate||0)/100:base*(+project.taxRate||0)/(100+(+project.taxRate||0));
  const total=project.taxMode==='exclusive'?base+tax:base;
  // 按 feeGroup 的 6 个费用类型归入设备/材料/人工三大类，保证三项之和恒等于合计（不因分类名不同而漏计）
  const byFee=(groups)=>project.items.filter(x=>groups.includes(feeGroup(x))).reduce((s,x)=>s+(+x.qty||0)*(+x.price||0),0);
  return {base,cost,tax,total,profit:total-cost,equipment:byFee(['设备','平台软件']),material:byFee(['线材','辅材']),labor:byFee(['线路敷设','设备安装调试'])};
}

function bindProject(){
  const ids=['customerName','projectName','companyName','contact','quoteDate','validDays','taxMode','invoiceType','taxRate','warranty','quoteNotes','requirementInput','quoteTemplate'];
  ids.forEach(id=>{const el=$('#'+id);const key=id==='requirementInput'?'requirement':id;el.value=project[key]??'';el.oninput=()=>{project[key]=el.type==='number'?+el.value:el.value;if(id==='projectName'){$('#breadcrumbName').textContent=el.value||'未命名项目'}if(id==='requirementInput')countRequirement();if(id==='quoteTemplate'){updateTemplateHint();toast(project.quoteTemplate==='split'?'已切换分项模板：报价单将按设备/线材/辅材/线路敷设/安装调试分项汇总':'已切换标准模板：明细连续排列、不分项小计，适合小项目')}renderSummary();persist();};});
  $('#breadcrumbName').textContent=project.projectName||'未命名项目'; countRequirement(); renderRows(); renderSummary(); renderPrint();
}
function countRequirement(){const len=($('#requirementInput').value||'').length;$('#requirementCount').textContent=`${len} / 500`;}

function renderRows(){
  const body=$('#quoteRows'); body.innerHTML='';
  if(!project.items.length){body.innerHTML='<tr><td colspan="9"><div style="padding:32px;text-align:center;color:#8c97a6">暂无报价明细，可添加空白行或从资料库选择。</div></td></tr>';return;}
  project.items.forEach((x,i)=>{
    const tr=document.createElement('tr');
    tr.innerHTML=`<td>${i+1}</td><td><input class="name-input" data-k="name" value="${escapeHtml(x.name)}"><span class="category-mini">${escapeHtml(x.category)}</span></td><td><input data-k="spec" value="${escapeHtml(x.spec)}"></td><td><input data-k="unit" value="${escapeHtml(x.unit)}"></td><td><input data-k="qty" type="number" min="0" step="0.01" value="${x.qty}"></td><td><input data-k="cost" type="number" min="0" step="0.01" value="${x.cost}"></td><td><input data-k="price" type="number" min="0" step="0.01" value="${x.price}"></td><td class="money-cell">${money(x.qty*x.price)}</td><td><button class="icon-btn" title="删除">×</button></td>`;
    $$('input',tr).forEach(inp=>inp.addEventListener('input',()=>{const k=inp.dataset.k;x[k]=inp.type==='number'?+inp.value:inp.value;renderSummary();tr.querySelector('.money-cell').textContent=money(x.qty*x.price);renderPrint();persist();}));
    $('.icon-btn',tr).onclick=()=>{project.items.splice(i,1);renderRows();renderSummary();renderPrint();persist();};
    body.appendChild(tr);
  });
}

function renderSummary(){
  const c=compute(), margin=c.total?c.profit/c.total*100:0;
  $('#metricTotal').textContent=money(c.total); $('#metricTax').textContent=project.taxMode==='inclusive'?`含税价 · ${project.invoiceType}`:`未税加 ${project.taxRate}%`;
  $('#metricItems').textContent=`${project.items.length} 项`; $('#metricSystems').textContent=`${new Set(project.items.map(x=>x.category)).size} 个系统`;
  $('#metricProfit').textContent=money(c.profit); $('#metricMargin').textContent=`毛利率 ${margin.toFixed(1)}%`;
  $('#sumEquipment').textContent=money(c.equipment); $('#sumMaterial').textContent=money(c.material); $('#sumLabor').textContent=money(c.labor);
  $('#taxLabel').textContent=project.taxMode==='inclusive'?`税额（已含 ${project.taxRate}%）`:`税额（另加 ${project.taxRate}%）`;
  $('#sumTax').textContent=money(c.tax); $('#sumTotal').textContent=money(c.total); $('#sumUppercase').textContent='人民币大写：'+cnUpperMoney(c.total);
  $('#sumCost').textContent=money(c.cost); $('#sumProfit').textContent=money(c.profit); $('#marginBar').style.width=Math.max(0,Math.min(100,margin))+'%';
  $('#profitHint').textContent=`毛利率 ${margin.toFixed(1)}%，请结合项目风险复核。`;
  const risks=[]; if(!project.customerName)risks.push('客户名称尚未填写'); if(!project.items.length)risks.push('报价清单为空');
  if(project.items.some(x=>!x.qty||!x.price))risks.push('存在数量或报价单价为零的项目'); if(margin<15)risks.push('预计毛利率低于 15%，建议复核成本');
  if(!project.items.some(x=>x.category==='施工服务'))risks.push('未发现施工服务项，请确认是否漏项');
  if(project.items.length>=20&&project.quoteTemplate!=='split')risks.push(`明细已达 ${project.items.length} 项，大项目建议在「商务条款」切换分项模板（按设备/线材/辅材/施工分项汇总）`);
  $('#riskList').innerHTML=risks.length?risks.slice(0,3).map(x=>`<div class="risk-item">⚠ ${x}</div>`).join(''):'<div class="risk-item ok">✓ 基础字段、金额联动与施工项检查通过</div>';
  const fb=$('#feeBreakdown');
  if(fb){
    if(project.quoteTemplate==='split'&&project.items.length){
      const groups=feeBreakdown();
      fb.innerHTML='<h4>分项小计（按费用类型）</h4>'+FEE_ORDER.filter(g=>groups[g]>0||project.items.some(x=>feeGroup(x)===g)).map(g=>`<div><span>${g}</span><strong>${money(groups[g])}</strong></div>`).join('');
    }else fb.innerHTML='';
  }
  renderPrint();
}

const FEE_ORDER=['设备','线材','辅材','线路敷设','设备安装调试','平台软件'];
const FEE_NOTES={'设备':'主机、前端、传输、显示、存储等设备','线材':'网线、光缆、电缆、HDMI线、跳线等','辅材':'支架、接头、桥架线管、标签螺栓等','线路敷设':'布线、穿管、桥架敷设、开槽土建等','设备安装调试':'设备安装、上机、调试联调、培训','平台软件':'平台授权、软件许可、云服务年费'};
function feeGroup(x){
  const text=`${x.category||''} ${x.name||''} ${x.spec||''}`;
  if(/网线|双绞线|光缆|光纤|电缆|电线|HDMI|hdmi|跳线|射频|同轴|大对数|线缆|电源线|视频线|延长线|六类|超五类|线材|管材/.test(text))return '线材';
  if(/支架|抱箍|接头|防水|扎带|螺栓|螺丝|螺母|胀塞|膨胀|标签|胶带|胶布|桥架|线管|线槽|PVC|pvc|接线盒|补丁|成端|尾纤|底座|横梁|护管|立杆|辅材/.test(text))return '辅材';
  if(/施工|安装|调试|联调|试运行|验收|培训|高空|作业|敷设|布线|穿管|检修/.test(text)){
    if(/摄像|枪机|球机|监控|显示屏|拼接屏|设备|AP|ap|路由器|交换机|录像/.test(text))return '设备安装调试';
    return /线路|布线|穿管|敷设|桥架|开槽|开挖|土建|管道|路由/.test(text)?'线路敷设':'设备安装调试';
  }
  if(/软件|授权|许可|license|License|云存储|服务年费|平台$/.test(String(x.name||'').trim()))return '平台软件';
  return '设备';
}
function feeBreakdown(){
  const groups={};FEE_ORDER.forEach(g=>groups[g]=0);
  project.items.forEach(x=>{const g=feeGroup(x);groups[g]=(groups[g]||0)+(+x.qty||0)*(+x.price||0)});
  return groups;
}
function cnNum(n){const d='零一二三四五六七八九';if(n<=10)return n===10?'十':d[n];if(n<20)return '十'+d[n%10];return d[Math.floor(n/10)]+'十'+(n%10?d[n%10]:'');}
const PAPER_COLS_STD='<colgroup><col style="width:6%"><col style="width:24%"><col style="width:26%"><col style="width:6%"><col style="width:8%"><col style="width:13%"><col style="width:17%"></colgroup>';
const PAPER_COLS_SPLIT='<colgroup><col style="width:5%"><col style="width:20%"><col style="width:22%"><col style="width:5%"><col style="width:7%"><col style="width:11%"><col style="width:14%"><col style="width:16%"></colgroup>';
function paperHead(){
  const suffix=project.quoteTemplate==='split'?' · 分项报价表':'';
  return `<div class="paper-company">${escapeHtml(project.companyName)}</div><h1>${escapeHtml(project.projectName||'弱电工程报价单')}${suffix}</h1><div class="paper-contact">联系人：${escapeHtml(project.contact)}</div>`;
}
function paperMeta(){
  return `<table class="paper-meta"><tr><td class="label">客户名称</td><td>${escapeHtml(project.customerName)}</td><td class="label">项目名称</td><td>${escapeHtml(project.projectName)}</td></tr><tr><td class="label">报价日期</td><td>${escapeHtml(project.quoteDate)}</td><td class="label">有效期</td><td>${project.validDays}天</td></tr></table>`;
}
function paperTotals(c){
  const rate=project.taxRate||0, split=project.quoteTemplate==='split';
  const span=6, tail=split?'<td></td>':'';
  if(project.taxMode==='inclusive')return `<tr class="paper-grand"><td colspan="${span}">报价合计（含税 · ${escapeHtml(project.invoiceType)}）</td><td class="num">${money(c.total)}</td>${tail}</tr><tr class="paper-total"><td colspan="${span}">其中税额（已含 ${rate}%）</td><td class="num">${money(c.tax)}</td>${tail}</tr>`;
  return `<tr class="paper-total"><td colspan="${span}">税前合计</td><td class="num">${money(c.base)}</td>${tail}</tr><tr class="paper-total"><td colspan="${span}">税额（另加 ${rate}%）</td><td class="num">${money(c.tax)}</td>${tail}</tr><tr class="paper-grand"><td colspan="${span}">价税合计（${escapeHtml(project.invoiceType)}）</td><td class="num">${money(c.total)}</td>${tail}</tr>`;
}
function paperTail(c){
  return `<div class="paper-upper">人民币（大写）：${cnUpperMoney(c.total)}</div><div class="paper-notes"><strong>报价说明</strong><br>${escapeHtml(project.quoteNotes).replace(/\n/g,'<br>')}</div><div class="paper-sign"><div>客户确认（签字/盖章）：<br><br>确认日期：&nbsp;&nbsp;&nbsp;&nbsp;年&nbsp;&nbsp;月&nbsp;&nbsp;日</div><div>报价单位：${escapeHtml(project.companyName)}<br><br>经办人：${escapeHtml(project.contact)}</div></div>`;
}
/* 标准模板（小项目专用）：明细连续排列，不分系统节、不作分类小计，只有一个合价合计 */
function standardPaper(c){
  const rate=project.taxRate||0;
  let rows='',idx=0;
  project.items.forEach(x=>{idx++;rows+=`<tr><td>${idx}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.spec)}</td><td>${escapeHtml(x.unit)}</td><td class="num">${x.qty}</td><td class="num">${money(x.price)}</td><td class="num">${money(x.qty*x.price)}</td></tr>`;});
  let totals='';
  if(project.taxMode==='inclusive'){
    totals=`<tr class="paper-grand"><td colspan="6">含税合计（${escapeHtml(project.invoiceType)}）</td><td class="num">${money(c.total)}</td></tr>`;
  }else{
    totals=`<tr class="paper-total"><td colspan="6">税前合计</td><td class="num">${money(c.base)}</td></tr><tr class="paper-total"><td colspan="6">税额（另加 ${rate}%）</td><td class="num">${money(c.tax)}</td></tr><tr class="paper-grand"><td colspan="6">价税合计（${escapeHtml(project.invoiceType)}）</td><td class="num">${money(c.total)}</td></tr>`;
  }
  const head=`<h1>弱电工程预算报价表</h1><div class="paper-corp">${escapeHtml(project.companyName)}　联系人：${escapeHtml(project.contact)}</div>`;
  const tail=`<div class="paper-upper">人民币（大写）：${cnUpperMoney(c.total)}</div><div class="paper-notes"><strong>报价说明</strong><br>${escapeHtml(project.quoteNotes).replace(/\n/g,'<br>')}</div>`;
  return `<div class="paper">${head}${paperMeta()}<table class="paper-table">${PAPER_COLS_STD}<thead><tr><th>序号</th><th>设备/项目名称</th><th>型号及规格</th><th>单位</th><th>数量</th><th>单价（元）</th><th>合价（元）</th></tr></thead><tbody>${rows}${totals}</tbody></table>${tail}</div>`;
}
function splitPaper(c){
  const groups=feeBreakdown();
  let rows='',idx=0,letter=0,summaryRows='';
  FEE_ORDER.forEach(g=>{
    const list=project.items.filter(x=>feeGroup(x)===g);if(!list.length)return;
    rows+=`<tr class="paper-section"><td colspan="8">${cnNum(++letter)}、${g}${FEE_NOTES[g]?`（${FEE_NOTES[g]}）`:''}</td></tr>`;
    list.forEach(x=>{idx++;rows+=`<tr><td>${idx}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.spec)}</td><td>${escapeHtml(x.unit)}</td><td class="num">${x.qty}</td><td class="num">${money(x.price)}</td><td class="num">${money(x.qty*x.price)}</td><td>${escapeHtml(x.note||'')}</td></tr>`;});
    rows+=`<tr class="paper-subtotal"><td colspan="6">小计 · ${g}</td><td class="num">${money(groups[g])}</td><td></td></tr>`;
    summaryRows+=`<tr><td>${g}</td><td class="num">${money(groups[g])}</td><td class="num">${c.base?((groups[g]/c.base*100).toFixed(1)+'%'):'0%'}</td><td>${FEE_NOTES[g]||''}</td></tr>`;
  });
  return `<div class="paper">${paperHead()}${paperMeta()}<table class="paper-table">${PAPER_COLS_SPLIT}<thead><tr><th>序号</th><th>设备/项目名称</th><th>型号及规格</th><th>单位</th><th>数量</th><th>单价（元）</th><th>合价（元）</th><th>备注</th></tr></thead><tbody>${rows}${paperTotals(c)}</tbody></table><table class="paper-summary"><thead><tr><th>费用分类</th><th>金额（元）</th><th>占比</th><th>说明</th></tr></thead><tbody>${summaryRows}<tr class="paper-total"><td>合计</td><td class="num">${money(c.base)}</td><td class="num">100%</td><td>${project.taxMode==='inclusive'?'含税合计':'税前合计'}</td></tr></tbody></table>${paperTail(c)}</div>`;
}
function quotePaper(){
  const c=compute();
  return project.quoteTemplate==='split'?splitPaper(c):standardPaper(c);
}
function renderPrint(){const html=quotePaper();$('#printSheet').innerHTML=html;$('#dialogPreview').innerHTML=html;}
function updateTemplateHint(){
  const hint=$('#templateHint');if(!hint)return;
  hint.textContent=project.quoteTemplate==='split'
    ?'分项模板：报价单按「设备 / 线材 / 辅材 / 线路敷设 / 设备安装调试 / 平台软件」分项计算并逐项小计，附预算汇总表——适合监控上百路、含网络信息点和无线 AP 的大项目，结构清晰便于审阅。'
    :'标准模板：明细连续排列，不作系统分节与分类小计，全单只有一个合价合计——小项目一页看清，与《模板一（小项目）》版式一致。';
}

function renderRecent(){
  $('#recentProjects').innerHTML=store.projects.filter(p=>p.id===project.id||!isBlankProject(p)).slice().sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5).map(p=>`<button class="project-link ${p.id===project.id?'active':''}" data-id="${p.id}">${escapeHtml(p.projectName||'未命名项目')}<small>${escapeHtml(p.customerName||'未填写客户')}</small></button>`).join('');
  $$('.project-link').forEach(b=>b.onclick=()=>switchProject(b.dataset.id));
}
function renderArchive(){
  const root=$('#archiveGrid'); if(!root)return;
  root.innerHTML=store.projects.slice().filter(p=>p.id===project.id||!isBlankProject(p)).sort((a,b)=>b.updatedAt-a.updatedAt).map(p=>{const total=p.items.reduce((s,x)=>s+x.qty*x.price,0);return `<article class="archive-card ${p.id===project.id?'current':''}" data-id="${p.id}"><div class="archive-meta"><span class="eyebrow">${new Date(p.updatedAt).toLocaleString('zh-CN')}</span>${p.id===project.id?'<span class="archive-current">当前项目</span>':''}</div><h3>${escapeHtml(p.projectName||'未命名项目')}</h3><p>${escapeHtml(p.customerName||'未填写客户')} · ${p.items.length} 项明细</p><div class="archive-total">${money(total)}</div><div class="archive-actions"><button class="archive-edit" data-edit-project="${p.id}" aria-label="修改${escapeHtml(p.projectName||'未命名项目')}">修改项目</button><button class="archive-delete" data-delete-project="${p.id}" aria-label="删除${escapeHtml(p.projectName||'未命名项目')}">删除</button></div></article>`}).join('');
  $$('.archive-card',root).forEach(x=>x.onclick=e=>{if(e.target.closest('button'))return;switchProject(x.dataset.id);showView('quote')});
  $$('[data-edit-project]',root).forEach(button=>button.onclick=e=>{e.stopPropagation();switchProject(button.dataset.editProject);showView('quote');toast('已打开项目，可直接修改')});
  $$('[data-delete-project]',root).forEach(button=>button.onclick=e=>{e.stopPropagation();deleteProject(button.dataset.deleteProject)});
}
function switchProject(id){const p=store.projects.find(x=>x.id===id);if(!p)return;project=p;store.activeId=id;bindProject();renderRecent();persist('已切换项目', false);}
function createEmptyProject(){return {...sampleProject(),id:crypto.randomUUID(),customerName:'',projectName:'新建弱电项目',quoteDate:localDayKey(),requirement:'',items:[],updatedAt:Date.now(),dayKey:localDayKey()}}
function deleteProject(id){
  const target=store.projects.find(x=>x.id===id);if(!target)return;
  if(!confirm(`确认删除项目“${target.projectName||'未命名项目'}”？\n删除后无法恢复。`))return;
  store.projects=store.projects.filter(x=>x.id!==id);
  if(!store.projects.length)store.projects.push(createEmptyProject());
  if(project.id===id||!store.projects.some(x=>x.id===project.id)){project=store.projects.slice().sort((a,b)=>b.updatedAt-a.updatedAt)[0];store.activeId=project.id;bindProject()}
  localStorage.setItem(storageKey,JSON.stringify(store));$('#saveState').textContent='● 已自动保存';$('#savedTime').textContent='刚刚';renderRecent();renderArchive();toast('项目已删除');
}
function newProject(){
  const p=createEmptyProject();
  store.projects.push(p);project=p;store.activeId=p.id;bindProject();renderRecent();renderArchive();persist('新项目已创建');showView('quote');toast('已新建空白报价项目');
}

function renderLibrary(target='#libraryList',query=''){
  const q=query.trim().toLowerCase();
  const data=allProducts().filter(x=>(activeCategory==='全部'||x.category===activeCategory)&&(!q||`${x.name}${x.spec}${x.category}${x.source||''}`.toLowerCase().includes(q)));
  const shown=data.slice(0,target==='#libraryPageGrid'?120:160),hint=data.length>shown.length?`<div class="catalog-hint">共找到 ${data.length} 项，当前显示前 ${shown.length} 项，请输入型号或关键词缩小范围。</div>`:'';
  if(!data.length){$(target).innerHTML=`<div class="empty-state">${q?`没有找到“${escapeHtml(query.trim())}”。当前已加载 ${catalogMeta.count} 个厂家产品，请尝试输入完整或部分型号（如 EAP、RG-ES）。`:'当前分类没有产品。'}</div>`;return;}
  const state=x=>{const row=project.items.find(p=>p.productId===x.id||(!p.productId&&p.name===x.name&&p.spec===x.spec&&p.unit===x.unit));return row?(Number(row.qty)||0):0};
  const root=$(target); if(target==='#libraryPageGrid')root.innerHTML=hint+shown.map(x=>{const qty=state(x);return `<article class="product-card"><div class="product-top"><div class="product-icon">${x.category.slice(0,1)}</div><span class="category-mini">${escapeHtml(x.category)}</span></div><div><h3>${escapeHtml(x.name)}${x.origin==='user'?'<span class="product-flag user">自建</span>':''}${x.costOverridden?'<span class="product-flag cost" title="成本价已按你填写的值覆盖">成本已改</span>':''}</h3><p>${escapeHtml(x.spec)} · ${escapeHtml(x.unit)}${x.source?`<br><span class="vendor-source">${x.origin==='user'?'自建产品 · 来自报价清单':`厂家表：${escapeHtml(x.source)}`}</span>`:''}</p></div><div class="product-price">${x.priceMissing?'待询价':money(x.price)}</div><button class="btn mini primary ${qty?'added':''}" data-add="${x.id}">${qty?`✓ 已加入 · ${qty}`:'加入报价'}</button></article>`}).join('');
  else root.innerHTML=hint+shown.map(x=>{const qty=state(x);return `<article class="library-item"><div><h4>${escapeHtml(x.name)}${x.origin==='user'?'<span class="product-flag user">自建</span>':''}${x.costOverridden?'<span class="product-flag cost">成本已改</span>':''}</h4><p>${escapeHtml(x.category)} · ${escapeHtml(x.spec)} · ${escapeHtml(x.unit)}${x.source?`<br>${x.origin==='user'?'自建产品 · 来自报价清单':`厂家表：${escapeHtml(x.source)}`}`:''}</p></div><div><strong>${x.priceMissing?'待询价':money(x.price)}</strong><button class="${qty?'added':''}" data-add="${x.id}">${qty?`✓ 已加入 · ${qty}`:'＋ 添加'}</button></div></article>`}).join('');
  $$('[data-add]',root).forEach(b=>b.onclick=()=>addFromLibrary(b.dataset.add));
}
function renderCategories(){
  // 按产品数量排序并限制标签数量，防止脏分类（如旧数据里的 "sheet1 xxx"）撑爆抽屉
  const counts={};allProducts().forEach(x=>{const c=x.category||'其他设备';counts[c]=(counts[c]||0)+1});
  const ranked=Object.keys(counts).sort((a,b)=>counts[b]-counts[a]).slice(0,15);
  if(activeCategory!=='全部'&&!ranked.includes(activeCategory))activeCategory='全部';
  const cats=['全部',...ranked];
  $('#categoryTabs').innerHTML=cats.map(x=>`<button class="${x===activeCategory?'active':''}" data-cat="${escapeHtml(x)}">${escapeHtml(x)}</button>`).join('');
  $$('[data-cat]').forEach(b=>b.onclick=()=>{activeCategory=b.dataset.cat;renderCategories();renderLibrary('#libraryList',$('#librarySearch').value)});
}
function addFromLibrary(id){
  const x=allProducts().find(p=>p.id===id);if(!x)return;
  const existing=project.items.find(p=>p.productId===id||(!p.productId&&p.name===x.name&&p.spec===x.spec&&p.unit===x.unit));
  if(existing){existing.qty=(Number(existing.qty)||0)+1;existing.productId=id}
  else{const row=item(x.category,x.name,x.spec,x.unit,1,x.cost,x.price);row.productId=id;row.source=x.source||'';project.items.push(row)}
  renderRows();renderSummary();persist();
  if(!$('#libraryDrawer').classList.contains('hidden'))renderLibrary('#libraryList',$('#librarySearch').value);
  if(!$('#libraryView').classList.contains('hidden'))renderLibrary('#libraryPageGrid',$('#librarySearchPage').value);
  toast(existing?`已增加数量：${x.name} × ${existing.qty}`:`已加入报价：${x.name}`,3500);
}
// ===== 保存入库：手动新增的设备 + 改过的成本价写进产品库 =====
// 与后端的 productKey 保持一致：型号写法差异（全半角、空格、各种连字符）不应产生两条产品
const productKeyOf = v => String(v||'').normalize('NFKC').replace(/ /g,' ').trim().toLowerCase().replace(/[‐‑‒–—]/g,'-').replace(/\s+/g,'');
const SAVE_SKIP_NAME = /^(新增项目|新增设备|待确认项目|新项目|其他|项目)$/;
const SAVE_NOISE = /合计|小计|总计|备注|说明|税金|运费|运输|吊装|培训|验收|不可预见|按实|另计|待定/;
let saveCandidates = null;

function collectSaveCandidates(){
  const products = allProducts();
  const byId = new Map(products.map(p=>[p.id,p]));
  const byKey = new Map();
  products.forEach(p=>{const k=productKeyOf(p.name);if(k&&!byKey.has(k))byKey.set(k,p)});
  // 一行可能只写了设备名、型号在规格里，所以再按规格中的型号 token 兜底匹配
  const locate = row => {
    if (row.productId && byId.has(row.productId)) return byId.get(row.productId);
    const k = productKeyOf(row.name);
    if (k && byKey.has(k)) return byKey.get(k);
    for (const t of (String(row.spec||'').match(/[A-Za-z][A-Za-z0-9._\/-]{3,}/g) || [])) {
      const hit = byKey.get(productKeyOf(t));
      if (hit) return hit;
    }
    return null;
  };
  const added=[], updated=[], skipped=[];
  project.items.forEach((row, index) => {
    const name=String(row.name||'').trim(), spec=String(row.spec||'').trim();
    const cost=Number(row.cost)||0, price=Number(row.price)||0;
    const base={index,name,spec,unit:row.unit||'台',cost,price,category:row.category||''};
    if (!name || name.length<2) { skipped.push({...base,reason:'名称为空'}); return; }
    if (SAVE_SKIP_NAME.test(name)) { skipped.push({...base,reason:'仍是占位名，未填实际设备'}); return; }
    // 已存在于产品库的产品规格里常有「说明/备注」等字样，先定位再过滤，避免被误判成合计行
    const hit = locate(row);
    if (hit) {
      const current = Number(hit.cost)||0;
      if (cost>0 && cost!==current) updated.push({...base, productId:hit.id, productName:hit.name, oldCost:current, newCost:cost});
      else skipped.push({...base, productName:hit.name, reason:'成本价与产品库一致'});
      return;
    }
    if (SAVE_NOISE.test(`${name} ${spec}`)) { skipped.push({...base,reason:'看起来是合计/说明行'}); return; }
    if (cost<=0 && price<=0) { skipped.push({...base,reason:'成本价与报价单价都为空'}); return; }
    added.push(base);
  });
  return { added, updated, skipped, byId };
}

function openSaveDialog(){
  saveCandidates = collectSaveCandidates();
  const { added, updated } = saveCandidates;
  const confirm = $('#confirmSaveDialog');
  if (!added.length && !updated.length) {
    $('#saveDialogBody').innerHTML = `<div class="save-empty">没有需要入库的内容。
      <p class="save-hint">清单里的设备都已经在产品库里，成本价也没有变化。<br>
      手动新增的设备需要填好名称，并至少填成本价或报价单价，才会被收录。</p></div>`;
    confirm.disabled = true;
  } else { renderSaveDialog(); confirm.disabled = false; }
  $('#saveDialog').showModal();
}

function renderSaveDialog(){
  const { added, updated, skipped } = saveCandidates;
  const parts = [];
  if (added.length) parts.push(`<section class="save-sec"><h3>新增产品 <span class="save-count">${added.length}</span></h3>
    <p class="save-desc">产品库里没有这些设备，保存后可以直接从资料库选用。</p>
    <div class="table-wrap"><table class="quote-table save-table"><thead><tr><th style="width:34px"></th><th>设备名称</th><th>规格 / 型号</th><th style="width:52px">单位</th><th style="width:88px">成本价</th><th style="width:88px">报价单价</th><th style="width:96px">分类</th></tr></thead><tbody>
    ${added.map((x,i)=>`<tr><td><input type="checkbox" data-pick="added:${i}" checked></td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.spec||'—')}</td><td>${escapeHtml(x.unit)}</td><td class="num">${x.cost?money(x.cost):'—'}</td><td class="num">${x.price?money(x.price):'—'}</td><td><span class="category-mini">${escapeHtml(x.category||'自动判定')}</span></td></tr>`).join('')}
    </tbody></table></div></section>`);
  if (updated.length) parts.push(`<section class="save-sec"><h3>更新成本价 <span class="save-count warn">${updated.length}</span></h3>
    <p class="save-desc">这些设备产品库里已有记录，成本价以你填写的为准；<strong>报价单价仍保留厂家价格表</strong>，不会被手填值覆盖。</p>
    <div class="table-wrap"><table class="quote-table save-table"><thead><tr><th style="width:34px"></th><th>产品</th><th style="width:110px">原成本价</th><th style="width:110px">新成本价</th><th style="width:100px">变化</th></tr></thead><tbody>
    ${updated.map((x,i)=>{const d=x.newCost-x.oldCost;return `<tr><td><input type="checkbox" data-pick="updated:${i}" checked></td><td>${escapeHtml(x.productName||x.name)}${x.productName&&x.productName!==x.name?`<br><span class="category-mini">清单行：${escapeHtml(x.name)}</span>`:''}</td><td class="num">${x.oldCost?money(x.oldCost):'—'}</td><td class="num strong">${money(x.newCost)}</td><td class="num ${d>0?'up':'down'}">${d>0?'+':''}${money(d)}</td></tr>`}).join('')}
    </tbody></table></div></section>`);
  if (skipped.length) parts.push(`<details class="save-sec save-skip"><summary>跳过 ${skipped.length} 项（不写入产品库）</summary>
    <ul class="save-skip-list">${skipped.slice(0,40).map(x=>`<li><span>${escapeHtml(x.name||'(空)')}</span><em>${escapeHtml(x.reason)}</em></li>`).join('')}${skipped.length>40?`<li><span>…</span><em>其余 ${skipped.length-40} 项同理</em></li>`:''}</ul></details>`);
  if (added.length||updated.length) parts.push(`<p class="save-sync-note">保存后，当前报价单里同一设备的所有行成本价会一起同步为新价。</p>`);
  $('#saveDialogBody').innerHTML = parts.join('');
}

async function submitSaveToLibrary(){
  if (!saveCandidates) return;
  const picked = { added: [], updated: [] };
  $$('#saveDialogBody input[data-pick]').forEach(el=>{
    if (!el.checked) return;
    const [group, idx] = el.dataset.pick.split(':');
    const src = saveCandidates[group]?.[Number(idx)];
    if (src) picked[group].push(src);
  });
  const items = [...picked.added, ...picked.updated].map(x=>({
    productId:x.productId||null, name:x.name, spec:x.spec, unit:x.unit, cost:x.cost, price:x.price, category:x.category
  }));
  if (!items.length) { toast('没有勾选任何明细'); return; }
  const btn = $('#confirmSaveDialog');
  btn.disabled = true; btn.textContent = '保存中…';
  try {
    const result = await apiFetch('/api/products/save', { method:'POST', body: JSON.stringify({ items }) });
    // 用户口径：同一产品的其他行成本价一起同步
    const byId = saveCandidates.byId;
    let synced = 0;
    for (const u of (result.updated||[])) {
      const key = productKeyOf(u.name);
      project.items.forEach(row=>{
        const prod = row.productId ? byId.get(row.productId) : null;
        const same = (prod && productKeyOf(prod.name)===key) || productKeyOf(row.name)===key;
        if (same && Number(row.cost)!==Number(u.newCost)) { row.cost=u.newCost; synced++; }
      });
    }
    if (synced) { renderRows(); renderSummary(); renderPrint(); persist(); }
    $('#saveDialog').close();
    const bits=[];
    if (result.added?.length) bits.push(`新增 ${result.added.length} 项`);
    if (result.updated?.length) bits.push(`更新成本价 ${result.updated.length} 项`);
    if (synced) bits.push(`同步清单 ${synced} 行`);
    toast(bits.length ? `已写入产品库：${bits.join('、')}` : '没有写入任何内容', 5000);
    if (synced) $('#saveState').textContent = '● 已保存并同步成本价';
    await loadProductCatalog();
  } catch (error) {
    toast(`保存到产品库失败：${error.message}`, 5000);
  } finally {
    btn.disabled = false; btn.textContent = '确认入库';
  }
}

async function openDrawer(){renderCategories();renderLibrary('#libraryList',$('#librarySearch').value);$('#libraryDrawer').classList.remove('hidden');$('#drawerBackdrop').classList.remove('hidden');await loadProductCatalog();renderCategories();renderLibrary('#libraryList',$('#librarySearch').value);}
function closeDrawer(){$('#libraryDrawer').classList.add('hidden');$('#drawerBackdrop').classList.add('hidden');}

function ruleSplit(){
  const text=project.requirement||''; if(!text.trim()){toast('请先输入项目需求描述');return;}
  const rules=[[/半球|室内摄像|摄像头/, 'cam-dome-4m'],[/筒式|枪机|室外摄像/, 'cam-bullet-4m'],[/录像机|存储/, 'nvr-8'],[/硬盘/, 'disk-4t'],[/支架/, 'bracket'],[/立杆/, 'pole-2m'],[/poe|交换机/i, 'poe-8'],[/网线|布线|线材|管材/, 'pipe'],[/门禁/, 'access'],[/磁力锁/, 'lock'],[/施工|安装|调试/, 'labor']];
  const ids=[];rules.forEach(([r,id])=>{if(r.test(text))ids.push(id)});if(/摄像|监控/.test(text)&&!ids.includes('bracket'))ids.push('bracket');if(/摄像|监控/.test(text)&&!ids.includes('labor'))ids.push('labor');
  const unique=[...new Set(ids)]; if(!unique.length){toast('暂未识别到标准设备，请从资料库添加');return;}
  unique.forEach(id=>{const seed=library.find(p=>p.id===id);if(!seed)return;if(!project.items.some(x=>x.name===seed.name))addFromLibrary(id)}); toast(`已识别 ${unique.length} 类常用配置，请复核数量与规格`);
}

async function smartSplit(){
  // 有附件时即使没写需求也允许生成：清单与图纸本身就是需求来源
  if(!(project.requirement||'').trim() && !attachments.length){toast('请先输入项目需求描述，或上传清单/图纸');return;}
  const button=$('#smartSplit'),old=button.innerHTML;
  button.classList.add('loading-button');button.disabled=true;button.innerHTML='<span class="spinner"></span><span id="smartSplitTimer">正在确认服务状态…</span>';$('#saveState').textContent='● 正在确认本地服务状态…';
  try{await refreshHealth()}catch{}
  if(!serviceState.local){setAiRunStatus('error','连不上本地服务（127.0.0.1:4173）');toast('连不上本地服务：请确认「启动弱电报价工作台」窗口已打开（或双击启动脚本），然后刷新页面重试',8000);button.classList.remove('loading-button');button.disabled=false;button.innerHTML=old;$('#saveState').textContent='● 已自动保存';return}
  if(!serviceState.keyConfigured){toast('尚未配置 DeepSeek Key，已改用本地规则拆项');ruleSplit();button.classList.remove('loading-button');button.disabled=false;button.innerHTML=old;$('#saveState').textContent='● 已自动保存';return}
  const started=Date.now();
  const ticker=setInterval(()=>{const s=Math.round((Date.now()-started)/1000);const t=$('#smartSplitTimer');if(t)t.textContent=`AI分析中 ${s}s（大项目约需40–90秒）`;$('#saveState').textContent=`● DeepSeek 正在分析需求和知识库… ${s}s`},1000);
  setAiRunStatus('running','正在读取报价案例和厂家价格，并请求 DeepSeek，请不要关闭页面…');
  try{
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error('AI分析超过180秒未返回，请重试；或先用「规则拆项」应急')),180000));
    aiSuggestion=await Promise.race([apiFetch('/api/ai/quote',{method:'POST',body:JSON.stringify({requirement:project.requirement,projectName:project.projectName,customerName:project.customerName,items:project.items,attachmentIds:attachments.map(a=>a.id)})}),timeout]);
    try{sessionStorage.setItem('weak-current-last-ai-result',JSON.stringify(aiSuggestion))}catch{}
    renderAiSuggestion(aiSuggestion);openAiResult();const seconds=Math.max(1,Math.round((aiSuggestion.elapsedMs||0)/1000));const method=aiSuggestion.strategy==='case-template'?'历史案例套用':aiSuggestion.strategy==='rule-fallback'?'工程规则兜底':'AI分阶段拆解';setAiRunStatus(aiSuggestion.usedFallback?'warning':'success',`${method}完成：${aiSuggestion.items?.length||0} 项，耗时 ${seconds} 秒`);toast(`${method}完成，共 ${aiSuggestion.items?.length||0} 项`);
  }catch(error){setAiRunStatus('error',`AI拆解失败：${error.message}`);toast(`AI拆解失败：${error.message}`,6000)}finally{clearInterval(ticker);button.classList.remove('loading-button');button.disabled=false;button.innerHTML=old;$('#saveState').textContent='● 已自动保存'}
}

function setAiRunStatus(type,text){const box=$('#aiRunStatus');if(box)box.className=`ai-run-status ${type||''}`;const t=$('#aiRunStatusText');if(t)t.textContent=text;const v=$('#viewLastAiResult');if(v)v.hidden=!aiSuggestion;}
function openAiResult(){if(!aiSuggestion)return;renderAiSuggestion(aiSuggestion);const dialog=$('#aiDialog');if(dialog.open)dialog.close();try{dialog.showModal()}catch{dialog.setAttribute('open','')};dialog.scrollTop=0;}

function renderAiSuggestion(result){
  const strategyName={'case-template':'历史案例套用','ai-structured':'AI分阶段拆解','rule-fallback':'工程规则兜底'}[result.strategy]||'AI辅助拆解';
  $('#aiSummary').textContent=result.summary||'AI已结合需求和本地知识库生成建议，请人工复核后再加入报价。';
  $('#aiCalcs').innerHTML=(result.calculations||[]).map(c=>`<tr><td>${escapeHtml(c.item||'')}</td><td>${escapeHtml(c.formula||'')}</td><td><strong>${escapeHtml(c.result||'')}</strong></td></tr>`).join('')||'<tr><td colspan="3" class="empty-state">暂无测算过程</td></tr>';
  $('#aiAssumptions').innerHTML=(result.assumptions||[]).map(a=>`<div class="ai-note">• <strong>${escapeHtml(a.param||'默认参数')}</strong>＝${escapeHtml(a.value||'')}${a.reason?`：${escapeHtml(a.reason)}`:''}</div>`).join('')||'<div class="ai-note">暂无</div>';
  $('#aiRows').innerHTML=(result.items||[]).map((x,i)=>`<tr><td>${i+1}</td><td><strong>${escapeHtml(x.name||'')}</strong>${x.reason?`<br><span class="category-mini">选型理由：${escapeHtml(x.reason)}</span>`:''}<br><span class="category-mini">${escapeHtml(x.category||'其他')}</span></td><td>${escapeHtml(x.spec||'')}</td><td>${escapeHtml(x.unit||'项')}</td><td>${Number(x.qty)||0}</td><td>${money(x.cost)}</td><td>${money(x.price)}</td><td>${escapeHtml(x.source||'AI建议')}</td></tr>`).join('')||'<tr><td colspan="8" class="empty-state">AI没有返回可用明细</td></tr>';
  $('#aiQuestions').innerHTML=(result.questions||[]).map(x=>`<div class="ai-note">• ${escapeHtml(x)}</div>`).join('')||'<div class="ai-note">暂无</div>';
  $('#aiRisks').innerHTML=(result.risks||[]).map(x=>`<div class="ai-note">• ${escapeHtml(x)}</div>`).join('')||'<div class="ai-note">暂无</div>';
  const matched=result.matchedCase?.name?`　匹配案例：${result.matchedCase.name}`:'';
  $('#aiSources').textContent=`拆解方式：${strategyName}　模型/引擎：${result.model||serviceState.model}${matched}　引用资料：${(result.sources||[]).join('、')||'暂无匹配资料'}`;
}

function applyAiItems(){
  const rows=aiSuggestion?.items||[];if(!rows.length){toast('没有可加入的AI明细');return;}
  rows.forEach(x=>project.items.push(item(x.category||'其他',x.name||'待确认项目',x.spec||'',x.unit||'项',Number(x.qty)||1,Number(x.cost)||0,Number(x.price)||0,x.reason||'')));
  renderRows();renderSummary();persist('已加入AI建议');$('#aiDialog').close();showView('quote');toast(`已加入 ${rows.length} 项AI建议，请复核`);
  if(rows.length>=20&&project.quoteTemplate!=='split')setTimeout(()=>toast('明细较多的大项目，建议在「商务条款」切换分项模板，按费用类型汇总更清晰',5000),2400);
}

async function refreshHealth(){
  try{
    serviceState=await apiFetch('/api/health');
    $('#aiModeBadge').textContent=serviceState.keyConfigured?`DeepSeek · ${serviceState.model}`:'规则模式';$('#aiModeBadge').classList.toggle('ready',serviceState.keyConfigured);
    $('#connectionBadge').textContent=serviceState.keyConfigured?'已配置':'未配置';$('#connectionBadge').classList.toggle('ready',serviceState.keyConfigured);
    $('#deepseekModel').value=serviceState.model||'deepseek-flash';if(serviceState.knowledgePath)$('#knowledgePath').value=serviceState.knowledgePath;if(serviceState.dataPath&&$('#workDataPath'))$('#workDataPath').textContent=`工作数据位置：${serviceState.dataPath}`;
  }catch{serviceState={local:false,keyConfigured:false,model:'deepseek-flash'};$('#aiModeBadge').textContent='请使用本地启动器';}
}

async function refreshKnowledge(){
  try{knowledgeState=await apiFetch('/api/knowledge');renderKnowledge(knowledgeState);await loadProductCatalog()}catch(error){toast(error.message)}
}
async function loadProductCatalog(){
  try{const data=await apiFetch('/api/products');importedProducts=(data.products||[]).map(x=>({...x,vendor:x.origin!=='user'}));catalogMeta={count:importedProducts.length,sources:data.sources||[],duplicateCount:Number(data.duplicateCount)||0,userCount:Number(data.userCount)||0,costOverrideCount:Number(data.costOverrideCount)||0};const status=$('#catalogStatus');if(status){status.classList.remove('error');status.textContent=`已加载 ${catalogMeta.count} 个产品 · ${catalogMeta.sources.length} 份厂家资料${catalogMeta.userCount?` · ${catalogMeta.userCount} 个自建`:''}${catalogMeta.costOverrideCount?` · ${catalogMeta.costOverrideCount} 个成本价已改`:''}`};renderLibrary('#libraryPageGrid',$('#librarySearchPage')?.value||'');if(!$('#libraryDrawer').classList.contains('hidden')){renderCategories();renderLibrary('#libraryList',$('#librarySearch').value)}}catch(error){const status=$('#catalogStatus');if(status){status.textContent=`产品目录读取失败：${error.message}`;status.classList.add('error')}console.warn('厂家产品目录加载失败',error)}
}
// 子系统筛选状态：一个资料可能含多个子系统，所以是多选，且一个资料会出现在它命中的每个筛选下
let systemFilter=[];
const KIND_LABEL={case:'报价案例',price:'价格资料',solution:'方案书范本',reference:'参考资料'};
function renderSystemFilter(data){
  const box=$('#knowledgeSystemFilter');if(!box)return;
  const counts={};
  for(const d of (data.documents||[])) for(const s of (d.systems||[])) counts[s.name]=(counts[s.name]||0)+1;
  const types=(data.systemTypes||[]).map(s=>s.name);
  box.innerHTML=types.map(n=>`<button type="button" class="sys-filter${systemFilter.includes(n)?' active':''}" data-sys="${escapeHtml(n)}">${escapeHtml(n)}<em>${counts[n]||0}</em></button>`).join('')
    +(systemFilter.length?'<button type="button" class="sys-filter clear" data-sys="">清除筛选</button>':'');
  box.querySelectorAll('.sys-filter').forEach(btn=>{btn.onclick=()=>{
    const name=btn.dataset.sys;
    systemFilter=!name?[]:(systemFilter.includes(name)?systemFilter.filter(x=>x!==name):[...systemFilter,name]);
    renderKnowledge(knowledgeState);
  };});
}
function renderKnowledge(data){
  const docs=data.documents||[],cases=docs.filter(x=>x.kind==='case'),prices=docs.filter(x=>x.kind==='price'),solutions=docs.filter(x=>x.kind==='solution');
  $('#caseCount').textContent=cases.length;$('#priceCount').textContent=prices.length;
  if($('#solutionCount'))$('#solutionCount').textContent=solutions.length;
  $('#knowledgeChars').textContent=new Intl.NumberFormat('zh-CN',{notation:'compact'}).format(docs.reduce((s,x)=>s+(x.chars||0),0));
  if(data.knowledgePath)$('#knowledgePath').value=data.knowledgePath;
  const profile=$('#formatProfile');
  // 格式规则通常很长，默认收起，否则会把下面的子系统筛选和资料列表挤到屏幕外
  if(data.formatProfile){
    profile.innerHTML=`<details class="format-box"><summary>已学习的报价格式规则 · 点击展开</summary><pre>${escapeHtml(data.formatProfile)}</pre></details>`;
  }else{
    profile.innerHTML='';
  }
  profile.classList.toggle('hidden',!data.formatProfile);
  renderSystemFilter(data);
  const shown=systemFilter.length?docs.filter(d=>(d.systems||[]).some(s=>systemFilter.includes(s.name))):docs;
  $('#knowledgeFiles').innerHTML=shown.length?shown.map(d=>{
    const tags=(d.systems||[]).map(s=>`<span class="sys-tag${systemFilter.includes(s.name)?' on':''}">${escapeHtml(s.name)}</span>`).join('')||'<span class="sys-tag none">未识别子系统</span>';
    return `<article class="knowledge-file"><div class="file-icon">${escapeHtml((d.ext||'FILE').replace('.','').toUpperCase())}</div><div><h4>${escapeHtml(d.name)}</h4><div class="file-systems">${tags}</div><p class="${d.error?'file-error':''}">${d.error?escapeHtml(d.error):`${Math.round((d.size||0)/1024)} KB · 已提取 ${(d.chars||0).toLocaleString()} 字符 · ${escapeHtml(d.path)}`}</p></div><span class="file-kind ${d.kind}">${KIND_LABEL[d.kind]||'参考资料'}</span></article>`;
  }).join(''):`<div class="empty-state">${systemFilter.length?'当前筛选下没有资料——说明这个子系统缺素材，补进去后方案书会更贴合。':'尚未导入资料。可以指定文件夹扫描，或直接导入报价表和厂家价格表。'}</div>`;
}

async function uploadKnowledge(files,kind){
  for(const file of files){
    toast(`正在导入：${file.name}`);
    const response=await fetch('/api/knowledge/upload',{method:'POST',headers:{'x-file-name':encodeURIComponent(file.name),'x-file-kind':kind},body:file});
    const data=await response.json();if(!response.ok)throw new Error(data.error||`导入失败：${file.name}`);knowledgeState=data;
  }
  renderKnowledge(knowledgeState);if(kind==='price')await loadProductCatalog();toast(kind==='price'?`已导入 ${files.length} 份价格表；同型号以后上传的价格为准`:`已导入 ${files.length} 个文件`,5000);
}

async function scanKnowledge(){
  const button=$('#scanKnowledge'),old=button.innerHTML;button.classList.add('loading-button');button.innerHTML='<span class="spinner"></span>扫描中';
  try{knowledgeState=await apiFetch('/api/knowledge/scan',{method:'POST',body:JSON.stringify({path:$('#knowledgePath').value.trim()})});renderKnowledge(knowledgeState);await refreshHealth();await loadProductCatalog();toast(`已索引 ${knowledgeState.indexed||0} 个资料文件，产品价格已去重更新`)}catch(error){toast(error.message)}finally{button.classList.remove('loading-button');button.innerHTML=old}
}

async function chooseKnowledgePath(){
  if(!window.desktopBridge?.selectFolder){toast('浏览器版请直接输入文件夹绝对路径；Windows安装版支持文件夹选择器',4500);return}
  const selected=await window.desktopBridge.selectFolder($('#knowledgePath').value.trim());
  if(selected){$('#knowledgePath').value=selected;toast('已选择资料库文件夹，点击“扫描并建立索引”即可使用')}
}

async function saveAiSettings(){
  const button=$('#saveAiSettings'),old=button.innerHTML;button.classList.add('loading-button');button.innerHTML='<span class="spinner"></span>保存中';
  try{await apiFetch('/api/settings',{method:'POST',body:JSON.stringify({apiKey:$('#deepseekKey').value.trim(),model:$('#deepseekModel').value})});$('#deepseekKey').value='';await refreshHealth();toast('DeepSeek 设置已加密保存到本机')}catch(error){toast(error.message)}finally{button.classList.remove('loading-button');button.innerHTML=old}
}

async function testAi(){
  const button=$('#testAi'),old=button.innerHTML;button.classList.add('loading-button');button.innerHTML='<span class="spinner"></span>测试中';
  try{const result=await apiFetch('/api/test-ai',{method:'POST',body:'{}'});toast(`${result.message||'连接成功'} · ${result.model}`)}catch(error){toast(error.message)}finally{button.classList.remove('loading-button');button.innerHTML=old}
}

async function clearAiKey(){
  if(!confirm('确认清除本机保存的 DeepSeek API Key？'))return;
  try{await apiFetch('/api/settings',{method:'POST',body:JSON.stringify({clearKey:true})});await refreshHealth();toast('本机 DeepSeek API Key 已清除')}catch(error){toast(error.message)}
}

async function analyzeFormat(){
  const button=$('#analyzeFormat'),old=button.innerHTML;button.classList.add('loading-button');button.innerHTML='<span class="spinner"></span>分析中';
  try{const result=await apiFetch('/api/format/analyze',{method:'POST',body:'{}'});knowledgeState.formatProfile=result.profile;renderKnowledge(knowledgeState);toast('历史报价格式规则已更新')}catch(error){toast(error.message)}finally{button.classList.remove('loading-button');button.innerHTML=old}
}

function showView(view){
  $$('.view-panel').forEach(x=>x.classList.add('hidden'));$(`#${view}View`).classList.remove('hidden');$$('.nav-item').forEach(x=>x.classList.toggle('active',x.dataset.view===view));
  // 报价单打印预览只在报价工作台显示，避免混进方案书等其他视图
  const printSheet=$('#printSheet');if(printSheet)printSheet.classList.toggle('hidden',view!=='quote');
  if(view==='library'){activeCategory='全部';loadProductCatalog().then(()=>renderLibrary('#libraryPageGrid',$('#librarySearchPage').value))}if(view==='archive')renderArchive();if(view==='knowledge')refreshKnowledge();if(view==='settings')refreshHealth();
}
function toast(text,duration=2200){const el=$('#toast');el.textContent=text;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),duration);}

const xlCell=(v,style)=>`<Cell${style?` ss:StyleID="${style}"`:''}><Data ss:Type="String">${escapeXml(v??'')}</Data></Cell>`;
const xlNum=(v,style)=>`<Cell${style?` ss:StyleID="${style}"`:''}><Data ss:Type="Number">${+v||0}</Data></Cell>`;
const xlFormula=(formula,value,style)=>`<Cell${style?` ss:StyleID="${style}"`:''} ss:Formula="${escapeXml(formula)}"><Data ss:Type="Number">${+value||0}</Data></Cell>`;
const xlMerge=(text,span,style)=>`<Row><Cell ss:MergeAcross="${span-1}"${style?` ss:StyleID="${style}"`:''}><Data ss:Type="String">${escapeXml(text)}</Data></Cell></Row>`;
const xlMergeH=(text,span,style,height)=>`<Row ss:Height="${height}"><Cell ss:MergeAcross="${span-1}"${style?` ss:StyleID="${style}"`:''}><Data ss:Type="String">${escapeXml(text)}</Data></Cell></Row>`;
const xlMetaCell=(text,style,span)=>`<Cell${span>1?` ss:MergeAcross="${span-1}"`:''} ss:StyleID="${style}"><Data ss:Type="String">${escapeXml(text==null?'':text)}</Data></Cell>`;

/* 全表细边框：报价单所有表格单元格统一 1 磅连续实线，保证打印出来是标准表格 */
const XL_BORDER='<Borders>'+
  '<Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#6B7A8C"/>'+
  '<Border ss:Position="Top" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#6B7A8C"/>'+
  '<Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#6B7A8C"/>'+
  '<Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1" ss:Color="#6B7A8C"/>'+
  '</Borders>';
const XL_STYLE=(id,body)=>`<Style ss:ID="${id}">${body}</Style>`;
const xlStyles=`<Styles>
<Style ss:ID="Default"><Alignment ss:Vertical="Center"/><Font ss:FontName="宋体" ss:Size="10"/></Style>`
+XL_STYLE('Company','<Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:FontName="宋体" ss:Size="16" ss:Bold="1" ss:Color="#0B1F44"/>')
+XL_STYLE('Title','<Alignment ss:Horizontal="Center" ss:Vertical="Center"/><Font ss:FontName="宋体" ss:Size="20" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0B1F44" ss:Pattern="Solid"/>')
+XL_STYLE('Corp','<Alignment ss:Horizontal="Left" ss:Vertical="Center"/><Font ss:FontName="宋体" ss:Size="10.5"/>')
+XL_STYLE('MetaLabel','<Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#0B1F44"/><Interior ss:Color="#DCE8F8" ss:Pattern="Solid"/>')
+XL_STYLE('MetaValue','<Alignment ss:Vertical="Center" ss:WrapText="1"/>'+XL_BORDER+'<Font/>')
+XL_STYLE('Head','<Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0B1F44" ss:Pattern="Solid"/>')
+XL_STYLE('Section','<Alignment ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#0B1F44"/><Interior ss:Color="#DCE8F8" ss:Pattern="Solid"/>')
+XL_STYLE('C','<Alignment ss:Vertical="Center" ss:WrapText="1"/>'+XL_BORDER)
+XL_STYLE('CC','<Alignment ss:Horizontal="Center" ss:Vertical="Center"/>'+XL_BORDER)
+XL_STYLE('CN','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER)
+XL_STYLE('Money','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<NumberFormat ss:Format="#,##0.00"/>')
+XL_STYLE('SubLabel','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1"/><Interior ss:Color="#F0F5FC" ss:Pattern="Solid"/>')
+XL_STYLE('SubMoney','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1"/><Interior ss:Color="#F0F5FC" ss:Pattern="Solid"/><NumberFormat ss:Format="#,##0.00"/>')
+XL_STYLE('TotalLabel','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#0B1F44"/><Interior ss:Color="#EAF2FF" ss:Pattern="Solid"/>')
+XL_STYLE('TotalMoney','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#0B1F44"/><Interior ss:Color="#EAF2FF" ss:Pattern="Solid"/><NumberFormat ss:Format="#,##0.00"/>')
+XL_STYLE('GrandLabel','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0B1F44" ss:Pattern="Solid"/>')
+XL_STYLE('GrandMoney','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Size="11" ss:Color="#FFFFFF"/><Interior ss:Color="#0B1F44" ss:Pattern="Solid"/><NumberFormat ss:Format="#,##0.00"/>')
+XL_STYLE('Upper','<Alignment ss:Vertical="Center"/><Font ss:Bold="1" ss:Size="11"/>')
+XL_STYLE('NoteTitle','<Alignment ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1"/><Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/>')
+XL_STYLE('Note','<Alignment ss:Vertical="Center" ss:WrapText="1"/>'+XL_BORDER+'<Font ss:Size="9" ss:Color="#334155"/>')
+XL_STYLE('Sign','<Alignment ss:Vertical="Top" ss:WrapText="1"/><Font ss:Size="10"/>')
+XL_STYLE('SummaryHead','<Alignment ss:Horizontal="Center" ss:Vertical="Center"/>'+XL_BORDER+'<Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0B1F44" ss:Pattern="Solid"/>')
+XL_STYLE('Percent','<Alignment ss:Horizontal="Right" ss:Vertical="Center"/>'+XL_BORDER+'<NumberFormat ss:Format="0.0%"/>')
+'</Styles>';

/* 打印设置：A4、纵向/横向、按页宽缩放、水平居中、每页重复表头、页脚页码 */
function xlSheetOptions(opts){
  const o=opts||{};
  return `<WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel">`
  +`<PageSetup><Layout x:Orientation="${o.landscape?'Landscape':'Portrait'}" x:CenterHorizontal="1"/>`
  +`<Header x:Margin="0.25" x:Data="${escapeXml(o.header||'')}"/>`
  +`<Footer x:Margin="0.25" x:Data="${escapeXml(o.footer||'')}"/>`
  +`<PageMargins x:Bottom="0.5" x:Left="0.4" x:Right="0.4" x:Top="0.5"/></PageSetup>`
  +`<FitToPage/><Print><ValidPrinterInfo/><PaperSizeIndex>9</PaperSizeIndex><FitWidth>1</FitWidth><FitHeight>0</FitHeight></Print>`
  +`</WorksheetOptions>`;
}
function xlPrintTitles(sheet,row){return `<Names><NamedRange ss:Name="Print_Titles" ss:RefersTo="='${sheet}'!R${row}"/></Names>`;}
function xlFooter(left){return `&L${left}&R第 &P 页 / 共 &N 页`;}

function buildStandardWorkbook(){
  const c=compute(),rate=+project.taxRate||0;
  const rows=[];let idx=0;
  rows.push(xlMergeH('弱电工程预算报价表',7,'Title',34));
  rows.push(xlMergeH(`${project.companyName||''}　联系人：${project.contact||''}`,7,'Corp',22));
  rows.push(`<Row ss:Height="22">${xlMetaCell('客户名称','MetaLabel',1)}${xlMetaCell(project.customerName,'MetaValue',2)}${xlMetaCell('项目名称','MetaLabel',1)}${xlMetaCell(project.projectName,'MetaValue',3)}</Row>`);
  rows.push(`<Row ss:Height="22">${xlMetaCell('报价日期','MetaLabel',1)}${xlMetaCell(project.quoteDate,'MetaValue',2)}${xlMetaCell('有效期','MetaLabel',1)}${xlMetaCell(`${project.validDays}天`,'MetaValue',3)}</Row>`);
  rows.push(`<Row ss:Height="28">${xlCell('序号','Head')}${xlCell('设备/项目名称','Head')}${xlCell('型号及规格','Head')}${xlCell('单位','Head')}${xlCell('数量','Head')}${xlCell('单价（元）','Head')}${xlCell('合价（元）','Head')}</Row>`);
  const startRow=rows.length+1;
  project.items.forEach(x=>{
    idx++;
    rows.push(`<Row ss:Height="22">${xlNum(idx,'CC')}${xlCell(x.name,'C')}${xlCell(x.spec,'C')}${xlCell(x.unit,'CC')}${xlNum(x.qty,'CN')}${xlNum(x.price,'Money')}${xlFormula('=RC[-2]*RC[-1]',(+x.qty||0)*(+x.price||0),'Money')}</Row>`);
  });
  const endRow=rows.length;
  const sumExpr=project.items.length?`=SUM(R${startRow}C7:R${endRow}C7)`:'=0';
  if(project.taxMode==='inclusive'){
    rows.push(`<Row ss:Height="26"><Cell ss:MergeAcross="5" ss:StyleID="GrandLabel"><Data ss:Type="String">含税合计（${escapeXml(project.invoiceType)}）</Data></Cell>${xlFormula(sumExpr,c.total,'GrandMoney')}</Row>`);
  }else{
    const preRow=rows.length+1;
    rows.push(`<Row ss:Height="22"><Cell ss:MergeAcross="5" ss:StyleID="TotalLabel"><Data ss:Type="String">税前合计</Data></Cell>${xlFormula(sumExpr,c.base,'TotalMoney')}</Row>`);
    const taxRow=rows.length+1;
    rows.push(`<Row ss:Height="22"><Cell ss:MergeAcross="5" ss:StyleID="TotalLabel"><Data ss:Type="String">税额（另加 ${rate}%）</Data></Cell>${xlFormula(`=R${preRow}C7*${rate}/100`,c.tax,'TotalMoney')}</Row>`);
    rows.push(`<Row ss:Height="26"><Cell ss:MergeAcross="5" ss:StyleID="GrandLabel"><Data ss:Type="String">价税合计（${escapeXml(project.invoiceType)}）</Data></Cell>${xlFormula(`=R${preRow}C7+R${taxRow}C7`,c.total,'GrandMoney')}</Row>`);
  }
  rows.push(xlMergeH(`人民币（大写）：${cnUpperMoney(c.total)}`,7,'Upper',24));
  rows.push(xlMergeH('报价说明',7,'NoteTitle',22));
  project.quoteNotes.split('\n').filter(Boolean).forEach(n=>rows.push(`<Row ss:Height="20"><Cell ss:MergeAcross="6" ss:StyleID="Note"><Data ss:Type="String">${escapeXml(n)}</Data></Cell></Row>`));
  const opts=xlSheetOptions({header:'&C&"宋体,粗体"&10工程报价单',footer:xlFooter(project.projectName||'')});
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:x="urn:schemas-microsoft-com:office:excel">${xlStyles}<Worksheet ss:Name="报价单"><Table ss:DefaultRowHeight="18"><Column ss:Width="42"/><Column ss:Width="150"/><Column ss:Width="210"/><Column ss:Width="50"/><Column ss:Width="55"/><Column ss:Width="80"/><Column ss:Width="90"/>${rows.join('')}</Table>${xlPrintTitles('报价单',5)}${opts}</Worksheet></Workbook>`;
}

function buildSplitWorkbook(){
  const c=compute(),rate=+project.taxRate||0,groups=feeBreakdown();
  const rows=[],subRefs={};let idx=0,letter=0;
  rows.push(xlMergeH(project.companyName||'',8,'Company',26));
  rows.push(xlMergeH(`${project.projectName||'弱电工程报价单'} · 分项报价表`,8,'Title',38));
  rows.push(`<Row ss:Height="22">${xlMetaCell('客户名称','MetaLabel',1)}${xlMetaCell(project.customerName,'MetaValue',2)}${xlMetaCell('项目名称','MetaLabel',1)}${xlMetaCell(project.projectName,'MetaValue',4)}</Row>`);
  rows.push(`<Row ss:Height="22">${xlMetaCell('报价日期','MetaLabel',1)}${xlMetaCell(project.quoteDate,'MetaValue',2)}${xlMetaCell('有效期','MetaLabel',1)}${xlMetaCell(`${project.validDays}天`,'MetaValue',4)}</Row>`);
  rows.push(`<Row ss:Height="28">${xlCell('序号','Head')}${xlCell('设备/项目名称','Head')}${xlCell('型号及规格','Head')}${xlCell('单位','Head')}${xlCell('数量','Head')}${xlCell('单价（元）','Head')}${xlCell('合价（元）','Head')}${xlCell('备注','Head')}</Row>`);
  FEE_ORDER.forEach(g=>{
    const list=project.items.filter(x=>feeGroup(x)===g);if(!list.length)return;
    rows.push(xlMergeH(`${cnNum(++letter)}、${g}${FEE_NOTES[g]?`（${FEE_NOTES[g]}）`:''}`,8,'Section',22));
    const startRow=rows.length+1;
    list.forEach(x=>{
      idx++;
      rows.push(`<Row ss:Height="22">${xlNum(idx,'CC')}${xlCell(x.name,'C')}${xlCell(x.spec,'C')}${xlCell(x.unit,'CC')}${xlNum(x.qty,'CN')}${xlNum(x.price,'Money')}${xlFormula('=RC[-2]*RC[-1]',(+x.qty||0)*(+x.price||0),'Money')}${xlCell(x.note||'','C')}</Row>`);
    });
    const lastRow=rows.length;
    subRefs[g]=rows.length+1;
    rows.push(`<Row ss:Height="22"><Cell ss:MergeAcross="5" ss:StyleID="SubLabel"><Data ss:Type="String">小计 · ${escapeXml(g)}</Data></Cell>${xlFormula(`=SUM(R${startRow}C7:R${lastRow}C7)`,groups[g],'SubMoney')}<Cell ss:StyleID="SubLabel"><Data ss:Type="String"></Data></Cell></Row>`);
  });
  const preRow=rows.length+1;
  if(project.taxMode==='inclusive'){
    rows.push(`<Row ss:Height="26"><Cell ss:MergeAcross="5" ss:StyleID="GrandLabel"><Data ss:Type="String">报价合计（含税 · ${escapeXml(project.invoiceType)}）</Data></Cell>${xlFormula(`=${FEE_ORDER.filter(g=>subRefs[g]).map(g=>`R${subRefs[g]}C7`).join('+')}`,c.total,'GrandMoney')}<Cell ss:StyleID="GrandLabel"><Data ss:Type="String"></Data></Cell></Row>`);
    rows.push(`<Row ss:Height="22"><Cell ss:MergeAcross="5" ss:StyleID="TotalLabel"><Data ss:Type="String">其中税额（已含 ${rate}%）</Data></Cell>${xlFormula(`=R${preRow}C7*${rate}/(100+${rate})`,c.tax,'TotalMoney')}<Cell ss:StyleID="TotalLabel"><Data ss:Type="String"></Data></Cell></Row>`);
  }else{
    rows.push(`<Row ss:Height="22"><Cell ss:MergeAcross="5" ss:StyleID="TotalLabel"><Data ss:Type="String">税前合计</Data></Cell>${xlFormula(`=${FEE_ORDER.filter(g=>subRefs[g]).map(g=>`R${subRefs[g]}C7`).join('+')}`,c.base,'TotalMoney')}<Cell ss:StyleID="TotalLabel"><Data ss:Type="String"></Data></Cell></Row>`);
    const taxRow=rows.length+1;
    rows.push(`<Row ss:Height="22"><Cell ss:MergeAcross="5" ss:StyleID="TotalLabel"><Data ss:Type="String">税额（另加 ${rate}%）</Data></Cell>${xlFormula(`=R${preRow}C7*${rate}/100`,c.tax,'TotalMoney')}<Cell ss:StyleID="TotalLabel"><Data ss:Type="String"></Data></Cell></Row>`);
    rows.push(`<Row ss:Height="26"><Cell ss:MergeAcross="5" ss:StyleID="GrandLabel"><Data ss:Type="String">价税合计（${escapeXml(project.invoiceType)}）</Data></Cell>${xlFormula(`=R${preRow}C7+R${taxRow}C7`,c.total,'GrandMoney')}<Cell ss:StyleID="GrandLabel"><Data ss:Type="String"></Data></Cell></Row>`);
  }
  rows.push(xlMergeH(`人民币（大写）：${cnUpperMoney(c.total)}`,8,'Upper',24));
  rows.push(xlMergeH('报价说明',8,'NoteTitle',22));
  project.quoteNotes.split('\n').filter(Boolean).forEach(n=>rows.push(`<Row ss:Height="20"><Cell ss:MergeAcross="7" ss:StyleID="Note"><Data ss:Type="String">${escapeXml(n)}</Data></Cell></Row>`));
  rows.push(`<Row ss:Height="14"><Cell ss:MergeAcross="7"/></Row>`);
  rows.push(`<Row ss:Height="26"><Cell ss:MergeAcross="3" ss:StyleID="Sign"><Data ss:Type="String">客户确认（签字/盖章）：</Data></Cell><Cell ss:MergeAcross="3" ss:StyleID="Sign"><Data ss:Type="String">报价单位：${escapeXml(project.companyName)}</Data></Cell></Row>`);
  rows.push(`<Row ss:Height="26"><Cell ss:MergeAcross="3" ss:StyleID="Sign"><Data ss:Type="String">确认日期：          年      月      日</Data></Cell><Cell ss:MergeAcross="3" ss:StyleID="Sign"><Data ss:Type="String">经办人：${escapeXml(project.contact)}</Data></Cell></Row>`);
  const present=FEE_ORDER.filter(g=>subRefs[g]);
  const summary=[];
  summary.push(xlMergeH('预算汇总表',4,'Title',32));
  summary.push(`<Row ss:Height="26">${xlCell('费用分类','SummaryHead')}${xlCell('金额（元）','SummaryHead')}${xlCell('占比','SummaryHead')}${xlCell('说明','SummaryHead')}</Row>`);
  const totalRow=3+present.length;
  present.forEach(g=>{
    const r=summary.length+1;
    summary.push(`<Row ss:Height="22">${xlCell(g,'C')}${xlFormula(`='报价单'!R${subRefs[g]}C7`,groups[g],'Money')}${xlFormula(`=R${r}C2/R${totalRow}C2`,c.base?groups[g]/c.base:0,'Percent')}${xlCell(FEE_NOTES[g]||'','C')}</Row>`);
  });
  summary.push(`<Row ss:Height="24">${xlCell('合计','TotalLabel')}${xlFormula(`=SUM(R3C2:R${2+present.length}C2)`,c.base,'TotalMoney')}${xlFormula('=1',1,'Percent')}${xlCell(project.taxMode==='inclusive'?'含税合计':'税前合计','TotalLabel')}</Row>`);
  const opts=xlSheetOptions({landscape:true,header:'&C&"宋体,粗体"&10分项报价表',footer:xlFooter(project.projectName||'')});
  const opts2=xlSheetOptions({header:'&C&"宋体,粗体"&10预算汇总表',footer:xlFooter(project.projectName||'')});
  return `<?xml version="1.0"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet" xmlns:x="urn:schemas-microsoft-com:office:excel">${xlStyles}<Worksheet ss:Name="报价单"><Table ss:DefaultRowHeight="18"><Column ss:Width="30"/><Column ss:Width="118"/><Column ss:Width="170"/><Column ss:Width="34"/><Column ss:Width="40"/><Column ss:Width="68"/><Column ss:Width="80"/><Column ss:Width="150"/>${rows.join('')}</Table>${xlPrintTitles('报价单',5)}${opts}</Worksheet><Worksheet ss:Name="预算汇总"><Table ss:DefaultRowHeight="18"><Column ss:Width="110"/><Column ss:Width="105"/><Column ss:Width="62"/><Column ss:Width="250"/>${summary.join('')}</Table>${opts2}</Worksheet></Workbook>`;
}
function exportExcel(){
  const xml=project.quoteTemplate==='split'?buildSplitWorkbook():buildStandardWorkbook();
  const blob=new Blob(['\ufeff'+xml],{type:'application/vnd.ms-excel'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${project.customerName||'客户'}-${project.projectName||'弱电项目'}-${project.quoteTemplate==='split'?'分项报价单':'报价单'}.xls`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast(project.quoteTemplate==='split'?'分项报价单已导出（含预算汇总表）':'Excel 报价单已导出');
}

$('#newProject').onclick=$('#newProjectSide').onclick=$('#newProjectArchive').onclick=newProject;
$('#addBlankRow').onclick=()=>{project.items.push(item('其他','新增项目','','项',1,0,0));renderRows();renderSummary();persist();};
$('#clearItems').onclick=()=>{if(confirm('确认清空当前项目的全部报价明细？')){project.items=[];renderRows();renderSummary();persist();}};
$('#openLibrary').onclick=openDrawer;$('#closeLibrary').onclick=closeDrawer;$('#drawerBackdrop').onclick=closeDrawer;
$('#saveToLibrary').onclick=openSaveDialog;
$('#closeSaveDialog').onclick=()=>$('#saveDialog').close();
$('#cancelSaveDialog').onclick=()=>$('#saveDialog').close();
$('#confirmSaveDialog').onclick=submitSaveToLibrary;
$('#librarySearch').oninput=e=>{if(activeCategory!=='全部'){activeCategory='全部';renderCategories()}renderLibrary('#libraryList',e.target.value)};$('#librarySearchPage').oninput=e=>{if(activeCategory!=='全部'){activeCategory='全部';renderCategories()}renderLibrary('#libraryPageGrid',e.target.value)};
$('#smartSplit').onclick=smartSplit;$('#exportExcel').onclick=$('#dialogExcel').onclick=exportExcel;
$('#printQuote').onclick=$('#dialogPrint').onclick=()=>{renderPrint();window.print()};
$('#previewQuote').onclick=()=>{renderPrint();$('#previewDialog').showModal()};$('#closePreview').onclick=()=>$('#previewDialog').close();
$('#closeAiDialog').onclick=$('#closeAiResult').onclick=()=>$('#aiDialog').close();$('#applyAiItems').onclick=applyAiItems;
$('#viewLastAiResult').onclick=openAiResult;
$('#refreshKnowledge').onclick=refreshKnowledge;$('#scanKnowledge').onclick=scanKnowledge;
$('#chooseKnowledgePath').onclick=chooseKnowledgePath;
$('#caseUpload').onchange=async e=>{try{await uploadKnowledge([...e.target.files],'case')}catch(error){toast(error.message)}finally{e.target.value=''}};
$('#priceUpload').onchange=async e=>{try{await uploadKnowledge([...e.target.files],'price')}catch(error){toast(error.message)}finally{e.target.value=''}};
$('#saveAiSettings').onclick=saveAiSettings;$('#testAi').onclick=testAi;$('#analyzeFormat').onclick=analyzeFormat;
$('#clearAiKey').onclick=clearAiKey;
$('#toggleKey').onclick=()=>{const input=$('#deepseekKey');input.type=input.type==='password'?'text':'password';$('#toggleKey').textContent=input.type==='password'?'显示':'隐藏'};
$('#heroKnowledge').onclick=()=>showView('knowledge');
$('#heroTemplate').onclick=()=>{const target=$('#quoteTemplate');target?.scrollIntoView({behavior:'smooth',block:'center'});setTimeout(()=>target?.focus(),450)};
$$('.nav-item').forEach(b=>b.onclick=()=>showView(b.dataset.view));

// ==================== 需求附件（清单 / 图纸） ====================
// 附件只作为 AI 的参考上下文，不直接改写报价清单。
let attachments = [];
let attachConverter = null;
const ATTACH_LABEL = { list: '清单', drawing: '图纸' };

async function loadAttachments() {
  try {
    const data = await apiFetch('/api/attach/list');
    attachments = data.attachments || [];
    attachConverter = data.dwgConverter || null;
    renderAttachments();
  } catch { /* 附件是增强功能，失败不影响报价主流程 */ }
}

function attachBad(a) { return ['failed', 'need-converter', 'need-ocr'].includes(a.status); }

function attachMetaText(a) {
  const s = a.summary || {};
  if (a.type === 'list') {
    if (a.status === 'failed') return `<span class="bad">${escapeHtml(a.warning || '未识别出设备行')}</span>`;
    const parts = [`<b>${s.rowCount || 0}</b> 条设备`];
    if (Number(s.totalAmount) > 0) parts.push(`清单合计 ¥${Math.round(s.totalAmount).toLocaleString()}`);
    if (Number(s.derivedPriceCount) > 0) parts.push(`${s.derivedPriceCount} 条按合价反算`);
    if (Number(s.missingPrice) > 0) parts.push(`<span class="warn">${s.missingPrice} 条缺单价</span>`);
    return parts.join(' · ');
  }
  if (a.status === 'need-converter' || a.status === 'need-ocr') return `<span class="warn">${escapeHtml(a.warning || '未能解析')}</span>`;
  const parts = [];
  if (s.pageCount) parts.push(`${s.pageCount} 页`);
  if (s.floor) parts.push(s.floor);
  if (s.floors?.length) parts.push(`${s.floors.slice(0, 3).join('/')}${s.floors.length > 3 ? '…' : ''}`);
  if (s.systems?.length) parts.push(s.systems.slice(0, 4).join('/'));
  if (s.devices?.length) parts.push(`${s.devices.length} 类设备`);
  if (Number(s.totalPoints) > 0) parts.push(`<b>${s.totalPoints}</b> 点位`);
  if (s.layers?.length) parts.push(`${s.layers.length} 个图层`);
  return parts.join(' · ') || escapeHtml(a.warning || '已读取');
}

function renderAttachments() {
  const list = $('#attachList');
  if (!list) return;
  const clearBtn = $('#attachClear');
  if (clearBtn) clearBtn.classList.toggle('hidden', !attachments.length);
  if (!attachments.length) { list.classList.remove('has-items'); list.innerHTML = ''; return; }
  list.classList.add('has-items');
  const todayKey = localDayKey();
  const staleCount = attachments.filter(a => a.uploadedAt && localDayKey(a.uploadedAt) !== todayKey).length;
  const staleTip = staleCount
    ? `<div class="attach-stale">其中 ${staleCount} 个附件是此前上传的；如与新报价无关，请点右上角「清空」，避免被一起带入 AI 拆解。</div>`
    : '';
  list.innerHTML = staleTip + attachments.map((a) => {
    const bad = attachBad(a);
    const ico = bad ? 'bad' : (a.type === 'list' ? 'list' : 'drawing');
    const label = bad ? '!' : (ATTACH_LABEL[a.type] || '附件');
    return `<div class="attach-card" data-id="${a.id}">
      <div class="attach-ico ${ico}">${label}</div>
      <div class="attach-main">
        <div class="attach-name" title="${escapeHtml(a.name)}">${escapeHtml(a.name)}</div>
        <div class="attach-meta">${attachMetaText(a)}</div>
      </div>
      <div class="attach-act">
        <button type="button" data-act="view" title="查看解析核对单">⋯</button>
        <button type="button" class="del" data-act="del" title="移除">×</button>
      </div>
    </div>`;
  }).join('');
}

async function uploadAttachments(files) {
  if (!files?.length) return;
  const btn = $('#attachAdd');
  if (!btn) return;
  const original = btn.innerHTML;
  btn.disabled = true;
  let okCount = 0, failCount = 0;
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    btn.innerHTML = `解析中 ${i + 1}/${files.length}`;
    try {
      const res = await fetch('/api/attach/upload', {
        method: 'POST',
        headers: { 'x-file-name': encodeURIComponent(file.name) },
        body: file,
      });
      const data = await res.json().catch(() => ({ error: '本地服务返回内容无法解析' }));
      if (!res.ok) throw new Error(data.error || `解析失败（${res.status}）`);
      okCount++;
    } catch (error) {
      failCount++;
      toast(`${file.name}：${error.message}`, 3600);
    }
  }
  btn.disabled = false;
  btn.innerHTML = original;
  await loadAttachments();
  if (okCount) toast(`已解析 ${okCount} 个附件${failCount ? `，${failCount} 个失败` : ''}`);
}

function openAttachDetail(id) {
  const a = attachments.find((x) => x.id === id);
  if (!a) return;
  const s = a.summary || {};
  const body = $('#attachDialogBody');
  $('#attachDialogTitle').textContent = a.name;
  const blocks = [];

  if (a.warning) blocks.push(`<div class="attach-warn ${a.status === 'failed' ? 'err' : ''}">${escapeHtml(a.warning)}</div>`);

  if (a.type === 'list') {
    const c = a.columns || {};
    const kv = [
      ['识别行数', `${s.rowCount || 0} 行`],
      ['名称列', c.name || '未识别'],
      ['型号列', c.model || '未识别'],
      ['数量列', c.qty || '未识别'],
      ['单价列', c.price || '未识别'],
      ['单位列', c.unit || '未识别'],
      ['缺单价', `${s.missingPrice || 0} 条`],
      ['缺型号', `${s.missingModel || 0} 条`],
    ];
    // 读图识别时额外给出可信度与二次校验结果
    if (s.source === 'vision') {
      kv.push(['识别方式', s.confidence ? `读图识别（置信度 ${s.confidence}）` : '读图识别']);
      if (s.pagesRead) kv.push(['已读页数', `${s.pagesRead}/${s.pageCount || s.pagesRead} 页`]);
      kv.push(['型号校验', Number(s.unverifiedModel) > 0 ? `${s.unverifiedModel} 条未在产品库找到` : '全部命中产品库']);
      kv.push(['金额校验', Number(s.amountMismatch) > 0 ? `${s.amountMismatch} 条「数量×单价」不符` : '通过']);
    }
    blocks.push(`<div class="attach-sec"><h4>列识别与核对</h4><div class="attach-kv">${
      kv.map(([k, v]) => `<div>${escapeHtml(k)}<b>${escapeHtml(String(v))}</b></div>`).join('')
    }</div></div>`);
    const cats = Object.entries(s.byCategory || {}).sort((x, y) => y[1] - x[1]);
    if (cats.length) {
      blocks.push(`<div class="attach-sec"><h4>系统分布</h4><div class="attach-tagline">${
        cats.map(([k, v]) => `<span>${escapeHtml(k)} ${v}</span>`).join('')
      }</div></div>`);
    }
    const items = a.items || [];
    if (items.length) {
      blocks.push(`<div class="attach-sec"><h4>设备明细（前 ${Math.min(items.length, 60)} 条）</h4>
        <div class="table-wrap"><table><thead><tr><th>#</th><th>设备名称</th><th>型号</th><th>数量</th><th>单价</th><th>分类</th></tr></thead><tbody>${
        items.slice(0, 60).map((it, i) => `<tr>
          <td>${i + 1}</td>
          <td>${escapeHtml(it.name || '')}</td>
          <td>${escapeHtml(it.model || '-')}${String(it.model || '').length >= 4 && it.modelVerified === false ? ' <span class="attach-flag">未收录</span>' : ''}</td>
          <td>${it.qty || 0} ${escapeHtml(it.unit || '')}</td>
          <td>${Number(it.deviceUnit) > 0 ? `¥${Number(it.deviceUnit).toLocaleString()}${it.priceSource ? '（反算）' : ''}` : '<span class="bad">缺</span>'}</td>
          <td>${escapeHtml(it.category || '')}</td>
        </tr>`).join('')
      }</tbody></table></div></div>`);
    }
  } else {
    const kv = [
      ['页数', s.pageCount ? `${s.pageCount} 页` : '—'],
      ['提取字符', s.chars ? s.chars.toLocaleString() : '—'],
      ['楼层', s.floor || (s.floors?.length ? s.floors.join('、') : '未识别')],
      ['楼栋', s.buildings?.length ? s.buildings.join('、') : '未识别'],
      ['图号', s.sheetNo || '—'],
      ['图名', s.sheetTitle || '—'],
      ['文字数', String(s.textCount ?? s.texts?.length ?? '—')],
    ];
    if (s.source === 'vision') {
      kv.push(['识别方式', s.confidence ? `读图识别（置信度 ${s.confidence}）` : '读图识别']);
      if (s.pagesRead) kv.push(['已读页数', `${s.pagesRead}/${s.pageCount || s.pagesRead} 页`]);
      if (Number(s.totalPoints) > 0) kv.push(['总点位', `${s.totalPoints} 个`]);
    }
    blocks.push(`<div class="attach-sec"><h4>图纸信息</h4><div class="attach-kv">${
      kv.map(([k, v]) => `<div>${escapeHtml(k)}<b>${escapeHtml(String(v))}</b></div>`).join('')
    }</div></div>`);
    if (s.systems?.length) blocks.push(`<div class="attach-sec"><h4>涉及系统</h4><div class="attach-tagline">${s.systems.map((x) => `<span>${escapeHtml(x)}</span>`).join('')}</div></div>`);
    // 读图识别出的设备与数量 —— 这是图纸最有价值的部分
    if (s.devices?.length) {
      blocks.push(`<div class="attach-sec"><h4>图上设备与数量（${s.devices.length} 类）</h4>
        <div class="table-wrap"><table><thead><tr><th>设备</th><th>数量</th><th>识别依据</th></tr></thead><tbody>${
        s.devices.map((dv) => `<tr>
          <td>${escapeHtml(dv?.category || '')}</td>
          <td>${dv?.qty ?? '?'}</td>
          <td style="font-size:10px;color:var(--muted)">${escapeHtml(dv?.basis || '')}</td>
        </tr>`).join('')
      }</tbody></table></div></div>`);
    }
    if (s.notes?.length) {
      blocks.push(`<div class="attach-sec"><h4>图面说明</h4><div class="attach-textbox">${s.notes.map((n) => `· ${escapeHtml(n)}`).join('<br>')}</div></div>`);
    }
    if (s.uncertain?.length) {
      blocks.push(`<div class="attach-sec"><h4>识别不确定项（需向甲方确认）</h4><div class="attach-textbox">${s.uncertain.map((n) => `· ${escapeHtml(n)}`).join('<br>')}</div></div>`);
    }
    if (s.layers?.length) blocks.push(`<div class="attach-sec"><h4>图层（${s.layers.length}）</h4><div class="attach-tagline">${s.layers.slice(0, 40).map((x) => `<span>${escapeHtml(x)}</span>`).join('')}</div></div>`);
    if (s.quantities?.length) blocks.push(`<div class="attach-sec"><h4>图上数量标注</h4><div class="attach-tagline">${s.quantities.slice(0, 20).map((x) => `<span>${escapeHtml(x)}</span>`).join('')}</div></div>`);
    const text = (a.texts || a.pages?.map((p) => p.text) || []).join('\n');
    if (text) blocks.push(`<div class="attach-sec"><h4>提取到的文字</h4><div class="attach-textbox">${escapeHtml(text.slice(0, 6000))}</div></div>`);
  }
  body.innerHTML = blocks.join('') || '<div class="attach-warn">该附件没有可展示的解析结果。</div>';
  $('#attachDialog').showModal();
}

async function removeAttachment(id) {
  try {
    const data = await apiFetch('/api/attach/remove', { method: 'POST', body: JSON.stringify({ id }) });
    attachments = data.attachments || [];
    renderAttachments();
    toast('已移除附件');
  } catch (error) { toast(error.message); }
}

$('#attachAdd').onclick = () => $('#attachInput').click();
$('#attachClear').onclick = async () => {
  if (!confirm('确认清空全部已上传的清单与图纸？')) return;
  try {
    const data = await apiFetch('/api/attach/clear', { method: 'POST', body: '{}' });
    attachments = data.attachments || [];
    renderAttachments();
    toast('已清空附件');
  } catch (error) { toast(error.message); }
};
$('#attachInput').onchange = async (e) => { const files = [...e.target.files]; e.target.value = ''; await uploadAttachments(files); };
$('#attachList').onclick = (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.closest('.attach-card')?.dataset.id;
  if (!id) return;
  if (btn.dataset.act === 'view') openAttachDetail(id);
  if (btn.dataset.act === 'del') removeAttachment(id);
};
$('#closeAttachDialog').onclick = () => $('#attachDialog').close();
// 拖拽上传
(() => {
  const zone = $('#attachZone');
  if (!zone) return;
  ['dragenter', 'dragover'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); zone.classList.add('dragover'); }));
  ['dragleave', 'drop'].forEach((t) => zone.addEventListener(t, (e) => { e.preventDefault(); if (t === 'dragleave' && zone.contains(e.relatedTarget)) return; zone.classList.remove('dragover'); }));
  zone.addEventListener('drop', (e) => {
    const files = [...(e.dataTransfer?.files || [])];
    if (files.length) uploadAttachments(files);
  });
})();
loadAttachments();

// ---- 扫描件 OCR 设置 ----
async function loadOcrStatus() {
  const box = $('#ocrState');
  if (!box) return;
  try {
    const d = await apiFetch('/api/ocr/status');
    box.textContent = d.enabled
      ? '✔ 已启用百度 OCR：图片型图纸可自动识别文字'
      : (d.configured ? '已填写密钥但未启用，请重新保存一次' : '未配置：扫描件/图片图纸暂无法识别文字');
    box.style.color = d.enabled ? 'var(--green)' : 'var(--muted)';
  } catch { box.textContent = 'OCR 状态读取失败'; }
}
if ($('#saveOcr')) {
  $('#saveOcr').onclick = async () => {
    try {
      const apiKey = $('#ocrApiKey').value.trim();
      const secretKey = $('#ocrSecretKey').value.trim();
      if (!apiKey && !secretKey) { toast('请填写 API Key 与 Secret Key'); return; }
      await apiFetch('/api/ocr/config', { method: 'POST', body: JSON.stringify({ provider: 'baidu', apiKey, secretKey }) });
      $('#ocrApiKey').value = ''; $('#ocrSecretKey').value = '';
      await loadOcrStatus();
      toast('OCR 设置已保存');
    } catch (error) { toast(error.message); }
  };
  $('#clearOcr').onclick = async () => {
    if (!confirm('确认清除 OCR 密钥？')) return;
    try {
      await apiFetch('/api/ocr/config', { method: 'POST', body: JSON.stringify({ provider: 'baidu', clear: true }) });
      await loadOcrStatus();
      toast('已清除 OCR 密钥');
    } catch (error) { toast(error.message); }
  };
  $('#toggleOcrKey').onclick = () => {
    const input = $('#ocrApiKey'); input.type = input.type === 'password' ? 'text' : 'password';
    $('#toggleOcrKey').textContent = input.type === 'password' ? '显示' : '隐藏';
  };
  loadOcrStatus();
}

// ==================== 方案书 ====================
const solutionKey = 'weak-current-solution-v1';
let solutionState = { markdown: '', projectName: '', meta: null, editing: false };

function mdInline(s = '') {
  return escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/`([^`]+)`/g, '<code>$1</code>');
}

function renderMarkdown(md = '') {
  const lines = String(md).replace(/\r\n/g, '\n').split('\n');
  const out = [];
  let i = 0;
  const isTableRow = l => /^\s*\|.*\|\s*$/.test(l);
  const splitRow = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim());
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }
    if (/^```/.test(line)) {
      i += 1; const buf = [];
      while (i < lines.length && !/^```/.test(lines[i])) { buf.push(lines[i]); i += 1; }
      i += 1; out.push(`<pre><code>${escapeHtml(buf.join('\n'))}</code></pre>`); continue;
    }
    const h = /^(#{1,6})\s+(.*)$/.exec(line);
    if (h) { const lv = h[1].length; out.push(`<h${lv}>${mdInline(h[2])}</h${lv}>`); i += 1; continue; }
    if (isTableRow(line) && i + 1 < lines.length && /^\s*\|[\s:|-]+\|\s*$/.test(lines[i + 1])) {
      const head = splitRow(line); i += 2; const rows = [];
      while (i < lines.length && isTableRow(lines[i])) { rows.push(splitRow(lines[i])); i += 1; }
      out.push(`<table><thead><tr>${head.map(c => `<th>${mdInline(c)}</th>`).join('')}</tr></thead><tbody>${rows.map(r => `<tr>${r.map(c => `<td>${mdInline(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`);
      continue;
    }
    if (/^\s*[-*+]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*[-*+]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*[-*+]\s+/, '')); i += 1; }
      out.push(`<ul>${items.map(x => `<li>${mdInline(x)}</li>`).join('')}</ul>`); continue;
    }
    if (/^\s*\d+[.、)]\s+/.test(line)) {
      const items = [];
      while (i < lines.length && /^\s*\d+[.、)]\s+/.test(lines[i])) { items.push(lines[i].replace(/^\s*\d+[.、)]\s+/, '')); i += 1; }
      out.push(`<ol>${items.map(x => `<li>${mdInline(x)}</li>`).join('')}</ol>`); continue;
    }
    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) { out.push('<hr>'); i += 1; continue; }
    const buf = [];
    while (i < lines.length && lines[i].trim()
      && !/^(#{1,6}\s|```|\s*[-*+]\s|\s*\d+[.、)]\s|\s*\|)/.test(lines[i])) {
      buf.push(lines[i].trim()); i += 1;
    }
    if (buf.length) out.push(`<p>${mdInline(buf.join(' '))}</p>`);
    else i += 1;
  }
  return out.join('\n');
}

function renderSolutionDoc() {
  const doc = $('#solutionDoc');
  if (!doc) return;
  if (!solutionState.markdown) {
    doc.innerHTML = '<p class="solution-empty">左侧填写项目条件后点击「生成方案书」。生成约需 2–4 分钟，会分章撰写并逐章校验完整性。</p>';
    $('#solutionMeta').textContent = '尚未生成';
    return;
  }
  doc.innerHTML = renderMarkdown(solutionState.markdown);
  const meta = solutionState.meta || {};
  const chapters = (solutionState.markdown.match(/^## /gm) || []).length;
  const bits = [`${solutionState.markdown.length} 字`, `${chapters} 章`];
  if (meta.usedFallback) bits.push('骨架模式');
  if (meta.projectType) bits.push(`子系统：${meta.projectType}`);
  if (meta.samples?.length) bits.push(`范本体例：${meta.samples[0].replace(/\.docx?$/i, '')}`);
  if (meta.matchedCases?.length) bits.push(`案例依据 ${meta.matchedCases.length} 份：${meta.matchedCases.map(n=>n.replace(/\.xlsx?$/i,'').slice(0,18)).join('、')}`);
  else if (meta.matchedCase?.name) bits.push(`案例依据：${meta.matchedCase.name.replace(/\.xlsx?$/i, '').slice(0, 24)}`);
  $('#solutionMeta').textContent = bits.join(' · ');
}

function saveSolutionLocal() {
  try {
    localStorage.setItem(solutionKey, JSON.stringify({ markdown: solutionState.markdown, projectName: solutionState.projectName }));
  } catch {}
}

async function generateSolutionDoc() {
  const projectName = $('#solProjectName').value.trim();
  const requirement = $('#solRequirement').value.trim();
  if (!projectName) { toast('请先填写项目名称'); $('#solProjectName').focus(); return; }
  if (!requirement) { toast('请填写客户核心诉求，AI 需要它才能写需求分析'); $('#solRequirement').focus(); return; }
  const btn = $('#solutionGenerate');
  const status = $('#solutionStatus');
  const t0 = Date.now();
  btn.disabled = true; btn.textContent = '生成中…';
  status.classList.remove('hidden');
  const tick = () => {
    const s = Math.round((Date.now() - t0) / 1000);
    status.textContent = `正在生成，已用 ${s} 秒。分 4 批撰写：需求与总体设计 → 设备选型与技术参数 → 工程量清单与施工 → 验收与风险，通常 2–4 分钟。`;
  };
  tick();
  const timer = setInterval(tick, 1000);
  try {
    const data = await apiFetch('/api/ai/solution', {
      method: 'POST',
      body: JSON.stringify({
        projectName,
        // 多选：勾选几个子系统，就同时参与案例与范本匹配
        projectType: (()=>{const v=[...document.querySelectorAll('#solProjectType input:checked')].map(i=>i.value);return v.length?v:['视频监控']})(),
        points: $('#solPoints').value.trim(),
        requirement,
      }),
    });
    solutionState = { markdown: data.markdown || '', projectName, meta: data, editing: false };
    $('#solutionEditor').classList.add('hidden');
    $('#solutionDoc').classList.remove('hidden');
    $('#solutionEditToggle').textContent = '编辑正文';
    renderSolutionDoc();
    saveSolutionLocal();
    const warn = (data.warnings || [])[0];
    if (data.usedFallback) toast(`AI 未生成正文，已输出标准骨架。${warn || ''}`);
    else if (warn) toast(warn);
    else toast('方案书已生成');
  } catch (error) {
    toast(error.message);
  } finally {
    clearInterval(timer);
    status.classList.add('hidden');
    btn.disabled = false; btn.textContent = '生成方案书';
  }
}

async function exportSolutionWord() {
  if (!solutionState.markdown) { toast('请先生成方案书'); return; }
  const btn = $('#solutionExport');
  btn.disabled = true; btn.textContent = '导出中…';
  try {
    const data = await apiFetch('/api/solution/export', {
      method: 'POST',
      body: JSON.stringify({
        markdown: solutionState.markdown,
        projectName: solutionState.projectName || $('#solProjectName').value,
      }),
    });
    const a = document.createElement('a');
    a.href = data.url; a.download = data.name;
    document.body.appendChild(a); a.click(); a.remove();
    toast(`已导出 Word：${data.name}`);
  } catch (error) {
    toast(error.message);
  } finally {
    btn.disabled = false; btn.textContent = '导出 Word';
  }
}

window.renderMarkdown = renderMarkdown;

$('#solutionGenerate').onclick = generateSolutionDoc;
$('#solutionRegenerate').onclick = generateSolutionDoc;
$('#solutionExport').onclick = exportSolutionWord;
$('#solutionEditToggle').onclick = () => {
  solutionState.editing = !solutionState.editing;
  const doc = $('#solutionDoc'), editor = $('#solutionEditor');
  if (solutionState.editing) {
    editor.value = solutionState.markdown;
    editor.classList.remove('hidden'); doc.classList.add('hidden');
    $('#solutionEditToggle').textContent = '预览正文';
  } else {
    solutionState.markdown = editor.value;
    editor.classList.add('hidden'); doc.classList.remove('hidden');
    renderSolutionDoc(); saveSolutionLocal();
    $('#solutionEditToggle').textContent = '编辑正文';
  }
};
try {
  const saved = JSON.parse(localStorage.getItem(solutionKey) || 'null');
  if (saved?.markdown) {
    solutionState = { markdown: saved.markdown, projectName: saved.projectName || '', meta: null, editing: false };
    renderSolutionDoc();
  }
} catch {}
$('.collapse-btn').onclick=e=>{const body=$('.project-form');body.hidden=!body.hidden;e.currentTarget.textContent=body.hidden?'⌄':'⌃'};

$('#systemChips')?.addEventListener('click',e=>{
  const chip=e.target.closest('.hero-chip');if(!chip)return;
  const input=$('#requirementInput');const kw=chip.dataset.chip||chip.textContent.trim();
  const cur=input.value.trim();
  if(cur.includes(kw)){toast(`需求里已包含「${kw}」`);return}
  input.value=cur?`${cur.replace(/[。；;，,]$/,'')}，需要${kw}。`:`需要${kw}。`;
  input.dispatchEvent(new Event('input'));input.focus();
  toast(`已添加「${kw}」到需求描述`);
});
/* 右上角保持中性身份，不回显联系人姓名（本程序后续可能给他人使用） */

async function boot(){
  try { await hydrateFromServer(); } catch {}
  project = bootstrapActiveProject();
  store.activeId = project.id;
  try{ aiSuggestion=JSON.parse(sessionStorage.getItem('weak-current-last-ai-result')||'null') }catch{}
  if(aiSuggestion) setAiRunStatus('success',`上次AI拆解结果：${aiSuggestion.items?.length||0} 项`);
  bindProject(); updateTemplateHint(); renderRecent(); renderArchive(); renderLibrary('#libraryPageGrid');
  persist(); refreshHealth(); refreshKnowledge(); loadProductCatalog();
  if(dailyResetInfo){ setTimeout(()=>toast(`新的一天，已换用空白报价单；此前 ${dailyResetInfo.archived} 个报价项目仍保存在「项目归档」`),700) }
}
boot();
window.desktopBridge?.getPaths().then(paths=>{const el=$('#workDataPath');if(el)el.textContent=`工作数据位置：${paths.workRoot}`}).catch(()=>{});
