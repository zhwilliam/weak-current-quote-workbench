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
  {id:'access',category:'门禁系统',name:'门禁一体机',spec:'刷卡/密码/指纹一体机',unit:'套',cost:520,price:680},
  {id:'lock',category:'门禁系统',name:'磁力锁及支架',spec:'280kg磁力锁配LZ支架',unit:'套',cost:210,price:280},
  {id:'labor',category:'施工服务',name:'安装布线及调试',spec:'设备安装、布线、系统调试',unit:'项',cost:780,price:1200},
  {id:'testing',category:'施工服务',name:'系统测试及交付',spec:'点位测试、资料整理、培训交付',unit:'项',cost:300,price:500}
];

const sampleProject = () => ({
  id:'sample-kindergarten', customerName:'凯旋幼儿园', projectName:'幼儿园监控增加项目',
  companyName:'珠海市思达讯科技有限公司', contact:'林炳伟 13612233996', quoteDate:'2026-10-28',
  validDays:30, taxMode:'inclusive', invoiceType:'增值税普通发票', taxRate:3, warranty:12,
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

function item(category,name,spec,unit,qty,cost,price){return {id:crypto.randomUUID(),category,name,spec,unit,qty,cost,price};}

let store = loadStore();
let project = store.projects.find(p=>p.id===store.activeId) || store.projects[0];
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
  try { const value=JSON.parse(localStorage.getItem(storageKey)); if(value?.projects?.length) return value; } catch(e){}
  const first=sampleProject(); return {projects:[first],activeId:first.id};
}
function persist(message='已自动保存'){
  project.updatedAt=Date.now();
  store.activeId=project.id;
  localStorage.setItem(storageKey,JSON.stringify(store));
  $('#saveState').textContent='● '+message;
  $('#savedTime').textContent='刚刚';
  renderRecent(); renderArchive();
}
function money(n){return new Intl.NumberFormat('zh-CN',{style:'currency',currency:'CNY',minimumFractionDigits:2}).format(Number(n)||0);}
function escapeXml(s=''){return String(s).replace(/[<>&'\"]/g,c=>({'<':'&lt;','>':'&gt;','&':'&amp;',"'":'&apos;','"':'&quot;'}[c]));}
function escapeHtml(s=''){const d=document.createElement('div');d.textContent=String(s);return d.innerHTML;}

function cnUpperMoney(value){
  let n=Math.round((Number(value)||0)*100); if(n===0)return '零元整';
  const nums='零壹贰叁肆伍陆柒捌玖', units=['分','角','元','拾','佰','仟','万','拾','佰','仟','亿','拾','佰','仟'];
  let str='', zero=false;
  for(let i=0;n>0;i++){const d=n%10;if(d===0){if(i===2||i===6||i===10){str=units[i]+str;zero=false}else if(!zero&&str){str='零'+str;zero=true}}else{str=nums[d]+units[i]+str;zero=false}n=Math.floor(n/10)}
  return str.replace(/零+/g,'零').replace(/零(万|亿)/g,'$1').replace(/亿万/g,'亿').replace(/零元/,'元').replace(/元零/,'元').replace(/零分$/,'').replace(/零角/,'零').replace(/元$/,'元整');
}

function compute(){
  const base=project.items.reduce((s,x)=>s+(+x.qty||0)*(+x.price||0),0);
  const cost=project.items.reduce((s,x)=>s+(+x.qty||0)*(+x.cost||0),0);
  const tax=project.taxMode==='exclusive'?base*(+project.taxRate||0)/100:base*(+project.taxRate||0)/(100+(+project.taxRate||0));
  const total=project.taxMode==='exclusive'?base+tax:base;
  const by=(cats)=>project.items.filter(x=>cats.includes(x.category)).reduce((s,x)=>s+(+x.qty||0)*(+x.price||0),0);
  return {base,cost,tax,total,profit:total-cost,equipment:by(['视频监控','网络设备','门禁系统']),material:by(['综合布线','施工配套']),labor:by(['施工服务'])};
}

function bindProject(){
  const ids=['customerName','projectName','companyName','contact','quoteDate','validDays','taxMode','invoiceType','taxRate','warranty','quoteNotes','requirementInput'];
  ids.forEach(id=>{const el=$('#'+id);const key=id==='requirementInput'?'requirement':id;el.value=project[key]??'';el.oninput=()=>{project[key]=el.type==='number'?+el.value:el.value;if(id==='projectName'){$('#breadcrumbName').textContent=el.value||'未命名项目'}if(id==='requirementInput')countRequirement();renderSummary();persist();};});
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
  $('#riskList').innerHTML=risks.length?risks.slice(0,3).map(x=>`<div class="risk-item">⚠ ${x}</div>`).join(''):'<div class="risk-item ok">✓ 基础字段、金额联动与施工项检查通过</div>';
  renderPrint();
}

function quotePaper(){
  const c=compute();
  const rows=project.items.map((x,i)=>`<tr><td>${i+1}</td><td>${escapeHtml(x.name)}</td><td>${escapeHtml(x.spec)}</td><td>${escapeHtml(x.unit)}</td><td class="num">${x.qty}</td><td class="num">${money(x.price)}</td><td class="num">${money(x.qty*x.price)}</td></tr>`).join('');
  return `<div class="paper"><h1>弱电工程预算报价表</h1><div class="paper-company">${escapeHtml(project.companyName)}</div><div class="paper-contact">联系人：${escapeHtml(project.contact)}</div><table class="paper-meta"><tr><td class="label">客户名称</td><td>${escapeHtml(project.customerName)}</td><td class="label">项目名称</td><td>${escapeHtml(project.projectName)}</td></tr><tr><td class="label">报价日期</td><td>${escapeHtml(project.quoteDate)}</td><td class="label">有效期</td><td>${project.validDays}天</td></tr></table><table class="paper-table"><thead><tr><th>序号</th><th>设备/项目名称</th><th>型号及规格</th><th>单位</th><th>数量</th><th>单价（元）</th><th>合价（元）</th></tr></thead><tbody>${rows}<tr class="paper-total"><td colspan="6">${project.taxMode==='inclusive'?'含税合计':'价税合计'}（${escapeHtml(project.invoiceType)}）</td><td class="num">${money(c.total)}</td></tr></tbody></table><div class="paper-upper">人民币（大写）：${cnUpperMoney(c.total)}</div><div class="paper-notes"><strong>报价说明</strong><br>${escapeHtml(project.quoteNotes).replace(/\n/g,'<br>')}</div><div class="paper-sign"><div>客户确认（签字/盖章）：<br><br>确认日期：&nbsp;&nbsp;&nbsp;&nbsp;年&nbsp;&nbsp;月&nbsp;&nbsp;日</div><div>报价单位：${escapeHtml(project.companyName)}<br><br>经办人：${escapeHtml(project.contact)}</div></div></div>`;
}
function renderPrint(){const html=quotePaper();$('#printSheet').innerHTML=html;$('#dialogPreview').innerHTML=html;}

function renderRecent(){
  $('#recentProjects').innerHTML=store.projects.slice().sort((a,b)=>b.updatedAt-a.updatedAt).slice(0,5).map(p=>`<button class="project-link ${p.id===project.id?'active':''}" data-id="${p.id}">${escapeHtml(p.projectName||'未命名项目')}<small>${escapeHtml(p.customerName||'未填写客户')}</small></button>`).join('');
  $$('.project-link').forEach(b=>b.onclick=()=>switchProject(b.dataset.id));
}
function renderArchive(){
  const root=$('#archiveGrid'); if(!root)return;
  root.innerHTML=store.projects.slice().sort((a,b)=>b.updatedAt-a.updatedAt).map(p=>{const total=p.items.reduce((s,x)=>s+x.qty*x.price,0);return `<article class="archive-card ${p.id===project.id?'current':''}" data-id="${p.id}"><div class="archive-meta"><span class="eyebrow">${new Date(p.updatedAt).toLocaleString('zh-CN')}</span>${p.id===project.id?'<span class="archive-current">当前项目</span>':''}</div><h3>${escapeHtml(p.projectName||'未命名项目')}</h3><p>${escapeHtml(p.customerName||'未填写客户')} · ${p.items.length} 项明细</p><div class="archive-total">${money(total)}</div><div class="archive-actions"><button class="archive-edit" data-edit-project="${p.id}" aria-label="修改${escapeHtml(p.projectName||'未命名项目')}">修改项目</button><button class="archive-delete" data-delete-project="${p.id}" aria-label="删除${escapeHtml(p.projectName||'未命名项目')}">删除</button></div></article>`}).join('');
  $$('.archive-card',root).forEach(x=>x.onclick=e=>{if(e.target.closest('button'))return;switchProject(x.dataset.id);showView('quote')});
  $$('[data-edit-project]',root).forEach(button=>button.onclick=e=>{e.stopPropagation();switchProject(button.dataset.editProject);showView('quote');toast('已打开项目，可直接修改')});
  $$('[data-delete-project]',root).forEach(button=>button.onclick=e=>{e.stopPropagation();deleteProject(button.dataset.deleteProject)});
}
function switchProject(id){const p=store.projects.find(x=>x.id===id);if(!p)return;project=p;store.activeId=id;bindProject();renderRecent();persist('已切换项目');}
function createEmptyProject(){return {...sampleProject(),id:crypto.randomUUID(),customerName:'',projectName:'新建弱电项目',quoteDate:new Date().toISOString().slice(0,10),requirement:'',items:[],updatedAt:Date.now()}}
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
  const root=$(target); if(target==='#libraryPageGrid')root.innerHTML=hint+shown.map(x=>`<article class="product-card"><div class="product-top"><div class="product-icon">${x.category.slice(0,1)}</div><span class="category-mini">${escapeHtml(x.category)}</span></div><div><h3>${escapeHtml(x.name)}</h3><p>${escapeHtml(x.spec)} · ${escapeHtml(x.unit)}${x.source?`<br><span class="vendor-source">厂家表：${escapeHtml(x.source)}</span>`:''}</p></div><div class="product-price">${x.priceMissing?'待询价':money(x.price)}</div><button class="btn mini primary" data-add="${x.id}">加入报价</button></article>`).join('');
  else root.innerHTML=hint+shown.map(x=>`<article class="library-item"><div><h4>${escapeHtml(x.name)}</h4><p>${escapeHtml(x.category)} · ${escapeHtml(x.spec)} · ${escapeHtml(x.unit)}${x.source?`<br>厂家表：${escapeHtml(x.source)}`:''}</p></div><div><strong>${x.priceMissing?'待询价':money(x.price)}</strong><button data-add="${x.id}">＋ 添加</button></div></article>`).join('');
  $$('[data-add]',root).forEach(b=>b.onclick=()=>addFromLibrary(b.dataset.add));
}
function renderCategories(){const cats=['全部',...new Set(allProducts().map(x=>x.category))];$('#categoryTabs').innerHTML=cats.map(x=>`<button class="${x===activeCategory?'active':''}" data-cat="${x}">${x}</button>`).join('');$$('[data-cat]').forEach(b=>b.onclick=()=>{activeCategory=b.dataset.cat;renderCategories();renderLibrary('#libraryList',$('#librarySearch').value)});}
function addFromLibrary(id){const x=allProducts().find(p=>p.id===id);if(!x)return;project.items.push(item(x.category,x.name,x.spec,x.unit,1,x.cost,x.price));renderRows();renderSummary();persist();toast(`已添加：${x.name}`);}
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
  if(!(project.requirement||'').trim()){toast('请先输入项目需求描述');return;}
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
    aiSuggestion=await Promise.race([apiFetch('/api/ai/quote',{method:'POST',body:JSON.stringify({requirement:project.requirement,projectName:project.projectName,customerName:project.customerName,items:project.items})}),timeout]);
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
  rows.forEach(x=>project.items.push(item(x.category||'其他',x.name||'待确认项目',x.spec||'',x.unit||'项',Number(x.qty)||1,Number(x.cost)||0,Number(x.price)||0)));
  renderRows();renderSummary();persist('已加入AI建议');$('#aiDialog').close();showView('quote');toast(`已加入 ${rows.length} 项AI建议，请复核`);
}

async function refreshHealth(){
  try{
    serviceState=await apiFetch('/api/health');
    $('#aiModeBadge').textContent=serviceState.keyConfigured?`DeepSeek · ${serviceState.model}`:'规则模式';$('#aiModeBadge').classList.toggle('ready',serviceState.keyConfigured);
    $('#connectionBadge').textContent=serviceState.keyConfigured?'已配置':'未配置';$('#connectionBadge').classList.toggle('ready',serviceState.keyConfigured);
    $('#deepseekModel').value=serviceState.model||'deepseek-flash';if(serviceState.knowledgePath)$('#knowledgePath').value=serviceState.knowledgePath;
  }catch{serviceState={local:false,keyConfigured:false,model:'deepseek-flash'};$('#aiModeBadge').textContent='请使用本地启动器';}
}

async function refreshKnowledge(){
  try{knowledgeState=await apiFetch('/api/knowledge');renderKnowledge(knowledgeState);await loadProductCatalog()}catch(error){toast(error.message)}
}
async function loadProductCatalog(){
  try{const data=await apiFetch('/api/products');importedProducts=(data.products||[]).map(x=>({...x,vendor:true}));catalogMeta={count:importedProducts.length,sources:data.sources||[],duplicateCount:Number(data.duplicateCount)||0};const status=$('#catalogStatus');if(status){status.classList.remove('error');status.textContent=`已加载 ${catalogMeta.count} 个厂家产品 · ${catalogMeta.sources.length} 份价格资料 · ${catalogMeta.duplicateCount} 条重复型号已按后上传覆盖`};renderLibrary('#libraryPageGrid',$('#librarySearchPage')?.value||'');if(!$('#libraryDrawer').classList.contains('hidden')){renderCategories();renderLibrary('#libraryList',$('#librarySearch').value)}}catch(error){const status=$('#catalogStatus');if(status){status.textContent=`产品目录读取失败：${error.message}`;status.classList.add('error')}console.warn('厂家产品目录加载失败',error)}
}
function renderKnowledge(data){
  const docs=data.documents||[],cases=docs.filter(x=>x.kind==='case'),prices=docs.filter(x=>x.kind==='price'),refs=docs.filter(x=>x.kind==='reference');
  $('#caseCount').textContent=cases.length;$('#priceCount').textContent=prices.length;$('#referenceCount').textContent=refs.length;$('#knowledgeChars').textContent=new Intl.NumberFormat('zh-CN',{notation:'compact'}).format(docs.reduce((s,x)=>s+(x.chars||0),0));
  if(data.knowledgePath)$('#knowledgePath').value=data.knowledgePath;
  const profile=$('#formatProfile');profile.textContent=data.formatProfile?`已学习的报价格式规则\n\n${data.formatProfile}`:'';profile.classList.toggle('hidden',!data.formatProfile);
  $('#knowledgeFiles').innerHTML=docs.length?docs.map(d=>`<article class="knowledge-file"><div class="file-icon">${escapeHtml((d.ext||'FILE').replace('.','').toUpperCase())}</div><div><h4>${escapeHtml(d.name)}</h4><p class="${d.error?'file-error':''}">${d.error?escapeHtml(d.error):`${Math.round((d.size||0)/1024)} KB · 已提取 ${(d.chars||0).toLocaleString()} 字符 · ${escapeHtml(d.path)}`}</p></div><span class="file-kind ${d.kind}">${d.kind==='case'?'报价案例':d.kind==='price'?'价格资料':'参考资料'}</span></article>`).join(''):'<div class="empty-state">尚未导入资料。可以指定文件夹扫描，或直接导入报价表和厂家价格表。</div>';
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
  if(view==='library'){activeCategory='全部';loadProductCatalog().then(()=>renderLibrary('#libraryPageGrid',$('#librarySearchPage').value))}if(view==='archive')renderArchive();if(view==='knowledge')refreshKnowledge();if(view==='settings')refreshHealth();
}
function toast(text,duration=2200){const el=$('#toast');el.textContent=text;el.classList.add('show');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('show'),duration);}

function exportExcel(){
  const c=compute(), notes=project.quoteNotes.split('\n').filter(Boolean);
  const rows=project.items.map((x,i)=>`<Row><Cell><Data ss:Type="Number">${i+1}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(x.name)}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(x.spec)}</Data></Cell><Cell><Data ss:Type="String">${escapeXml(x.unit)}</Data></Cell><Cell><Data ss:Type="Number">${x.qty}</Data></Cell><Cell ss:StyleID="Money"><Data ss:Type="Number">${x.price}</Data></Cell><Cell ss:StyleID="Money"><Data ss:Type="Number">${x.qty*x.price}</Data></Cell></Row>`).join('');
  const noteRows=notes.map(n=>`<Row ss:Height="24"><Cell ss:MergeAcross="6" ss:StyleID="Note"><Data ss:Type="String">${escapeXml(n)}</Data></Cell></Row>`).join('');
  const xml=`<?xml version="1.0"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="Default"><Alignment ss:Vertical="Center"/><Font ss:FontName="Microsoft YaHei" ss:Size="10"/></Style><Style ss:ID="Title"><Alignment ss:Horizontal="Center"/><Font ss:FontName="Microsoft YaHei" ss:Size="20" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#173F68" ss:Pattern="Solid"/></Style><Style ss:ID="Head"><Alignment ss:Horizontal="Center"/><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#173F68" ss:Pattern="Solid"/><Borders><Border ss:Position="Bottom" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Left" ss:LineStyle="Continuous" ss:Weight="1"/><Border ss:Position="Right" ss:LineStyle="Continuous" ss:Weight="1"/></Borders></Style><Style ss:ID="Label"><Font ss:Bold="1"/><Interior ss:Color="#DFEAF4" ss:Pattern="Solid"/></Style><Style ss:ID="Money"><NumberFormat ss:Format="¥#,##0.00"/></Style><Style ss:ID="Total"><Font ss:Bold="1"/><Interior ss:Color="#DFEAF4" ss:Pattern="Solid"/><NumberFormat ss:Format="¥#,##0.00"/></Style><Style ss:ID="Note"><Alignment ss:WrapText="1"/><Interior ss:Color="#F8FAFC" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="报价单"><Table><Column ss:Width="42"/><Column ss:Width="150"/><Column ss:Width="210"/><Column ss:Width="50"/><Column ss:Width="55"/><Column ss:Width="80"/><Column ss:Width="90"/><Row ss:Height="34"><Cell ss:MergeAcross="6" ss:StyleID="Title"><Data ss:Type="String">弱电工程预算报价表</Data></Cell></Row><Row><Cell ss:MergeAcross="6"><Data ss:Type="String">${escapeXml(project.companyName)}　联系人：${escapeXml(project.contact)}</Data></Cell></Row><Row><Cell ss:StyleID="Label"><Data ss:Type="String">客户名称</Data></Cell><Cell ss:MergeAcross="1"><Data ss:Type="String">${escapeXml(project.customerName)}</Data></Cell><Cell ss:StyleID="Label"><Data ss:Type="String">项目名称</Data></Cell><Cell ss:MergeAcross="2"><Data ss:Type="String">${escapeXml(project.projectName)}</Data></Cell></Row><Row><Cell ss:StyleID="Label"><Data ss:Type="String">报价日期</Data></Cell><Cell ss:MergeAcross="1"><Data ss:Type="String">${escapeXml(project.quoteDate)}</Data></Cell><Cell ss:StyleID="Label"><Data ss:Type="String">有效期</Data></Cell><Cell ss:MergeAcross="2"><Data ss:Type="String">${project.validDays}天</Data></Cell></Row><Row><Cell ss:StyleID="Head"><Data ss:Type="String">序号</Data></Cell><Cell ss:StyleID="Head"><Data ss:Type="String">设备/项目名称</Data></Cell><Cell ss:StyleID="Head"><Data ss:Type="String">型号及规格</Data></Cell><Cell ss:StyleID="Head"><Data ss:Type="String">单位</Data></Cell><Cell ss:StyleID="Head"><Data ss:Type="String">数量</Data></Cell><Cell ss:StyleID="Head"><Data ss:Type="String">单价（元）</Data></Cell><Cell ss:StyleID="Head"><Data ss:Type="String">合价（元）</Data></Cell></Row>${rows}<Row><Cell ss:MergeAcross="5" ss:StyleID="Label"><Data ss:Type="String">${project.taxMode==='inclusive'?'含税合计':'价税合计'}（${escapeXml(project.invoiceType)}）</Data></Cell><Cell ss:StyleID="Total"><Data ss:Type="Number">${c.total}</Data></Cell></Row><Row><Cell ss:MergeAcross="6"><Data ss:Type="String">人民币（大写）：${cnUpperMoney(c.total)}</Data></Cell></Row><Row><Cell ss:MergeAcross="6" ss:StyleID="Label"><Data ss:Type="String">报价说明</Data></Cell></Row>${noteRows}</Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><PageSetup><Layout x:Orientation="Portrait"/><Header x:Margin="0"/><Footer x:Margin="0.3"/></PageSetup><FitToPage/><Print><ValidPrinterInfo/><PaperSizeIndex>9</PaperSizeIndex><Scale>85</Scale></Print></WorksheetOptions></Worksheet></Workbook>`;
  const blob=new Blob(['\ufeff'+xml],{type:'application/vnd.ms-excel'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`${project.customerName||'客户'}-${project.projectName||'弱电项目'}-报价单.xls`;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);toast('Excel 报价单已导出');
}

$('#newProject').onclick=$('#newProjectSide').onclick=$('#newProjectArchive').onclick=newProject;
$('#addBlankRow').onclick=()=>{project.items.push(item('其他','新增项目','','项',1,0,0));renderRows();renderSummary();persist();};
$('#clearItems').onclick=()=>{if(confirm('确认清空当前项目的全部报价明细？')){project.items=[];renderRows();renderSummary();persist();}};
$('#openLibrary').onclick=openDrawer;$('#closeLibrary').onclick=closeDrawer;$('#drawerBackdrop').onclick=closeDrawer;
$('#librarySearch').oninput=e=>renderLibrary('#libraryList',e.target.value);$('#librarySearchPage').oninput=e=>renderLibrary('#libraryPageGrid',e.target.value);
$('#smartSplit').onclick=smartSplit;$('#exportExcel').onclick=$('#dialogExcel').onclick=exportExcel;
$('#printQuote').onclick=$('#dialogPrint').onclick=()=>{renderPrint();window.print()};
$('#previewQuote').onclick=()=>{renderPrint();$('#previewDialog').showModal()};$('#closePreview').onclick=()=>$('#previewDialog').close();
$('#closeAiDialog').onclick=$('#closeAiResult').onclick=()=>$('#aiDialog').close();$('#applyAiItems').onclick=applyAiItems;
$('#viewLastAiResult').onclick=openAiResult;
$('#refreshKnowledge').onclick=refreshKnowledge;$('#scanKnowledge').onclick=scanKnowledge;
$('#caseUpload').onchange=async e=>{try{await uploadKnowledge([...e.target.files],'case')}catch(error){toast(error.message)}finally{e.target.value=''}};
$('#priceUpload').onchange=async e=>{try{await uploadKnowledge([...e.target.files],'price')}catch(error){toast(error.message)}finally{e.target.value=''}};
$('#saveAiSettings').onclick=saveAiSettings;$('#testAi').onclick=testAi;$('#analyzeFormat').onclick=analyzeFormat;
$('#clearAiKey').onclick=clearAiKey;
$('#toggleKey').onclick=()=>{const input=$('#deepseekKey');input.type=input.type==='password'?'text':'password';$('#toggleKey').textContent=input.type==='password'?'显示':'隐藏'};
$$('.nav-item').forEach(b=>b.onclick=()=>showView(b.dataset.view));
$('.collapse-btn').onclick=e=>{const body=$('.project-form');body.hidden=!body.hidden;e.currentTarget.textContent=body.hidden?'⌄':'⌃'};

try{aiSuggestion=JSON.parse(sessionStorage.getItem('weak-current-last-ai-result')||'null')}catch{}if(aiSuggestion)setAiRunStatus('success',`上次AI拆解结果：${aiSuggestion.items?.length||0} 项`);bindProject();renderRecent();renderArchive();renderLibrary('#libraryPageGrid');persist();refreshHealth();refreshKnowledge();loadProductCatalog();
