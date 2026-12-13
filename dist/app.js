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
  return !p.laborDraft&&!p.monitorParams&&!(p.items||[]).length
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
  picked.quoteDate = today;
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
function unitMoney(n){return new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY',minimumFractionDigits:2,maximumFractionDigits:8}).format(Number(n)||0);}
function escapeXml(s=''){return String(s).replace(/[<>&'\"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));}
function escapeHtml(s=''){const d=document.createElement('div');d.textContent=String(s);return d.innerHTML.replaceAll('"','&quot;');}

function cnUpperMoney(value){
  // 中文大写金额（按分四舍五入）。规则要点：角位为 0、分位非 0 时，元后必须补“零”，如 壹佰元零伍分。
  let n=Math.round((Number(value)||0)*100);
  if(!Number.isSafeInteger(n)||Math.abs(n)>=1e14)return '金额超出大写范围，请核对';
  if(n<0)return '负'+cnUpperMoney(-value);
  if(n===0)return '零元整';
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

function compute(p=project){
  const sums={};
  let cents=0,costCents=0;
  for(const x of p.items){
    const g=feeGroup(x),line=lineCents(x.qty,x.price);
    sums[g]=(sums[g]||0)+line;
    cents+=line;
    costCents+=lineCents(x.qty,x.cost);
  }
  const rate=Number(p.taxRate)||0,extra=p.taxMode==='exclusive';
  const taxCents=roundInteger(cents*rate/(extra?100:100+rate));
  const byFee=groups=>groups.reduce((sum,g)=>sum+(sums[g]||0),0)/100;
  return {base:cents/100,cost:costCents/100,tax:taxCents/100,total:(cents+(extra?taxCents:0))/100,
    profit:(cents-costCents)/100,equipment:byFee(['设备','平台软件']),material:byFee(['线材','辅材']),
    labor:byFee(['线路敷设','设备安装调试','运维与租赁'])};
}
// 与 Excel ROUND 一致，负数也按绝对值四舍五入。仅对浮点乘法的半分边界补偿。
function roundInteger(v){
  const n=Math.abs(v);
  return Math.sign(v)*Math.round(n+Math.min(n*Number.EPSILON*2,1e-6));
}
function lineCents(q,v){
  return roundInteger((Number(q)||0)*(Number(v)||0)*100);
}
function lineAmount(x){return lineCents(x.qty,x.price)/100}
function groupAmount(items){return items.reduce((s,x)=>s+lineCents(x.qty,x.price),0)/100}


function bindProject(){
  renderAttachments();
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
    tr.innerHTML=`<td>${i+1}</td><td><input class="name-input" data-k="name" value="${escapeHtml(x.name)}"><span class="category-mini">${escapeHtml(x.category)}</span></td><td><input data-k="spec" value="${escapeHtml(x.spec)}"></td><td><input data-k="unit" value="${escapeHtml(x.unit)}"></td><td><input data-k="qty" type="number" min="0" step="0.01" value="${x.qty}"></td><td><input data-k="cost" type="number" min="0" step="0.01" value="${x.cost}"></td><td><input data-k="price" type="number" min="0" step="0.01" value="${x.price}"></td><td class="money-cell">${money(lineAmount(x))}</td><td><button class="icon-btn" title="删除">×</button></td>`;
    $$('input',tr).forEach(inp=>inp.addEventListener('input',()=>{const k=inp.dataset.k;x[k]=inp.type==='number'?+inp.value:inp.value;renderSummary();tr.querySelector('.money-cell').textContent=money(lineAmount(x));renderPrint();persist();}));
    $('.icon-btn',tr).onclick=()=>{project.items.splice(i,1);renderRows();renderSummary();renderPrint();persist();};
    body.appendChild(tr);
  });
}

function renderSummary(){
  const c=compute(), margin=c.base?c.profit/c.base*100:0;
  $('#metricTotal').textContent=money(c.total); $('#metricTax').textContent=project.taxMode==='inclusive'?`含税价 · ${project.invoiceType}`:`未税加 ${project.taxRate}%`;
  $('#metricItems').textContent=`${project.items.length} 项`; $('#metricSystems').textContent=`${new Set(project.items.map(x=>x.category)).size} 个系统`;
  $('#metricProfit').textContent=money(c.profit); $('#metricMargin').textContent=`毛利率 ${margin.toFixed(1)}%`;
  $('#sumEquipment').textContent=money(c.equipment); $('#sumMaterial').textContent=money(c.material); $('#sumLabor').textContent=money(c.labor);
  $('#taxLabel').textContent=project.taxMode==='inclusive'?`税额（已含 ${project.taxRate}%）`:`税额（另加 ${project.taxRate}%）`;
  $('#sumTax').textContent=money(c.tax); $('#sumTotal').textContent=money(c.total); $('#sumUppercase').textContent='人民币大写：'+cnUpperMoney(c.total);
  $('#sumCost').textContent=money(c.cost); $('#sumProfit').textContent=money(c.profit); $('#marginBar').style.width=Math.max(0,Math.min(100,margin))+'%';
  $('#profitHint').textContent=`毛利率 ${margin.toFixed(1)}%，按报价单价与同口径成本计算，不计另加税额。`;
  const risks=[]; if(project.taxMode==='exclusive'&&/本报价为含税价/.test(project.quoteNotes||''))risks.push('报价说明写有含税价，与另加税的设置冲突，请修改商务条款。'); if(!project.customerName)risks.push('客户名称尚未填写'); if(!project.items.length)risks.push('报价清单为空');
  $('#egMarket').textContent=[project.market?.region,project.market?.scope].filter(Boolean).join(' · ')||'项目地区与计价';
  const checks=quoteChecks(project.items,project.requirement,project.market);
  $('#egAudit').textContent=checks.length?'报价复核 · '+checks.length:'报价复核';
  if(checks.length)risks.unshift('报价复核有 '+checks.length+' 项提示，点击上方「报价复核」查看明细。'); if(margin<15)risks.push('预计毛利率低于 15%，建议复核成本');

  if(project.items.length>=20&&project.quoteTemplate!=='split')risks.push(`明细已达 ${project.items.length} 项，大项目建议在「商务条款」切换分项模板（按设备/线材/辅材/施工分项汇总）`);
  $('#riskList').innerHTML=risks.length?risks.map(x=>`<div class="risk-item">⚠ ${x}</div>`).join(''):'<div class="risk-item ok">✓ 基础字段、金额联动与施工项检查通过</div>';
  const fb=$('#feeBreakdown');
  if(fb){
    if(project.quoteTemplate==='split'&&project.items.length){
      const groups=feeBreakdown();
      fb.innerHTML='<h4>分项小计（按费用类型）</h4>'+FEE_ORDER.filter(g=>groups[g]>0||project.items.some(x=>feeGroup(x)===g)).map(g=>`<div><span>${g}</span><strong>${money(groups[g])}</strong></div>`).join('');
    }else fb.innerHTML='';
  }
  renderPrint();
}

const FEE_ORDER=['设备','线材','辅材','线路敷设','设备安装调试','平台软件','运维与租赁'];
const FEE_NOTES={'设备':'主机、前端、传输、显示、存储等设备','线材':'网线、光缆、电缆、HDMI线、跳线等','辅材':'支架、接头、桥架线管、标签螺栓等','线路敷设':'布线、穿管、桥架敷设、开槽土建等','设备安装调试':'设备安装、上机、调试联调、培训','平台软件':'平台授权、软件许可','运维与租赁':'巡检、专线、云服务及租赁'};
function feeGroup(x){
  const label=String(x.name||'');
  if(/安装施工费$|^施工综合费$/.test(label))return '设备安装调试';
  if(x.category==='运维与租赁'||/专线租赁|巡检维护|运维服务|管道租赁|云存储服务/.test(label))return '运维与租赁';
  if(/^(?:室外或室内光缆|光纤跳线|六类非屏蔽网线)$/.test(label))return '线材';
  if(/熔接|线路敷设|光缆敷设|网线敷设|布线费|穿线费|线管敷设|开挖恢复/.test(label))return '线路敷设';
  if(/设备安装|安装.*调试|摄像机安装|高空作业|升降车/.test(label))return '设备安装调试';
  if(/水晶头|终端盒|防水箱|设备箱|接线盒|立杆基础|防雷器/.test(label))return '辅材';
  if(/交换机|摄像机|录像机|光模块|光纤收发器|光纤配线架/.test(label)&&!/支架|配件|安装|电源线/.test(label))return '设备';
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
  project.items.forEach(x=>{const g=feeGroup(x);groups[g]=((Math.round(groups[g]*100)||0)+lineCents(x.qty,x.price))/100});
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
  project.items.forEach(x=>{idx++;rows+=`<tr><td>${idx}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.spec)}</td><td>${escapeHtml(x.unit)}</td><td class="num">${x.qty}</td><td class="num">${unitMoney(x.price)}</td><td class="num">${money(lineAmount(x))}</td></tr>`;});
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
    list.forEach(x=>{idx++;rows+=`<tr><td>${idx}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.spec)}</td><td>${escapeHtml(x.unit)}</td><td class="num">${x.qty}</td><td class="num">${unitMoney(x.price)}</td><td class="num">${money(lineAmount(x))}</td><td>${escapeHtml(x.note||'')}</td></tr>`;});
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
    ?'分项模板：报价单按「设备 / 线材 / 辅材 / 线路敷设 / 设备安装调试 / 平台软件 / 运维与租赁」分项计算并逐项小计，附预算汇总表——适合监控上百路、含网络信息点和无线 AP 的大项目，结构清晰便于审阅。'
    :'标准模板：明细连续排列，不作系统分节与分类小计，全单只有一个合价合计——小项目一页看清，与《模板一（小项目）》版式一致。';
}

function renderRecent(){
  $('#recentProjects').innerHTML=store.projects.filter(p=>p.id===project.id||!isBlankProject(p)).slice().sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5).map(p=>`<button class="project-link ${p.id===project.id?'active':''}" data-id="${p.id}">${escapeHtml(p.projectName||'未命名项目')}<small>${escapeHtml(p.customerName||'未填写客户')}</small></button>`).join('');
  $$('.project-link').forEach(b=>b.onclick=()=>switchProject(b.dataset.id));
}
function renderArchive(){
  const root=$('#archiveGrid'); if(!root)return;
  root.innerHTML=store.projects.slice().filter(p=>p.id===project.id||!isBlankProject(p)).sort((a,b)=>b.updatedAt-a.updatedAt).map(p=>{const total=compute(p).total;return `<article class="archive-card ${p.id===project.id?'current':''}" data-id="${p.id}"><div class="archive-meta"><span class="eyebrow">${new Date(p.updatedAt).toLocaleString('zh-CN')}</span>${p.id===project.id?'<span class="archive-current">当前项目</span>':''}</div><h3>${escapeHtml(p.projectName||'未命名项目')}</h3><p>${escapeHtml(p.customerName||'未填写客户')} · ${p.items.length} 项明细</p><div class="archive-total">${money(total)}</div><div class="archive-actions"><button class="archive-edit" data-edit-project="${p.id}" aria-label="修改${escapeHtml(p.projectName||'未命名项目')}">修改项目</button><button class="archive-delete" data-delete-project="${p.id}" aria-label="删除${escapeHtml(p.projectName||'未命名项目')}">删除</button></div></article>`}).join('');
  $$('.archive-card',root).forEach(x=>x.onclick=e=>{if(e.target.closest('button'))return;switchProject(x.dataset.id);showView('quote')});
  $$('[data-edit-project]',root).forEach(button=>button.onclick=e=>{e.stopPropagation();switchProject(button.dataset.editProject);showView('quote');toast('已打开项目，可直接修改')});
  $$('[data-delete-project]',root).forEach(button=>button.onclick=e=>{e.stopPropagation();deleteProject(button.dataset.deleteProject)});
}
function switchProject(id){const p=store.projects.find(x=>x.id===id);if(!p)return;project=p;store.activeId=id;bindProject();renderRecent();persist('已切换项目', false);}
function zhuhaiMarket(){return {region:'广东省珠海市',localOnly:true,scope:'按需求判断',months:0}}
function createEmptyProject(){return {...sampleProject(),market:zhuhaiMarket(),quoteNotes:'报价范围以本清单与双方确认的商务条款为准。现场工程量变化时另行确认。',id:crypto.randomUUID(),customerName:'',projectName:'新建弱电项目',quoteDate:localDayKey(),requirement:'',items:[],updatedAt:Date.now(),dayKey:localDayKey()}}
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
  const data=allProducts().filter(x=>(activeCategory==='全部'||x.category===activeCategory)&&(!q||`${x.name}${x.spec}${x.quoteName||''}${x.quoteSpec||''}${x.category}${x.source||''}`.toLowerCase().includes(q)));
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
function quoteProduct(p){
  if(p.origin!=='vendor')return p;
  return {...p,name:p.quoteName||p.category||'设备',spec:p.quoteSpec??p.name};
}
function addFromLibrary(id){
  const product=allProducts().find(p=>p.id===id);if(!product)return;const x=quoteProduct(product);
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
  if(/监控|摄像机|摄像头|枪机|球机/.test(text)){
    $('#egPlan').click();
    toast('已切换为本地监控测算，确认参数后再加入。');
    return;
  }
  const rules=[[/半球|室内摄像|摄像头/, 'cam-dome-4m'],[/筒式|枪机|室外摄像/, 'cam-bullet-4m'],[/录像机|存储/, 'nvr-8'],[/硬盘/, 'disk-4t'],[/支架/, 'bracket'],[/立杆/, 'pole-2m'],[/poe|交换机/i, 'poe-8'],[/网线|布线|线材|管材/, 'pipe'],[/门禁/, 'access'],[/磁力锁/, 'lock'],[/施工|安装|调试/, 'labor']];
  const ids=[];rules.forEach(([r,id])=>{if(r.test(text))ids.push(id)});if(/摄像|监控/.test(text)&&!ids.includes('bracket'))ids.push('bracket');if(/摄像|监控/.test(text)&&!ids.includes('labor'))ids.push('labor');
  const unique=[...new Set(ids)]; if(!unique.length){toast('暂未识别到标准设备，请从资料库添加');return;}
  const items=unique.map(id=>library.find(p=>p.id===id)).filter(Boolean).map(x=>({
    name:x.name,spec:'待确认',category:x.category,unit:x.unit,qty:0,price:0,cost:0,optional:true,source:'本地关键词候选'
  }));
  aiSuggestion={requestContext:quoteContext(),strategy:'rule-fallback',model:'本地规则',items,
    summary:'仅识别候选类别，未确定数量和型号。请勾选后在报价单补录，或从厂家库选用。'};
  openAiResult();
}

function selectedAttachments(){
  return attachments.filter(a=>project?.quoteAttachmentIds?.includes(a.id)&&!attachBad(a))
}
function quoteContext(){return JSON.stringify([project.id,project.projectName,project.requirement,project.market,project.taxMode,project.taxRate,project.quoteDate,selectedAttachments().map(a=>a.id).sort()])}
async function smartSplit(){
  const requestContext=quoteContext();
  // 有附件时即使没写需求也允许生成：清单与图纸本身就是需求来源
  if(!(project.requirement||'').trim() && !selectedAttachments().length){toast('请先输入项目需求描述，或上传清单/图纸');return;}
  const button=$('#smartSplit'),old=button.innerHTML;
  button.classList.add('loading-button');button.disabled=true;button.innerHTML='<span class="spinner"></span><span id="smartSplitTimer">正在确认服务状态…</span>';$('#saveState').textContent='● 正在确认本地服务状态…';
  try{await refreshHealth()}catch{}
  if(!serviceState.local){setAiRunStatus('error','连不上本地服务（127.0.0.1:4173）');toast('连不上本地服务：请确认「启动弱电报价工作台」窗口已打开（或双击启动脚本），然后刷新页面重试',8000);button.classList.remove('loading-button');button.disabled=false;button.innerHTML=old;$('#saveState').textContent='● 已自动保存';return}
  if(!serviceState.keyConfigured&&!selectedAttachments().some(a=>a.type==='list'&&a.items?.length)){toast('尚未配置 DeepSeek Key，已改用本地规则拆项');ruleSplit();button.classList.remove('loading-button');button.disabled=false;button.innerHTML=old;$('#saveState').textContent='● 已自动保存';return}
  const started=Date.now();
  const ticker=setInterval(()=>{const s=Math.round((Date.now()-started)/1000);const t=$('#smartSplitTimer');if(t)t.textContent=`AI分析中 ${s}s（大项目约需40–90秒）`;$('#saveState').textContent=`● DeepSeek 正在分析需求和知识库… ${s}s`},1000);
  setAiRunStatus('running','正在读取报价案例和厂家价格，并请求 DeepSeek，请不要关闭页面…');
  try{
    const timeout=new Promise((_,reject)=>setTimeout(()=>reject(new Error('AI分析超过180秒未返回，请重试；或先用「规则拆项」应急')),180000));
    const proposal=await Promise.race([apiFetch('/api/ai/quote',{method:'POST',body:JSON.stringify({requirement:project.requirement,market:project.market,projectName:project.projectName,customerName:project.customerName,items:project.items,attachmentIds:selectedAttachments().map(a=>a.id)})}),timeout]);
    if(requestContext!==quoteContext()){setAiRunStatus('warning','项目、需求或附件已变更，请重新拆项');return}
    // 历史成交只在本机匹配，绝不发送给在线模型，也不改写原表单价。
    if(proposal.items?.some(x=>!x.locked&&!(x.price>0)&&!x.invalidPrice)){
      try{
        const db=await apiFetch('/api/sales');
        if(requestContext!==quoteContext()){setAiRunStatus('warning','项目已变更，请重新拆项');return}
        const lookup=salesRefs(db,project);
        for(const x of proposal.items){
          if(x.locked||x.invalidPrice||x.price>0||x.laborOnly)continue;
          const hit=lookup(x);
          if(hit?.median>0)x.localRef={price:hit.median,count:hit.list.length,date:hit.list[0].date};
        }
      }catch{(proposal.risks??=[]).push('本机成交库未能读取，未使用历史成交价。')}
    }
    aiSuggestion={...proposal,requestContext};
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
  $('#aiRows').innerHTML=(result.items||[]).map((x,i)=>`<tr><td><input type="checkbox" class="ai-pick" data-row="${i}" ${x.optional||!(x.qty>0)||x.adopted?"":"checked"} aria-label="选择第${i+1}项"> ${i+1}</td><td><strong>${escapeHtml(x.name||'')}</strong>${x.reason?`<br><span class="category-mini">选型理由：${escapeHtml(x.reason)}</span>`:''}<br><span class="category-mini">${escapeHtml(x.category||'其他')}</span></td><td>${escapeHtml(x.spec||'')}</td><td>${escapeHtml(x.unit||'项')}</td><td>${Number(x.qty)||0}</td><td>${money(x.cost)}</td><td>${unitMoney(x.price)}${x.localRef?'<label class="ai-local"><input type="checkbox" data-local-price="'+i+'"> 采用历史中位价 '+money(x.localRef.price)+'<br>'+Number(x.localRef.count)+' 笔 · 最近 '+escapeHtml(x.localRef.date)+'</label>':''}</td><td>${escapeHtml(x.source||'AI建议')}</td></tr>`).join('')||'<tr><td colspan="8" class="empty-state">AI没有返回可用明细</td></tr>';
  $('#aiQuestions').innerHTML=(result.questions||[]).map(x=>`<div class="ai-note">• ${escapeHtml(x)}</div>`).join('')||'<div class="ai-note">暂无</div>';
  $('#aiRisks').innerHTML=(result.risks||[]).map(x=>`<div class="ai-note">• ${escapeHtml(x)}</div>`).join('')||'<div class="ai-note">暂无</div>';
  const matched=result.matchedCase?.name?`　匹配案例：${result.matchedCase.name}`:'';
  $('#aiSources').textContent=`拆解方式：${strategyName}　模型/引擎：${result.model||serviceState.model}${matched}　引用资料：${(result.sources||[]).join('、')||'暂无匹配资料'}`;
}

function applyAiItems(){
  const rows=aiSuggestion?.items||[];if(!rows.length){toast('没有可加入的AI明细');return;}
  if(aiSuggestion.requestContext!==quoteContext()){toast('项目、需求或附件已变化，请重新生成建议');return}
  const chosen=Array.from(document.querySelectorAll('#aiRows .ai-pick:checked'),el=>rows[+el.dataset.row]);
  if(!chosen.length){toast('请勾选要加入的项目');return}
  const key=x=>JSON.stringify([x.name,x.spec,x.unit].map(v=>String(v||'').normalize('NFKC').replace(/\s/g,'').toLowerCase()));
  const existing=new Set(project.items.map(key));
  const duplicates=chosen.filter(x=>existing.has(key(x))||x.adopted);
  if(duplicates.length&&!confirm(duplicates.length+' 项已加入过或与现有明细同名同规格，仍要追加吗？取消后可调整勾选。'))return;
  const useRef=x=>x.localRef&&!x.locked&&!x.invalidPrice&&!(x.price>0)&&document.querySelector('[data-local-price="'+rows.indexOf(x)+'"]')?.checked;
  const pending=chosen.filter(x=>!(x.price>0)&&!useRef(x)||!(x.qty>0));
  if(pending.length&&!confirm(pending.length+' 项数量或售价为零，暂不计入合计。仍加入以便补录吗？'))return;
  for(const x of chosen){
    const row=item(x.category||'其他',x.name||'待确认项目',x.spec||'',x.unit||'项',Number(x.qty)||0,Number(x.cost)||0,Number(x.price)||0,'');
    if(useRef(x)){row.price=x.localRef.price;row.source='历史成交中位价 · '+x.localRef.count+' 笔'}
    else row.source=x.source;
    row.aiReason=x.reason;project.items.push(row);x.adopted=true;
  }
  try{sessionStorage.setItem('weak-current-last-ai-result',JSON.stringify(aiSuggestion))}catch{}
  renderRows();renderSummary();renderPrint();persist('已加入AI建议');$('#aiDialog').close();showView('quote');toast(`已加入 ${chosen.length} 项AI建议，请复核`);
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

async function quoteWorkbook(p, totals) {
  const book = new ExcelJS.Workbook();
  book.calcProperties.fullCalcOnLoad = true;
  const split = p.quoteTemplate === 'split', inclusive = p.taxMode !== 'exclusive';
  const rate = Number(p.taxRate)||0;
  if (!Number.isFinite(rate) || rate < 0 || rate>100 || !Number.isFinite(totals.total)||Math.abs(totals.total)>=1e12) throw Error('请核对税率、数量和单价');
  const makeSheet = (name,widths,top,landscape) => {
    const sheet = book.addWorksheet(name,{
      views:[{state:'frozen',ySplit:top,showGridLines:false}],
      pageSetup:{orientation:landscape?'landscape':'portrait',paperSize:9,fitToPage:true,fitToWidth:1,fitToHeight:0,horizontalCentered:true,printTitlesRow:top+':'+top,
        margins:{left:.32,right:.32,top:.55,bottom:.55,header:.25,footer:.25}},
      headerFooter:{oddFooter:'&L'+String(p.projectName||'').slice(0,80).replaceAll('&','&&')+'&R第 &P 页 / 共 &N 页'}
    });
    sheet.columns=widths.map(width=>({width}));
    return sheet;
  };
  const s=makeSheet('报价单',split?[9,26,34,10,11,16,19,25]:[10,27,34,10,11,16,19],5,split);
  const n=s.columns.length;
  const calc=(formula,result)=>({formula,result});
  const text=v=>String(v??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'');
  const amount='#,##0.00;[Red](#,##0.00);0.00';
  function line(sheet,values,kind='body',height=24){
    const r=sheet.addRow(values),dark=['title','head','grand'].includes(kind);
    r.height=height;
    for(let i=1;i<=sheet.columns.length;i++){
      const cell=r.getCell(i), numeric=typeof cell.value==='number'||cell.formula;
      cell.font={name:'微软雅黑',size:kind==='title'?16:10,bold:kind!=='body',color:{argb:dark?'FFFFFFFF':'FF17365D'}};
      cell.alignment={vertical:'middle',horizontal:numeric?'right':dark?'center':'left',wrapText:true};
      cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:dark?'FF16365E':kind==='body'?'FFFFFFFF':'FFE2EFF9'}};
      const edge={style:'thin',color:{argb:'FFB6C7D9'}};
      cell.border={top:edge,left:edge,right:edge,bottom:edge};
    }
    return r;
  }
  function span(sheet,r,a,b){
    sheet.mergeCells(r.number,a,r.number,b);
    return r.getCell(a);
  }
  function banner(value,kind='body',height=26){
    return span(s,line(s,[value],kind,height),1,n);
  }
  function lines(value,width){
    return text(value).split(/\r?\n/).reduce((a,v)=>a+Math.max(1,Math.ceil([...v].reduce((z,c)=>z+(c.charCodeAt(0)>127?2:1),0)/width)),0);
  }
  banner(split?text(p.projectName||'弱电工程')+' · 分项报价表':'弱电工程预算报价表','title',38);
  banner(text(p.companyName)+'　联系人：'+text(p.contact),'body',30);
  for(const [a,b] of [['客户名称　'+text(p.customerName),'项目名称　'+text(p.projectName)],['报价日期　'+text(p.quoteDate),'有效期　'+text(p.validDays)+' 天']]){
    const r=line(s,[a,null,null,b],'meta',Math.min(400,Math.max(28,17*Math.max(lines(a,54),lines(b,47)))));
    span(s,r,1,3);span(s,r,4,n);
  }
  line(s,['序号','设备/项目名称','型号及规格','单位','数量','单价（元）','合价（元）',...(split?['备注']:[])],'head',30);
  let index=0;
  const sections=[];
  function itemRow(x){
    const k=s.rowCount+1,q=Number(x.qty||0),v=Number(x.price||0);
    if(!Number.isFinite(q*v))throw Error('第 '+(index+1)+' 项数量或单价无效');
    const r=line(s,[++index,text(x.name),text(x.spec),text(x.unit),q,v,calc('ROUND(E'+k+'*F'+k+',2)',lineAmount(x)),...(split?[text(x.note)]:[])],'body',
      Math.min(405,Math.max(26,18*Math.max(lines(x.name,21),lines(x.spec,28),split?lines(x.note,20):1))));
    for(const j of [1,4])r.getCell(j).alignment={horizontal:'center',vertical:'middle',wrapText:true};
    for(const j of [5,6])r.getCell(j).font={name:'微软雅黑',size:10,color:{argb:'FF175BB5'}};
    r.getCell(6).numFmt=Number.isInteger(v*100)?amount:'#,##0.00######';r.getCell(7).numFmt=amount;
  }
  function total(label,formula,value,kind='sum'){
    const r=line(s,[label],kind,28);
    span(s,r,1,6);
    const c=r.getCell(7);c.value=calc(formula,value);c.numFmt=amount;c.alignment={horizontal:'right',vertical:'middle'};
    return 'G'+r.number;
  }
  if(split){
    for(const group of FEE_ORDER){
      const items=p.items.filter(x=>feeGroup(x)===group);
      if(!items.length)continue;
      banner(cnNum(sections.length+1)+'、'+group+'（'+FEE_NOTES[group]+'）','meta');
      const first=s.rowCount+1;
      items.forEach(itemRow);
      const value=groupAmount(items);
      const ref=total('小计 · '+group,'SUM(G'+first+':G'+s.rowCount+')',value);
      sections.push({group,value,ref});
    }
    if(index!==p.items.length)throw Error('发现未分类明细，请检查费用分类');
  }else p.items.forEach(itemRow);
  const expr=!index?'0':split?sections.map(x=>x.ref).join('+'):'SUM(G6:G'+s.rowCount+')';
  const base=total(inclusive?'含税合计（'+text(p.invoiceType)+'）':'税前合计',expr,totals.base,inclusive?'grand':'sum');
  const tax=total((inclusive?'其中税额（已含 ':'税额（另加 ')+rate+'%）','ROUND('+base+'*'+rate+'/'+(inclusive?100+rate:100)+',2)',totals.tax);
  const grand=inclusive?base:total('价税合计（'+text(p.invoiceType)+'）','ROUND('+base+'+'+tax+',2)',totals.total,'grand');
  const upper='人民币（大写）：'+cnUpperMoney(totals.total);
  banner(calc('IF(ROUND('+grand+',2)='+Number(totals.total.toFixed(2))+',"'+upper+'","金额已修改，请重新核对大写金额")',upper),'meta');
  banner('报价说明','meta');
  for(const note of text(p.quoteNotes).split(/\r?\n/).filter(Boolean))banner(note,'body',Math.min(405,Math.max(24,18*lines(note,100))));
  for(const [a,b] of [['客户确认（签字/盖章）：','报价单位：'+text(p.companyName)],['确认日期：　　 年　 月　 日','经办人：'+text(p.contact)]]){
    const r=line(s,[a,null,null,b],'body',36);span(s,r,1,3);span(s,r,4,n);
  }
  if(split){
    const t=makeSheet('预算汇总',[23,21,14,49],2,false);
    span(t,line(t,['预算汇总表'],'title',36),1,4);
    line(t,['费用分类','金额（元）','占比','说明'],'head');
    const end=3+sections.length;
    for(const {group,value,ref} of sections){
      const k=t.rowCount+1;
      const r=line(t,[group,calc("'报价单'!"+ref,value),calc('IF(B$'+end+'=0,0,B'+k+'/B$'+end+')',totals.base?value/totals.base:0),FEE_NOTES[group]],'body',38);
      r.getCell(2).numFmt=amount;r.getCell(3).numFmt='0.0%';
    }
    const r=line(t,['合计',calc("'报价单'!"+base,totals.base),calc('IF(B'+end+'=0,0,1)',totals.base?1:0),inclusive?'含税合计':'税前合计'],'sum');
    r.getCell(2).numFmt=amount;r.getCell(3).numFmt='0.0%';
    if(!inclusive)for(const [name,ref,value] of [['税额',tax,totals.tax],['价税合计',grand,totals.total]])line(t,[name,calc("'报价单'!"+ref,value)],'sum').getCell(2).numFmt=amount;
  }
  return book.xlsx.writeBuffer();
}

async function exportExcel(){
  const urgent=quoteChecks(project.items,project.requirement,project.market).filter(x=>['金额','重复'].includes(x.group));
  if(urgent.length&&!confirm('导出前请复核以下项目\n'+urgent.slice(0,5).map(x=>(x.rows.length?'第 '+x.rows.slice(0,8).join('、')+' 行 ':'')+x.message).join('\n')+'\n仍要导出 Excel 吗？'))return;
  const buttons=[$('#exportExcel'),$('#dialogExcel')];
  buttons.forEach(b=>b.disabled=true);
  try{
    const name=[project.customerName||'客户',project.projectName||'弱电项目',project.quoteTemplate==='split'?'分项报价单':'报价单'].map(v=>String(v).replace(/[<>:"/\\|?*\x00-\x1F]/g,'_').slice(0,55)).join('-')+'.xlsx';
    const bytes=await quoteWorkbook(project,compute());
    const url=URL.createObjectURL(new Blob([bytes],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
    const a=document.createElement('a');
    a.href=url;a.download=name;document.body.append(a);a.click();a.remove();
    setTimeout(()=>URL.revokeObjectURL(url),60000);
    toast('已生成 Excel 报价单（.xlsx）');
  }catch(err){toast('Excel 导出失败：'+err.message,5500)}
  finally{buttons.forEach(b=>b.disabled=false)}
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
  const staleTip = '<div class="attach-stale">仅勾选的附件参与当前项目 AI 拆项。旧附件可重新勾选，无需删除。</div>';
  list.innerHTML = staleTip + attachments.map((a) => {
    const bad = attachBad(a);
    const ico = bad ? 'bad' : (a.type === 'list' ? 'list' : 'drawing');
    const label = bad ? '!' : (ATTACH_LABEL[a.type] || '附件');
    return `<div class="attach-card" data-id="${a.id}">
      <label><input type="checkbox" class="quote-attach" ${bad?'disabled':project?.quoteAttachmentIds?.includes(a.id)?'checked':''}> 参与</label>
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
  const owner = project;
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
      if(data.attachment?.id&&owner&&!attachBad(data.attachment)){
        owner.quoteAttachmentIds=[...new Set([...(owner.quoteAttachmentIds||[]),data.attachment.id])];
        if(owner===project)persist();
      }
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
$('#attachList').onchange=e=>{
  if(!e.target.matches('.quote-attach')||!project)return;
  const id=e.target.closest('.attach-card').dataset.id;
  const ids=new Set(project.quoteAttachmentIds||[]);
  if(e.target.checked)ids.add(id);else ids.delete(id);
  project.quoteAttachmentIds=[...ids];persist();
};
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
  if(isBlankProject(project)&&!project.market)project.market=zhuhaiMarket();
  store.activeId = project.id;
  try{ aiSuggestion=JSON.parse(sessionStorage.getItem('weak-current-last-ai-result')||'null') }catch{}
  if(aiSuggestion) setAiRunStatus('success',`上次AI拆解结果：${aiSuggestion.items?.length||0} 项`);
  bindProject(); updateTemplateHint(); renderRecent(); renderArchive(); renderLibrary('#libraryPageGrid');
  persist(); refreshHealth(); refreshKnowledge(); loadProductCatalog();
  if(dailyResetInfo){ setTimeout(()=>toast(`新的一天，已换用空白报价单；此前 ${dailyResetInfo.archived} 个报价项目仍保存在「项目归档」`),700) }
}
boot();
window.desktopBridge?.getPaths().then(paths=>{const el=$('#workDataPath');if(el)el.textContent=`工作数据位置：${paths.workRoot}`}).catch(()=>{});

;function surveillance(o){
  const {points,days,mbps,hours,reserve,disk,bays,channels,ports,watts,budget,length,waste,box,rack,raid,bandwidth}=o;
  const rows=[],notes=[];
  const add=(category,name,spec,unit,qty)=>rows.push({category,name,spec,unit,qty,cost:0,price:0});
  const net=points*days*mbps*hours*.00045,per=net/points*(1+reserve/100);
  const peak=+o.peak||mbps,limit=+o.portLimit||0,longest=+o.longest||length;
  if(peak<mbps)throw Error('峰值码率不能低于平均码率。');
  if(longest<length)throw Error('最长永久链路不能短于平均线长。');
  if(limit&&watts>limit)throw Error('单点最大功耗超过单口可供终端功率，请改选供电设备或核实独立供电。');
  if(!limit)notes.push('尚未核实单口可用功率，请按终端最大功耗、交换机供电等级和线损复核。');
  notes.push('按国内在售型号及实际功能模式核对录像机输入带宽，输出带宽不能代替接入指标。');
  if(!o.peak)notes.push('峰值未填，暂按平均码率估算接入带宽，变码率场景请复核峰值。');
  notes.push('总视频峰值约 '+(points*peak).toFixed(1)+' Mbps，按每路 '+peak+' Mbps 校核录像机接入，未含其他业务流量。');
  const usable=bays-raid;
  const capacity=Math.min(channels,Math.floor(bandwidth/peak+1e-10),Math.floor(usable*disk/per+1e-10));
  if(capacity<1||raid&&bays<3)throw Error('当前录像机带宽、盘位或单盘容量不足，请调整参数');
  const nvrs=Math.ceil(points/capacity);
  const packs=Array.from({length:nvrs},(_,i)=>Math.floor(points/nvrs)+(i<points%nvrs?1:0));
  const disks=packs.map(q=>Math.max(raid?3:1,Math.ceil(q*per/disk-1e-10)+raid));
  const used=Math.min(ports,Math.floor(budget/(watts*1.3)+1e-10));
  if(!used)throw Error('交换机供电预算不足');
  const switches=Math.ceil(points/used);
  if(Math.min(points,used)*peak>=1000)notes.push('接入交换机视频峰值达到或超过千兆，请复核上联速率、分流和协议开销。');
  const extra=(o.workSlack||0)+(o.endSlack||0);
  const run=Number((length+extra).toFixed(3)),installed=Number((points*run).toFixed(3));
  const meters=Math.ceil(installed*(1+waste/100)-1e-8);
  const fullBoxes=Math.ceil(meters/box),cutBoxes=run<=box?Math.ceil(points/Math.floor(box/run)):0;
  const boxes=Math.max(fullBoxes,cutBoxes);
  if(o.longest&&longest<run)throw Error('最长永久链路不能短于平均路由加两端预留。');
  if(run>box)notes.push('单箱长度短于平均线长，请复核整段敷设及供货规格。');
  else{
    if(cutBoxes>fullBoxes)notes.push('按采购米数需 '+fullBoxes+' 箱，按等长整段裁线需 '+cutBoxes+' 箱，暂取较大值。请按实际分段复核。');
  }
  const core=switches+nvrs,coreCount=core<=1?0:Math.ceil((core-1)/22);
  const space=switches+coreCount+nvrs*2+2;
  const racks=Math.ceil(space/Math.floor(rack*.8));
  notes.push('接入交换机每台可带 '+used+' 点，按 '+ports+' 个接入口和 '+budget+' W 供电预算取较小值，预留 30% 功率，另需独立上联口。',
    '连续录像按 '+hours+' 小时/天估算，净容量 '+net.toFixed(3)+' TB，加 '+reserve+'% 后 '+(points*per).toFixed(3)+' TB。每台录像机最多接 '+capacity+' 路。',
    '每台分配 '+Math.min(...packs)+'–'+Math.max(...packs)+' 路、'+Math.min(...disks)+'–'+Math.max(...disks)+' 块盘。'+(raid?'RAID5 每台至少 3 盘，需确认设备支持。':'未配置阵列冗余。'),
    '网线敷设 '+points+' ×（路由 '+length+' + 两端预留 '+Number(extra.toFixed(2))+'）= '+installed+' 米。采购加 '+waste+'% 损耗后约 '+meters+' 米，按 '+boxes+' 箱备料。机柜按交换机 1U、录像机 2U、配套共 2U、预留 20% 空间估算，需核实分布及设备尺寸。');
  if(Math.max(longest,run)>90)notes.push('最长永久链路超过 90 米，请按现场分区核查光纤上联、供电与传输距离。');
  if(coreCount>1||racks>1)notes.push('多柜或多汇聚的数量为集中布置估算，需按机房、楼层和上联拓扑复核。');
  if(o.poles>points)notes.push('新建立杆数多于点位，请核对是否含备用杆。');
  if(o.links&&!o.fiberLength)throw Error('请填写每条光缆的平均路由长度。');
  if(o.fiberLength&&!o.links)throw Error('请填写光纤链路数。');
  add('视频监控','网络摄像机','PoE · 单路 '+mbps+' Mbps · 功耗 '+watts+' W','台',points);
  add('网络设备','PoE 接入交换机',ports+' 口 · '+budget+' W · '+(Math.min(points,used)*peak>=1000?'上联速率待核':'独立千兆上联'),'台',switches);
  if(coreCount)add('网络设备','汇聚交换机','24 口 · 上联速率及接口待核','台',coreCount);
  add('存储与管理','网络硬盘录像机 NVR',channels+' 路 · '+bays+' 盘位 · 接入 '+bandwidth+' Mbps'+(raid?' · RAID5':''),'台',nvrs);
  add('存储与管理','监控级硬盘',disk+' TB','块',disks.reduce((a,b)=>a+b,0));
  add('综合布线','六类非屏蔽网线',box+' 米/箱','箱',boxes);
  add('施工配套','网络机柜',rack+'U','台',racks);
  add('施工配套','机柜 PDU','规格按负载复核','个',racks);
  add('施工配套','摄像机支架','每点 1 个，按安装方式调整','个',points);
  add('施工配套','六类水晶头','两端端接，含 '+waste+'% 备件','个',Math.ceil(points*2*(1+waste/100)-1e-8));
  add('施工配套','标签、扎带及紧固件','按点位配套','套',points);
  add('施工服务','监控安装、布线及调试','按点位计取','点',points);
  function option(...args){add(...args);rows.at(-1).optional=true}
  if(o.poles)option('施工配套','监控立杆及基础','含基础与预埋件，规格待现场核定','套',o.poles);
  if(o.boxes)option('施工配套','室外设备箱','按节点计取，核对取电、防水及箱内配置','套',o.boxes);
  if(o.poles||o.boxes)notes.push('室外工程请单独核对取电、防雷接地、开挖恢复与登高费用。');
  if(o.links){
    const n=o.links;
    const fiberInstalled=Number((n*(o.fiberLength+(o.fiberSlack||0))).toFixed(3));
    const purchase=Math.ceil(fiberInstalled*(1+waste/100)-1e-8);
    notes.push('光缆敷设 '+fiberInstalled+' 米，采购约 '+purchase+' 米。采购损耗不重复计入敷设人工。');
    option('综合布线','室外或室内光缆','芯数与敷设环境待核，含 '+waste+'% 采购余量','米',purchase);
    option('网络设备','光模块','每条两端各 1 只，核对接口、速率及距离','只',2*n);
    option('综合布线','光纤跳线','双芯，每端 1 条','条',2*n);
    option('施工服务','光纤熔接','每条 2 芯 × 2 端，不含备用芯','芯',4*n);
    notes.push('按独立双芯链路、两端可插光模块估算。共缆、单纤、预端接或收发器方案需调整，核对终端盒及尾纤是否已含。光缆按上联另计，不抵扣前端网线。');
  }
  if(o.lift)option('施工服务','高空作业升降车','核实进退场和台班是否已含','台班',o.lift);
  return {rows,notes,net,disks,packs,used,installed,meters,boxes}
}
function salesRefs(db,p){
  // 仅合并明确的珠海行政区写法，保留海岛与横琴独立口径。
  function regionKey(value){
    const v=String(value||'').normalize('NFKC').replace(/\s+/g,'');
    const area=v.replace(/^广东省?/,'').replace(/^珠海市?/,'');
    if(/^(?:广东省?)?珠海市?$/.test(v)||/^(?:香洲|斗门|金湾)区?$/.test(area)||
        (/珠海/.test(v)&&/^(?:高新区|高栏港区)$/.test(area)))return '珠海市';
    if(/^(?:横琴|横琴新区|横琴粤澳深度合作区)$/.test(area))return '横琴';
    if(/^(?:万山各岛|万山区|万山群岛|万山海洋开发试验区|大万山岛|东澳岛|桂山岛|外伶仃岛|担杆岛)$/.test(area))return '万山各岛';
    return v;
  }
  const region=regionKey(p.market?.region);
  const cutoff=p.market?.recentDays&&p.quoteDate?Date.parse(p.quoteDate)-p.market.recentDays*86400000:null;
  const index=new Map();
  const key=x=>JSON.stringify([x.name,x.spec,x.unit].map(t=>String(t||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()));
  for(const d of db.deals){
    if(p.market?.localOnly&&(!region||regionKey(d.region)!==region))continue;
    if(cutoff!=null&&!(Date.parse(d.date)>=cutoff))continue;
    if(d.mode!==p.taxMode||+d.rate!==+p.taxRate||d.projectId===p.id||p.quoteDate&&d.date>p.quoteDate)continue;
    const grouped=new Map();
    for(const x of d.items){
      const k=key(x),v=grouped.get(k)||{amount:0,qty:0};
      v.qty+=x.qty;v.amount+=x.qty*x.price;grouped.set(k,v)
    }
    for(const [k,v] of grouped){
      if(!index.has(k))index.set(k,[]);
      index.get(k).push({title:d.title,region:d.region,date:d.date,price:v.amount/v.qty,qty:v.qty})
    }
  }
  return x=>{
    const list=index.get(key(x));
    if(!list?.length)return null;
    const sorted=list.map(v=>v.price).sort((a,b)=>a-b),n=sorted.length;
    const middle=(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])*50;
    const median=Math.round(middle+Math.abs(middle)*Number.EPSILON*2)/100;
    return {median,min:sorted[0],max:sorted[n-1],list:list.slice().sort((a,b)=>b.date.localeCompare(a.date))}
  };
}


;(()=>{
const dialog=$('#engineering'),body=$('#engineBody'),esc=escapeHtml;
let db={deals:[]};
const btn=(id,t)=>'<button class="btn primary" id="'+id+'">'+t+'</button>';
const table=(heads,rows)=>'<div class="eg-scroll"><table><thead><tr>'+heads.map(t=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';
const check=(i,on=true)=>'<input class="egpick" type="checkbox" value="'+i+'" '+(on?'checked':'')+'>';
const chosen=()=>$$('.egpick:checked',body).map(e=>+e.value);
function display(title,html){
  $('#engineTitle').textContent=title;body.innerHTML=html;$('#engineError').textContent='';
  if(!dialog.open)dialog.showModal();dialog.scrollTop=0;
}
function safe(fn){return async e=>{try{$('#engineError').textContent='';await fn(e)}catch(err){$('#engineError').textContent=err.message;$('#engineError').scrollIntoView({block:'nearest'})}}}
const spec=x=>'<b>'+esc(x.name)+'</b><small>'+esc(x.spec||'未填规格')+'</small>';
function hint(ref){
  if(!ref)return '暂无同规格成交';
  return '<details><summary>'+money(ref.median)+' · '+ref.list.length+' 笔</summary>区间 '+money(ref.min)+' 至 '+money(ref.max)+ref.list.map(v=>'<small>'+esc(v.date+' '+(v.region||'地区未填')+' '+v.title)+' · '+v.qty+' × '+money(v.price)+'</small>').join('')+'</details>';
}
const fields=[
['points','监控点位',32,1,10000],['mbps','平均码率 Mbps',4,.1,500],['days','保存天数',30,1,3650],['hours','每天录像小时',24,.1,24],
['reserve','存储余量 %',20,0,100],['disk','单盘容量 TB',8,.1,100],['bays','每台盘位',8,1,128],['channels','每台录像通道',32,1,1024],['bandwidth','录像机输入 Mbps',256,1,100000],
['ports','PoE 接入口数',24,1,96],['watts','单点最大功耗 W',10,.1,300],['budget','每台 PoE 预算 W',300,1,5000],
['length','每点平均路由 m',60,.1,500],['waste','线材损耗 %',10,0,100],['box','每箱网线 m',305,1,1000],['rack','机柜高度 U',22,4,60]];
const extraFields=[
 ['workSlack','每根工作区预留 m',0,0,50,.1],['endSlack','每根机房端预留 m',0,0,100,.1],['fiberSlack','每条光缆两端共预留 m',0,0,200,.1],
 ['peak','峰值码率 Mbps',0,0,1000,.1],['longest','最长永久链路 m',0,0,2000,.1],['portLimit','单口终端可用 W',0,0,300,.1],
 ['poles','新建立杆数',0,0,10000],['boxes','室外设备箱数',0,0,10000],['lift','升降车台班',0,0,3650,.5],
 ['links','双芯光上联条数',0,0,10000],['fiberLength','每条平均路由 m',0,0,100000,.1]];
function plan(){
  const saved=project.monitorParams||{},req=(project.requirement||'').normalize('NFKC');
  const scope=quoteChecks.resolveScope(req,project.market);
  const match=[...req.matchAll(/(\d+)\s*(?:(?:路|台|个|只)\s*(?:监控|摄像机|摄像头|点位|枪机|球机)|点位|个?监控点)/g)];
  const defaults={points:match.length===1?+match[0][1]:undefined,days:+req.match(/(?:保存|存储|保留)\s*(\d+)\s*天/)?.[1]||undefined,mbps:+req.match(/(?:码率|每路)\s*(\d+(?:\.\d+)?)\s*Mbps/i)?.[1]||undefined};
  display('监控智能配单','<p>按集中机房、每点一台 PoE 摄像机估算。请核对预填参数，已有项目参数优先。</p><form id="egForm"><div class="eg-fields">'+[...fields,...extraFields].map(([k,t,v,min,max,step])=>
    (k==='workSlack'?'</div><details class="eg-options"><summary>现场补充 · 线缆预留、峰值、室外施工与光纤</summary><p>已含预留时请填 0。按广东 2018 安装定额，普通双绞线工作区宜预留 0.2 m，另一端按电信间 0.5–2 m、设备间 3–5 m 或入柜宽加高择一，设计要求优先。<a target="_blank" rel="noopener" href="https://www.gd.gov.cn/attachment/0/381/381861/2721956.pdf#page=79">查看依据</a></p><p>补充工程默认不勾选，已含在综合单价内的项目请勿重复加入。</p><div class="eg-fields">':'')+'<label>'+t+'<input required type="number" name="'+k+'" min="'+min+'" max="'+max+'" step="'+(step||(min===.1?.1:1))+'" value="'+esc(saved[k]??defaults[k]??v)+'"></label>').join('')+'</div></details><div class="eg-line"><label><input name="raid" type="checkbox" '+(saved.raid?'checked':'')+'> 每台独立 RAID5</label><button class="btn primary">重新计算</button></div></form><div id="egResult"></div>');
  const form=$('#egForm'),out=$('#egResult');
  form.oninput=()=>out.innerHTML='<p>参数已变化，请重新计算。</p>';
  form.onsubmit=safe(e=>{
    e.preventDefault();const o=Object.fromEntries([...fields,...extraFields].map(([k])=>[k,+form.elements.namedItem(k).value]));o.raid=+form.elements.raid.checked;
    const {rows,notes}=surveillance(o),refs=salesRefs(db,project);
    const prices=rows.map(x=>refs(x));
    if(scope==='运维服务')notes.push('运维项目默认不选新建设备，请仅勾选需更换或新增的部分。');
    if(scope==='仅供货')notes.push('仅供货项目默认不选施工服务。');
    const preselect=x=>!x.optional&&scope!=='运维服务'&&!(scope==='仅供货'&&x.category==='施工服务')
      &&!project.items.some(a=>a.name===x.name||a.name==='施工综合费'&&x.category==='施工服务');
    out.innerHTML='<div class="eg-info">'+notes.map(t=>'<p>'+esc(t)+'</p>').join('')+'</div><p>只加入勾选行。已有同名设备默认不选，成交中位价需主动采用。未定价行按 0 元加入。</p>'+
      table(['选择','设备及规格','数量','历史中位价','采用参考价'],rows.map((x,i)=>'<tr><td>'+check(i,preselect(x))+'</td><td>'+(x.optional?'<small>选配 · 请核实承包范围</small>':'')+spec(x)+'</td><td>'+x.qty+' '+x.unit+'</td><td>'+hint(prices[i])+'</td><td>'+(prices[i]?'<input type="checkbox" id="egPrice'+i+'">':'—')+'</td></tr>'))+
      '<div class="eg-line">'+btn('egAdd','加入勾选项')+'</div>';
    $('#egAdd').onclick=safe(()=>{
      const sel=chosen();if(!sel.length)throw Error('请先选择设备。');
      if(sel.some(i=>project.items.some(a=>a.name===rows[i].name))&&!confirm('已有同名明细，确认继续追加？'))return;
      for(const i of sel){
        const x=rows[i],price=$('#egPrice'+i)?.checked?prices[i].median:0;
        project.items.push({...x,id:crypto.randomUUID(),note:'',fromPlanner:true,price,source:price?'历史成交中位价':'监控配单 · 待询价'})
      }
      project.monitorParams=o;finish('已加入 '+sel.length+' 项，请核对成本与售价');
    });
  });
  form.requestSubmit()
}
function finish(msg){renderRows();renderSummary();renderPrint();persist(msg);dialog.close();toast(msg)}
async function save(data){
  db=await apiFetch('/api/sales',{method:'POST',body:JSON.stringify({...data,version:db.version})});historyPanel()
}
function historyPanel(){
  const ref=salesRefs(db,project),hits=project.items.map((x,i)=>({x,i,r:ref(x)})).filter(x=>x.r);
  display('历史成交价','<div class="eg-line"><select id="egProject">'+store.projects.map((p,i)=>'<option value="'+i+'" '+(p.id===project.id?'selected':'')+'>'+esc(p.projectName)+' · '+esc(p.quoteDate)+' · '+p.items.length+' 项</option>').join('')+'</select>'+btn('egRecord','确认项目成交')+btn('egUpload','导入成交 Excel')+'<input type="file" hidden id="egFile" accept=".xls,.xlsx"></div>'+
  '<p class="eg-info">'+esc(project.market?.localOnly?'仅参考同地区成交 · '+project.market.region:'全部地区成交参与参考，可在「项目地区与计价」限定范围。')+(project.market?.recentDays?' · 报价日前 '+Number(project.market.recentDays)+' 天内':'')+'</p><h3>当前报价 · '+hits.length+' 项可参考</h3><p>匹配同名、同规格、同单位及相同计税方式和税率的成交记录，排除本项目及报价日期之后的成交。每笔先按数量加权，再取各笔中位价。点击金额查看来源。</p>'+
  (hits.length?table(['选择','明细','现单价','历史中位价 / 来源','调整'],hits.map(({x,r},i)=>'<tr><td>'+check(i,false)+'</td><td>'+spec(x)+'</td><td>'+money(x.price)+'</td><td>'+hint(r)+'</td><td>'+money(r.median-x.price)+'</td></tr>'))+btn('egUse','采用所选中位价'):'<p class="eg-info">暂无匹配。可以先导入已成交清单，或确认历史项目成交。</p>')+
  '<h3>已确认成交 · '+db.deals.length+' 笔</h3>'+db.deals.map((d,i)=>'<details><summary>'+esc(d.date+'　'+(d.region||'地区未填')+'　'+d.title)+' · '+d.items.length+' 项 · '+(d.mode==='inclusive'?'含税':'未税')+d.rate+'%</summary>'+table(['设备','数量','成交价'],d.items.map(x=>'<tr><td>'+spec(x)+'</td><td>'+x.qty+esc(x.unit)+'</td><td>'+money(x.price)+'</td></tr>'))+'<button class="btn ghost" data-region="'+i+'">修改地区</button> <button class="btn ghost" data-drop="'+i+'">移除成交记录</button></details>').join(''));
  $$('[data-region]',body).forEach(b=>b.onclick=safe(()=>{
    const deal=db.deals[+b.dataset.region];
    display('修改成交地区','<p>'+esc(deal.title)+'</p><label>成交地区 <input list="zhAreas" id="saleArea" maxlength="40" value="'+esc(deal.region||'')+'"></label> '+btn('areaSave','保存地区')+' '+btn('areaBack','返回'));
    $('#areaSave').onclick=safe(()=>save({editRegion:deal.id,region:$('#saleArea').value.trim()}));
    $('#areaBack').onclick=historyPanel;
  }));
  $('#egRecord').onclick=safe(()=>{const p=store.projects[+$('#egProject').value];preview(p.items,p.projectName,p)});
  $('#egUpload').onclick=()=>$('#egFile').click();
  $('#egFile').onchange=safe(async e=>{
    const file=e.target.files[0];if(!file)return;
    e.target.value='';
    const res=await apiFetch('/api/sales/preview',{method:'POST',headers:{'Content-Type':'application/octet-stream'},body:file});
    preview(res.items,file.name,null,res.warnings)
  });
  $$('[data-drop]',body).forEach(b=>b.onclick=safe(()=>{if(confirm('从统计中移除此笔成交？原项目和原文件保留。'))return save({remove:db.deals[+b.dataset.drop].id})}));
  if(hits.length)$('#egUse').onclick=safe(()=>{
    const selection=chosen();if(!selection.length)throw Error('请勾选明细');
    if(!confirm('更新 '+selection.length+' 项报价单价，成本保持原值。确定采用？'))return;
    for(const i of selection){const {x,r}=hits[i];x.price=r.median;x.source='历史成交中位价 · '+r.list.length+' 笔'}
    finish('已应用历史成交价')
  });
}
function preview(items,title,p,warnings=[]){
  if(!items.length)throw Error('该项目没有明细');
  display('确认实际成交明细','<p>请按最终成交价修正单价，取消未成交行。Excel 需包含名称、单位、数量和单价。仅在本机保存。</p>'+
  '<div class="eg-fields"><label>成交地区<input id="egRegion" maxlength="40" value="'+esc(p?.market?.region||'')+'" placeholder="如 珠海市" list="zhAreas"></label><label>成交单名称<input id="egName" value="'+esc(title)+'"></label><label>实际成交日期<input id="egDate" type="date" max="'+localDayKey()+'" value=""></label><label>单价口径<select id="egMode"><option value="">请选择</option><option value="inclusive">含税</option><option value="exclusive">未税</option></select></label><label>税率 %<input type="number" id="egTax" min="0" max="100" step="0.1" value="'+esc(p?.taxRate??'')+'"></label></div>'+
  (warnings.length?'<p>有 '+warnings.length+' 条导入提示。'+esc(warnings.slice(0,5).join('；'))+'</p>':'')+
  table(['收录','设备及规格','数量','来源','实际成交单价'],items.map((x,i)=>'<tr><td>'+check(i,x.price>0&&x.qty>0)+'</td><td>'+spec(x)+'</td><td>'+esc(x.qty)+esc(x.unit)+'</td><td>'+esc(x.sheet?x.sheet+' · '+x.header:'项目档案')+'</td><td><input type="number" min="0" step="any" id="egValue'+i+'" value="'+esc(x.price)+'"></td></tr>'))+
  '<div class="eg-line">'+btn('egReturn','返回')+btn('egSave','确认已成交并收录')+'</div>');
  $('#egMode').value=p?.taxMode||'';$('#egReturn').onclick=historyPanel;
  $('#egSave').onclick=safe(async()=>{
    const date=$('#egDate').value,mode=$('#egMode').value;
    if(!date||date>localDayKey()||!mode||!$('#egTax').value||!$('#egTax').checkValidity())throw Error('请填写实际成交日期、计税方式和税率');
    const rows=chosen().map(i=>{
      const {name,spec,unit,qty,header}=items[i];
      if(header&&(/未税|不含税/.test(header)?mode!=='exclusive':/含税/.test(header)&&mode!=='inclusive'))throw Error('原表单价列与计税方式不符');
      return {name,spec,unit,qty:+qty,price:+$('#egValue'+i).value}
    });
    if(!rows.length)throw Error('请勾选实际成交行');
    await save({date,mode,region:$('#egRegion').value.trim(),title:$('#egName').value,rate:+$('#egTax').value,items:rows,projectId:p?.id});toast('已收录 '+rows.length+' 项成交价格')
  })
}
function laborEstimate(d){
  const labor=lineCents(d.crew*d.days,d.daily),other=lineCents(1,d.travel)+lineCents(1,d.lift)+lineCents(1,d.misc);
  const cost=other+labor;
  if(!(cost>0)||!Number.isSafeInteger(cost)||!(d.margin>=0&&d.margin<100)||!(d.points>0))return null;
  const unit=Math.ceil(cost*100/((100-d.margin)*d.points)-1e-8);
  if(!Number.isSafeInteger(unit*d.points))return null;
  return {labor:labor/100,cost:cost/100,unit:unit/100,total:unit*d.points/100,profit:(unit*d.points-cost)/100};
}
function laborPanel(){
  const old=project.laborDraft||{},base=project.monitorParams?.points;
  const fields=[['crew','施工人数',1,1,1,10000],['days','每人天数',1,0,.01,10000],['daily','每人工日成本（元）','',0,.01,1000000],
    ['travel','交通、船运与搬运（元）',0,0,.01],['lift','登高与设备租赁（元）',0,0,.01],['misc','其他成本（元）',0,0,.01],
    ['margin','目标毛利率（%）',0,0,.01,99.99],['points','计价点数',base||1,1,1,1000000]];
  const basis=project.taxMode==='exclusive'?'未税，另加税':'含税';
  display('施工成本测算','<p>按本项目的实际工日成本试算。报价口径为 <b>'+basis+'</b>，成本请按相同口径输入。运输、升降车等如已单独计价，在这里填 0。</p>'+
    '<form id="laborForm"><div class="eg-fields">'+fields.map(([k,t,v,min,step,max])=>'<label>'+t+'<input name="'+k+'" type="number" min="'+min+'" max="'+(max||100000000)+'" step="'+step+'" required value="'+esc(old[k]??v)+'"></label>').join('')+'</div>'+
    '<p class="eg-info" id="laborResult"></p><p>目标售价按成本 ÷（1 − 目标毛利率）计算，每点向上取整到分。加入报价时按一项计取，保留总成本。内部测算参数不写入客户报价。</p>'+
    '<div class="eg-line"><button class="btn ghost" value="save">保存测算</button><button class="btn primary" id="addLabor" value="add">加入施工综合费</button></div></form>');
  const form=$('#laborForm');
  const data=()=>Object.fromEntries(fields.map(([k])=>[k,form.elements.namedItem(k).valueAsNumber]));
  form.oninput=()=>{
    const current=data(),r=laborEstimate(current);
    $('#laborResult').textContent=form.matches(':valid')&&r?
      '人工 '+money(r.labor)+'　总成本 '+money(r.cost)+'　每点 '+money(r.unit)+'　建议合价 '+money(r.total)+'　预计毛利 '+money(r.profit):
      '请输入实际成本和有效的点数、毛利率。未填写的成本不作估计。';
  };
  form.oninput();
  form.onsubmit=safe(e=>{
    e.preventDefault();
    const d=data(),r=laborEstimate(d);
    if(!r)throw Error('请核对工日、费用与目标毛利率。');
    const add=e.submitter?.value==='add';
    if(add){
      const overlap=project.items.filter(x=>/施工服务|施工费|调试|布线费|敷设费|升降车|安装费|运输费/.test(x.category+' '+x.name));
      if((overlap.length||quoteChecks.resolveScope(project.requirement,project.market)==='仅供货')&&!confirm('当前为仅供货或已有施工相关项目。请核对是否重复，确认追加施工综合费？'))return;
      project.items.push({...item('施工服务','施工综合费',d.points+' 点，按项计取','项',1,r.cost,r.total),source:'施工成本测算'});
    }
    project.laborDraft=d;
    finish(add?'已加入施工综合费':'已保存测算，报价未变');
  });
}
$('#egLabor').onclick=safe(laborPanel);
$('#egZh').onclick=safe(()=>openZhPrices({display,body,esc,money,project}));


$('#egMarket').onclick=safe(()=>{
  const m=project.market||{};
  const options=['按需求判断','仅供货','包工包料','运维服务'];
  const services=[['数据专线租赁','条'],['视频监控巡检维护','点'],['云存储服务','路'],['管道租赁','段']];
  display('项目地区与计价','<form id="marketForm"><div class="eg-fields">'+
    '<label>项目地区<input id="region" maxlength="40" placeholder="如 珠海市" list="zhAreas" value="'+esc(m.region||'')+'"></label>'+
    '<label>承包范围<select id="scope">'+options.map(s=>'<option '+(m.scope===s?'selected':'')+'>'+s+'</option>').join('')+'</select></label>'+
    '<label>成交参考时段<select id="recentDays">'+[0,90,180,365,730].map(n=>'<option value="'+n+'" '+(n===m.recentDays?'selected':'')+'>'+(n?'报价日前 '+n+' 天内':'全部历史')+'</option>').join('')+'</select></label>'+
    '<label>计费月数<input id="months" type="number" min="1" max="1200" placeholder="按合同填写" value="'+esc(m.months||'')+'"></label></div>'+
    '<p><label><input type="checkbox" id="onlyLocal" '+(m.localOnly?'checked':'')+'> 仅参考同地区成交价</label>　珠海、珠海市及香洲、斗门、金湾区按同城匹配。横琴、万山各岛分别匹配。未填地区不参与同城筛选。</p>'+
    '<p>按项目保存，供 AI 拆项和内部复核使用。人工、措施费、税率请按当地适用依据与合同核实。</p>'+
    '<details class="eg-options"><summary>选填 · 增加按月计费的服务</summary><p>请填每条、每点或每路的月单价，按当前报价税口径计价。甲方直付、免费质保或总价已含的服务请勿重复添加。</p>'+
    table(['加入','服务','每月数量','成本单价','报价单价','合同期小计'],services.map(([name,unit],i)=>'<tr><td>'+check(i,false)+'</td><td>'+name+'（'+unit+'）</td>'+['qty','cost','price'].map(k=>'<td><input type="number" style="width:95px" name="'+k+i+'" min="0" step="'+(k==='qty'?1:.01)+'"></td>').join('')+'<td id="amt'+i+'">—</td></tr>'))+
    '</details><p id="serviceTotal"></p><button class="btn primary" id="saveMarket">保存项目设置</button></form>');
  const f=$('#marketForm'),num=k=>Number(f.elements.namedItem(k).value);
  function rows(){
    return services.map(([name,unit],i)=>({name,unit:unit+'·月',qty:num('qty'+i)*num('months'),cost:num('cost'+i),price:num('price'+i),
      spec:num('qty'+i)+' '+unit+' × '+num('months')+' 个月',category:'运维与租赁'}))
  }
  f.oninput=()=>{
    const sel=chosen();let total=0;
    rows().forEach((x,i)=>{const amount=x.qty*x.price;$('#amt'+i).textContent=money(amount);if(sel.includes(i))total+=amount});
    $('#serviceTotal').textContent=sel.length?'已选 '+sel.length+' 项，合同期小计 '+money(total)+(project.taxMode==='exclusive'?'（未税）':'（含税）'):'';
    $('#saveMarket').textContent=sel.length?'保存并加入勾选服务':'保存项目设置';
  };
  f.onsubmit=safe(e=>{
    e.preventDefault();
    const region=$('#region').value.trim(),localOnly=$('#onlyLocal').checked,scope=$('#scope').value,months=num('months');
    if(localOnly&&!region)throw Error('限定同地区成交时请填写项目地区。');
    const all=rows(),add=chosen().map(i=>all[i]);
    if(add.some(x=>!(x.qty>0&&x.price>0)))throw Error('勾选服务后，请填写计费月数、数量和月报价单价。');
    if(add.some(x=>project.items.some(y=>y.name===x.name))&&!confirm('已有同名服务，确认按新的计费明细追加？'))return;
    if(m.months&&m.months!==months&&project.items.some(x=>x.category==='运维与租赁')&&!confirm('修改月数不会重算已有服务明细，请核对原行。继续保存？'))return;
    project.market={region,localOnly,scope,months,recentDays:+$('#recentDays').value};
    for(const x of add)project.items.push({...x,id:crypto.randomUUID(),note:'',source:'合同期计价'});
    finish('已保存项目计价设置'+(add.length?'，新增 '+add.length+' 项服务':''));
  });
});


$('#egAudit').onclick=()=>{
  const issues=quoteChecks(project.items,project.requirement,project.market);
  const entries=issues.map(x=>{
    const links=x.rows.map(i=>'<button data-line="'+i+'">'+i+' · '+esc(project.items[i-1].name||'空白项')+'</button>').join('');
    return '<h3>'+esc(x.group)+'</h3><p>'+esc(x.message)+'</p>'+(links?'<div class="eg-audit">'+links+'</div>':'');
  });
  display('报价复核 · '+issues.length+' 项提示','<p>内部复核，不随报价单导出。点击行号定位，核对承包范围后再决定是否增补。</p>'+
    (entries.join('')||'<p>未发现规则覆盖的问题，请按现场和合同继续复核。</p>')+
    '<p>毛利按报价单价与成本单价同口径估算，不含另加税额。缺失成本按零参与估算。</p>');
  $$('[data-line]',body).forEach(b=>b.onclick=()=>{
    dialog.close();
    const row=$('#quoteRows').rows[+b.dataset.line-1];
    row.scrollIntoView({block:'center'});row.querySelector('input').focus({preventScroll:true});
  })
};
$('#fixVendor').onclick=()=>{
  const index=new Map(importedProducts.filter(p=>p.origin==='vendor').map(p=>[p.id,p]));
  const changes=[];
  project.items.forEach((row,i)=>{
    const p=index.get(row.productId);
    if(!p||p.quoteSpec==null)return;
    const name=row.name===p.name?p.quoteName:row.name;
    const spec=row.spec===p.spec?p.quoteSpec:row.spec;
    if(name!==row.name||spec!==row.spec)changes.push({row,i,name,spec});
  });
  display('修正厂家字段','<p>只处理当前报价中能关联到厂家产品、且仍与原库字段一致的内容。请核对后勾选，数量和价格保持不变。</p>'+
    (changes.length?table(['选择','原名称与型号','修正后'],changes.map((c,i)=>'<tr><td>'+check(i,false)+'</td><td>'+spec(c.row)+'</td><td>'+spec(c)+'</td></tr>'))+btn('egFix','修正勾选项'):'<p>没有匹配到可修正的明细。</p>'));
  if(changes.length)$('#egFix').onclick=safe(()=>{
    const sel=chosen();if(!sel.length)throw Error('请勾选要修正的明细');
    for(const i of sel){const {row,name,spec}=changes[i];Object.assign(row,{name,spec})}
    finish('已修正 '+sel.length+' 项厂家字段')
  })
};
$('#engineClose').onclick=()=>dialog.close();
for(const [id,open] of [['#egPlan',plan],['#egHistory',historyPanel]]){
  $(id).onclick=safe(async()=>{display('读取本地成交库','');db=await apiFetch('/api/sales');if(dialog.open)open()})
}
})();
