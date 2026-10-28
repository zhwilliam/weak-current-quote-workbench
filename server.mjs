import http from 'node:http';
import { spawn } from 'node:child_process';
import { createReadStream, existsSync, appendFileSync } from 'node:fs';
import { mkdir, readFile, writeFile, readdir, stat, copyFile, unlink } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';

const root = path.dirname(fileURLToPath(import.meta.url));
const dist = path.join(root, 'dist');
const dataDir = process.env.WEAK_CURRENT_DATA_DIR ? path.resolve(process.env.WEAK_CURRENT_DATA_DIR) : path.join(root, '.data');
const filesDir = path.join(dataDir, 'knowledge');
const configFile = path.join(dataDir, 'config.json');
const keyFile = path.join(dataDir, 'deepseek-key.dpapi');
const indexFile = path.join(dataDir, 'knowledge-index.json');
const catalogFile = path.join(dataDir, 'product-catalog.json');
const port = Number(process.env.PORT || 4173);
const host = '127.0.0.1';
const officeCliCommand = process.env.OFFICECLI_PATH || 'officecli';
const allowedExt = new Set(['.xlsx', '.xls', '.csv', '.docx', '.txt', '.md']);
const mime = {'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon'};

await mkdir(filesDir, { recursive: true });

// 进程级兜底：未捕获异常/拒绝只记日志不退出，避免服务静默消失
const crashLogFile = path.join(dataDir, 'server-crash.log');
const requestLogFile = path.join(dataDir, 'server-requests.log');
function logCrash(kind, error) {
  const line = `[${new Date().toISOString()}] ${kind}: ${error?.stack || error?.message || error}\n`;
  console.error(line);
  try { appendFileSync(crashLogFile, line); } catch {}
}
process.on('uncaughtException', (error) => logCrash('uncaughtException', error));
process.on('unhandledRejection', (reason) => logCrash('unhandledRejection', reason));

const defaultConfig = {
  model: 'deepseek-flash',
  knowledgePath: process.env.WEAK_CURRENT_KNOWLEDGE_PATH || path.dirname(root),
  formatProfile: '',
  updatedAt: new Date().toISOString()
};

async function readJson(filename, fallback) {
  try { return JSON.parse(await readFile(filename, 'utf8')); } catch { return structuredClone(fallback); }
}
async function writeJson(filename, value) {
  await mkdir(path.dirname(filename), { recursive: true });
  await writeFile(filename, JSON.stringify(value, null, 2), 'utf8');
}
let config = await readJson(configFile, defaultConfig);
let knowledge = await readJson(indexFile, { documents: [], updatedAt: null });
let catalog = await readJson(catalogFile, { products: [], updatedAt: null });

function psEncoded(script) { return Buffer.from(script, 'utf16le').toString('base64'); }
function runProcess(command, args, input = '', timeout = 120000) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, shell: false });
    let stdout = '', stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new Error('操作超时')); }, timeout);
    child.stdout.on('data', d => stdout += d);
    child.stderr.on('data', d => stderr += d);
    child.on('error', reject);
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(stdout.trim());
      else reject(new Error((stderr || stdout || `命令退出码 ${code}`).trim()));
    });
    child.stdin.end(input);
  });
}

async function protectSecret(secret) {
  const script = `Add-Type -AssemblyName System.Security;$v=[Console]::In.ReadToEnd();$b=[Text.Encoding]::UTF8.GetBytes($v);$e=[System.Security.Cryptography.ProtectedData]::Protect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);[Convert]::ToBase64String($e)`;
  return runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', psEncoded(script)], secret, 20000);
}
async function unprotectSecret() {
  if (!existsSync(keyFile)) return '';
  const encrypted = (await readFile(keyFile, 'utf8')).trim();
  const script = `Add-Type -AssemblyName System.Security;$v=[Console]::In.ReadToEnd();$b=[Convert]::FromBase64String($v);$d=[System.Security.Cryptography.ProtectedData]::Unprotect($b,$null,[System.Security.Cryptography.DataProtectionScope]::CurrentUser);[Text.Encoding]::UTF8.GetString($d)`;
  return runProcess('powershell.exe', ['-NoProfile', '-NonInteractive', '-EncodedCommand', psEncoded(script)], encrypted, 20000);
}

function send(res, status, body, type='application/json; charset=utf-8') {
  const payload = type.startsWith('application/json') ? JSON.stringify(body) : body;
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(payload);
}
async function readBody(req, max = 25 * 1024 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) { size += chunk.length; if (size > max) throw new Error('文件或请求内容过大'); chunks.push(chunk); }
  return Buffer.concat(chunks);
}
async function readJsonBody(req) { const b = await readBody(req, 2 * 1024 * 1024); return b.length ? JSON.parse(b.toString('utf8')) : {}; }
function safeFilename(name) { return path.basename(name || 'file').replace(/[<>:"/\\|?*\x00-\x1F]/g, '_').slice(0, 140); }
function fileKind(filename) {
  const n = filename.toLowerCase();
  if (/价格|价目|产品|型号|price|catalog/.test(n)) return 'price';
  if (/报价|预算|清单|项目|quote|case/.test(n)) return 'case';
  return 'reference';
}
function cleanOfficeText(text) { return text.replace(/\u001b\[[0-9;]*m/g, '').slice(0, 2000000); }

async function extractOffice(file, kind) {
  const ext = path.extname(file).toLowerCase();
  if (['.txt', '.md', '.csv'].includes(ext)) return (await readFile(file, 'utf8')).slice(0, 2000000);
  const mode = kind === 'case' ? 'annotated' : 'text';
  try {
    return cleanOfficeText(await runProcess(officeCliCommand, ['view', file, mode, '--max-lines', '12000'], '', 180000));
  } catch (error) {
    if (mode !== 'text') {
      try { return cleanOfficeText(await runProcess(officeCliCommand, ['view', file, 'text', '--max-lines', '12000'], '', 180000)); } catch {}
    }
    throw new Error(`officecli 读取失败：${error.message}`);
  }
}

async function indexOne(file, kindOverride, force = false) {
  const info = await stat(file);
  const kind = kindOverride || fileKind(path.basename(file));
  const existing = knowledge.documents.find(d => d.path === file && d.modifiedAt === info.mtimeMs && d.kind === kind);
  if (existing && !force) return existing;
  try {
    const text = await extractOffice(file, kind);
    const doc = { id: crypto.createHash('sha1').update(`${file}:${kind}`).digest('hex'), name:path.basename(file), path:file, kind, ext:path.extname(file).toLowerCase(), size:info.size, modifiedAt:info.mtimeMs, indexedAt:Date.now(), text };
    knowledge.documents = knowledge.documents.filter(d => d.path !== file);
    knowledge.documents.push(doc);
    return doc;
  } catch (error) {
    const doc = { id:crypto.createHash('sha1').update(`${file}:${kind}`).digest('hex'), name:path.basename(file), path:file, kind, ext:path.extname(file).toLowerCase(), size:info.size, modifiedAt:info.mtimeMs, indexedAt:Date.now(), text:'', error:error.message };
    knowledge.documents = knowledge.documents.filter(d => d.path !== file);
    knowledge.documents.push(doc);
    return doc;
  }
}

async function walkFolder(folder, depth = 0, out = []) {
  if (depth > 5 || out.length >= 300) return out;
  const entries = await readdir(folder, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.name.startsWith('.') || ['node_modules','dist'].includes(entry.name)) continue;
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) await walkFolder(full, depth + 1, out);
    else if (allowedExt.has(path.extname(entry.name).toLowerCase())) out.push(full);
    if (out.length >= 300) break;
  }
  return out;
}

async function scanKnowledge(folder) {
  const absolute = path.resolve(folder);
  const st = await stat(absolute);
  if (!st.isDirectory()) throw new Error('指定位置不是文件夹');
  const files = await walkFolder(absolute);
  const results = [];
  for (const file of files) results.push(await indexOne(file));
  knowledge.updatedAt = Date.now();
  await writeJson(indexFile, knowledge);
  await buildProductCatalog();
  config.knowledgePath = absolute; config.updatedAt = new Date().toISOString(); await writeJson(configFile, config);
  return results;
}

function parseOfficeCells(line) {
  const cells = {};
  for (const match of line.matchAll(/([A-Z]+)\d+=(.*?)(?=\t[A-Z]+\d+=|$)/g)) cells[match[1]] = match[2].trim();
  for (const match of line.matchAll(/([A-Z]+)\d+:\s*\[(.*?)\]\s*←/g)) cells[match[1]] = match[2].trim();
  return cells;
}
function numeric(value) {
  if (value == null || value === '') return 0;
  const n = Number(String(value).replace(/[,，￥¥\s]/g, '').match(/-?\d+(?:\.\d+)?/)?.[0]);
  return Number.isFinite(n) ? n : 0;
}
function productKey(value='') {
  return String(value).normalize('NFKC').replace(/\u00a0/g,' ').trim().toLowerCase().replace(/[‐‑‒–—]/g,'-').replace(/\s+/g,'');
}
function categoryFromSheet(sheet, description='') {
  const text=`${sheet} ${description}`;
  if (/无线|AP|Wi-?Fi/i.test(text)) return '无线网络';
  if (/交换机|网关|路由/.test(text)) return '网络设备';
  if (/安全|防火墙|行为管理|VPN/i.test(text)) return '网络安全';
  if (/监控|摄像|NVR|DVR|XVR|录像|模拟后端|网络后端/.test(text)) return '视频监控';
  if (/服务|维保|授权/.test(text)) return '服务与授权';
  return sheet?.replace(/^睿/,'') || '厂家产品';
}
function unitFromProduct(sheet, description='') {
  const text=`${sheet} ${description}`;
  if (/服务|维保|授权|许可/.test(text)) return '项';
  if (/模块|电源|硬盘|天线|配件/.test(text)) return '个';
  return '台';
}
function parsePriceDocument(doc) {
  const products=[]; let sheet='价格表'; let headers={};
  for (const line of String(doc.text||'').split(/\r?\n/)) {
    const sheetMatch=line.match(/^=== Sheet: (.+?) ===$/); if(sheetMatch){sheet=sheetMatch[1];headers={};continue}
    if(!line.includes('/row[')) continue;
    const cells=parseOfficeCells(line); const entries=Object.entries(cells); if(!entries.length) continue;
    const values=entries.map(([,v])=>v);
    if(values.some(v=>/产品型号|设备型号|型号|产品名称|物料名称/.test(v)) && values.some(v=>/价格|单价|限价|成本|地核价|渠道价|京东价|供货价|指导价|售价|结算价|代理价/.test(v))){headers=cells;continue}
    if(!Object.keys(headers).length) continue;
    const findCol=(patterns)=>Object.entries(headers).find(([,v])=>patterns.some(p=>p.test(v)))?.[0];
    const modelCol=findCol([/产品型号/,/设备型号/,/^型号$/,/产品名称/,/设备名称/]);
    const descCol=findCol([/产品说明/,/产品描述/,/规格/,/参数/,/说明/]);
    const skuCol=findCol([/物料代码/,/物料编码/,/^编码$/,/SKU/i]);
    const category1Col=findCol([/一级大类/,/^大类$/,/产品大类/]);
    const category2Col=findCol([/二级大类/,/^小类$/,/产品小类/,/产品分类/]);
    const costCol=findCol([/^地核价$/,/普通渠道价格/,/采购价/,/供货价/,/成本价/,/^成本$/,/一般渠道价/,/渠道价/]);
    const priceCol=findCol([/^京东价$/])||findCol([/安装商指导价/,/^指导价/,/^一般渠道价$/,/用户最低限价/,/最低限价/,/建议零售价/,/销售价/,/市场价/,/含税价/,/售价/,/结算价/,/代理价/,/单价/,/^价格$/,/价格$/]);
    const unitCol=findCol([/^单位$/,/计量单位/]);
    const brandCol=findCol([/品牌/,/厂家/,/厂商/]);
    const model=(cells[modelCol]||'').replace(/\u00a0/g,' ').trim(),description=(cells[descCol]||'').trim();
    const sku=(cells[skuCol]||'').trim(),category1=(cells[category1Col]||'').trim(),category2=(cells[category2Col]||'').trim();
    const brand=(cells[brandCol]||'').trim();
    const classification=[category1,category2].filter(Boolean).join(' / '),spec=[description,classification,brand?`品牌：${brand}`:'',sku?`物料代码：${sku}`:''].filter(Boolean).join('；');
    const cost=numeric(cells[costCol]),price=numeric(cells[priceCol])||cost;
    if(!model || /^【.*】$/.test(model) || /系列】$/.test(model) || ((!cost&&!price)&&!sku)) continue;
    products.push({
      id:'vendor-'+crypto.createHash('sha1').update(productKey(model)).digest('hex').slice(0,16),
      category:categoryFromSheet(`${sheet} ${classification}`,description),name:model,spec:spec.slice(0,500),unit:(cells[unitCol]||unitFromProduct(`${sheet} ${classification}`,description)),sku,
      cost,price,priceMissing:!cost&&!price,source:doc.name,sheet,updatedAt:doc.indexedAt||doc.modifiedAt,sourceIndexedAt:doc.indexedAt||0,sourceModifiedAt:doc.modifiedAt||0
    });
  }
  return products;
}
async function buildProductCatalog() {
  const docs=knowledge.documents.filter(d=>d.kind==='price'&&d.text&&!d.error).sort((a,b)=>(b.indexedAt||0)-(a.indexedAt||0)||(b.modifiedAt||0)-(a.modifiedAt||0));
  const byModel=new Map();
  let rawCount=0,duplicateCount=0;
  for(const doc of docs) for(const product of parsePriceDocument(doc)){
    rawCount++;const key=productKey(product.name);const active=byModel.get(key);
    if(!active)byModel.set(key,{...product,previousSources:[]});
    else{duplicateCount++;if(active.source!==product.source&&!active.previousSources.includes(product.source))active.previousSources.push(product.source)}
  }
  catalog={products:[...byModel.values()],updatedAt:Date.now(),sources:docs.map(d=>d.name),rawCount,uniqueCount:byModel.size,duplicateCount,mergePolicy:'same-model-latest-upload-wins'};
  await writeJson(catalogFile,catalog);
  return catalog;
}

function publicKnowledge() {
  const docs = knowledge.documents.map(({ text, ...d }) => ({...d, chars:text?.length || 0}));
  return { documents: docs.sort((a,b)=>b.indexedAt-a.indexedAt), updatedAt: knowledge.updatedAt, knowledgePath: config.knowledgePath, formatProfile: config.formatProfile || '', productCount:catalog.products.length };
}

function relevantDocuments(query) {
  const base = (query.match(/[\u4e00-\u9fa5]{2,8}|[a-zA-Z0-9_-]{2,}/g) || []).map(x=>x.toLowerCase());
  const extra=[];
  if(/监控|摄像/.test(query)) extra.push('监控','摄像','poe','nvr','录像');
  if(/\bap\b|无线|wifi|wi-fi/i.test(query)) extra.push('ap','无线','wifi','wi-fi','eap','吸顶','面板');
  if(/施工|安装|调试|全包/.test(query)) extra.push('施工','安装','调试','布线','辅材');
  const tokens = [...new Set([...base,...extra])].slice(0,40);
  const ranked=knowledge.documents.filter(d=>d.text && !d.error).map(d=>({d,score:tokens.reduce((s,t)=>s+(d.text.toLowerCase().includes(t)?1:0),0)})).sort((a,b)=>b.score-a.score || b.d.indexedAt-a.d.indexedAt);
  const picked=[];
  for(const kind of ['case','price','reference']){
    const limit=kind==='reference'?1:2;
    picked.push(...ranked.filter(x=>x.d.kind===kind).slice(0,limit));
  }
  return picked.sort((a,b)=>b.score-a.score || b.d.indexedAt-a.d.indexedAt).map(x=>x.d);
}

function relevantSnippet(doc, query, limit = 11000) {
  const text=String(doc.text||'');
  if(text.length<=limit) return text;
  const tokens=[...new Set([
    ...((query.match(/[\u4e00-\u9fa5]{2,8}|[a-zA-Z0-9_-]{2,}/g)||[]).map(x=>x.toLowerCase())),
    ...(/监控|摄像/.test(query)?['监控','摄像','poe','nvr','录像']:[]),
    ...(/\bap\b|无线|wifi|wi-fi/i.test(query)?['ap','eap','无线','wifi','吸顶','面板']:[]),
    ...(/施工|安装|调试|全包/.test(query)?['施工','安装','调试','布线','辅材']:[])
  ])];
  const lines=text.split(/\r?\n/), selected=[];
  for(let i=0;i<lines.length;i++){
    const lower=lines[i].toLowerCase();
    if(tokens.some(t=>lower.includes(t))) for(let j=Math.max(0,i-1);j<=Math.min(lines.length-1,i+1);j++) selected.push(lines[j]);
    if(selected.join('\n').length>=limit) break;
  }
  const compact=[...new Set(selected)].join('\n');
  return (compact||text).slice(0,limit);
}

function caseCategory(section='', sheet='', name='') {
  const text=`${section} ${sheet} ${name}`;
  if(/施工|服务|调试|高空作业/.test(text)) return '施工服务';
  if(/线缆|辅材|布线|网线|管材|PVC|跳线|PDU|机柜/.test(text)) return '综合布线';
  if(/管理中心|录像|硬盘|显示|监视器|NVR|存储/.test(text)) return '存储与管理';
  if(/传输|交换机|光模块|汇聚|路由|网关/.test(text)) return '网络传输';
  if(/无线|AP|Wi-?Fi/i.test(text)) return '无线网络';
  if(/监控|摄像|前端设备/.test(text)) return '视频监控';
  return sheet||section||'其他';
}

function findCatalogProduct(model='', name='') {
  const key=productKey(model);
  if(key){
    const exact=catalog.products.find(p=>productKey(p.name)===key || productKey(p.sku)===key);
    if(exact)return exact;
    if(key.length>=6){
      const close=catalog.products.find(p=>productKey(p.name).includes(key)||key.includes(productKey(p.name)));
      if(close)return close;
    }
  }
  const nameKey=productKey(name);
  return nameKey.length>=8?catalog.products.find(p=>productKey(p.name)===nameKey):null;
}

function parseCaseDocument(doc) {
  const items=[];let sheet='';let section='';let headers={};let currentRow=null;let cells={};
  const findCol=(patterns)=>Object.entries(headers).find(([,v])=>patterns.some(p=>p.test(String(v))))?.[0];
  const consume=(row)=>{
    if(!Object.keys(row).length)return;
    const values=Object.values(row);
    if(values.some(v=>/^名称$|设备名称|项目名称/.test(v))&&values.some(v=>/数量/.test(v))){headers=row;section='';return}
    if(!Object.keys(headers).length)return;
    const nameCol=findCol([/^名称$/,/设备名称/,/项目名称/,/产品名称/]);
    const brandCol=findCol([/品牌/]);const modelCol=findCol([/规格型号/,/^型号$/,/设备型号/]);const descCol=findCol([/技术参数/,/规格参数/,/参数/,/说明/]);
    const qtyCol=findCol([/数量/]);const unitCol=findCol([/^单位$/,/计量单位/]);
    const deviceCol=findCol([/设备单价/,/材料单价/,/^单价/]);const laborCol=findCol([/施工单价/,/安装单价/,/人工单价/]);
    const name=String(row[nameCol]||'').trim();const qty=numeric(row[qtyCol]);const unit=String(row[unitCol]||'').trim();
    if(name&&!qty&&!unit&&!/合计|小计|税点|税额|利润/.test(name)){section=name;return}
    if(!name||qty<=0||/合计|小计|税点|税额|利润/.test(name))return;
    const brand=String(row[brandCol]||'').trim(),model=String(row[modelCol]||'').trim(),desc=String(row[descCol]||'').trim();
    const deviceUnit=numeric(row[deviceCol]),laborUnit=numeric(row[laborCol]);const vendor=findCatalogProduct(model,name);
    const deviceCost=vendor&&Number(vendor.cost)>0?Number(vendor.cost):deviceUnit;
    const devicePrice=vendor&&Number(vendor.price)>0?Number(vendor.price):deviceUnit;
    const source=vendor?`厂家资料：${vendor.source}；施工参考：${doc.name}`:`历史案例：${doc.name}`;
    items.push({category:caseCategory(section,sheet,name),name,brand,model,spec:[brand,model,desc].filter(Boolean).join('；').slice(0,600),unit:unit||'项',qty,cost:deviceCost,price:devicePrice+laborUnit,deviceUnit,laborUnit,source});
  };
  const flush=()=>{if(currentRow!==null)consume(cells);currentRow=null;cells={}};
  for(const raw of String(doc.text||'').split(/\r?\n/)){
    const line=raw.replace(/\r/g,'');const sheetMatch=line.match(/^=== Sheet: (.+?) ===$/);
    if(sheetMatch){flush();sheet=sheetMatch[1];section='';headers={};continue}
    const annotated=line.match(/^\s*([A-Z]+)(\d+):\s*\[(.*?)\]\s*←/);
    if(annotated){const rowNo=Number(annotated[2]);if(currentRow!==null&&rowNo!==currentRow)flush();currentRow=rowNo;cells[annotated[1]]=annotated[3].trim();continue}
    if(line.includes('/row[')){flush();consume(parseOfficeCells(line))}
  }
  flush();return items;
}

function normalizedCaseText(value='') {return String(value).normalize('NFKC').toLowerCase().replace(/^\d+-/,'').replace(/-detail-\d{4}-\d{2}-\d{2}/,'').replace(/\.(xlsx?|csv|docx?|md|txt)$/,'').replace(/[\s，。、“”‘’（）()【】\[\]：:；;_-]/g,'')}
function queryKeywords(value='') {return [...new Set(String(value).match(/[\u4e00-\u9fa5]{2,8}|[a-zA-Z0-9]{2,}/g)||[])].filter(x=>!/报价|清单|系统|项目|一份|帮我|需要|弱电|工程|安装|施工|调试|设备|材料|费用|含税|点位|监控|摄像/.test(x))}
function queryQuantities(value='') {return [...new Set([...String(value).matchAll(/(\d+)\s*(?:个|路|台|道|层|栋|米|U|W)/gi)].map(m=>m[1]))]}
function findBestCase(query) {
  const q=normalizedCaseText(query);const keywords=queryKeywords(query);const quantities=queryQuantities(query);let best=null;
  for(const doc of knowledge.documents.filter(d=>d.kind==='case'&&d.text&&!d.error)){
    const items=parseCaseDocument(doc);if(items.length<3)continue;
    const nameHay=normalizedCaseText(doc.name);
    const headHay=normalizedCaseText(`${doc.name} ${String(doc.text).slice(0,300)}`);let score=0;
    if(q.length>=8&&(headHay.includes(q)||q.includes(nameHay)))score+=120;
    for(const word of keywords)if(headHay.includes(normalizedCaseText(word)))score+=10;
    // 数字只认"带单位的工程量"，且只与案例文件名对齐（文件名是短文本，命中才是真信号）
    for(const number of quantities)if(new RegExp(`(?:^|\\D)${number}(?:\\D|$)`).test(nameHay))score+=15;
    if(/监控|摄像/.test(query)&&/监控|摄像/.test(nameHay))score+=25;
    if(/高空/.test(query)&&/高空/.test(nameHay))score+=20;
    if(score>=80&&(!best||score>best.score))best={doc,items,score};
  }
  return best;
}

function projectCounts(text='') {
  const total=Number(text.match(/(\d+)\s*(?:个|路|台)?\s*点位/)?.[1]||0);
  const high=Number(text.match(/(?:含|其中)?\s*(\d+)\s*(?:个|路|台)?\s*(?:高空|高空抛物)[^，。；]*(?:摄像头|摄像机|点位)?/)?.[1]||0);
  return {total,high,normal:total&&high<=total?total-high:0};
}

function adaptCaseItems(items, query, doc) {
  const requested=projectCounts(query),original=projectCounts(`${doc.name} ${String(doc.text).slice(0,500)}`);
  if(!requested.total||requested.total===original.total)return items.map(x=>({...x}));
  return items.map(item=>{
    const x={...item};
    if(/高空.*摄像|摄像.*高空/.test(x.name)&&requested.high)x.qty=requested.high;
    else if(/摄像机|摄像头/.test(x.name)&&!/支架|防水盒|立杆/.test(x.name)&&requested.normal)x.qty=requested.normal;
    else if(/摄像机支架|枪机支架/.test(x.name))x.qty=requested.total;
    else if(/高空作业/.test(x.name)&&requested.high)x.qty=requested.high;
    return x;
  });
}

function parseAiObject(content) {
  const raw=String(content||'').trim();
  const unfenced=raw.replace(/^```(?:json)?\s*/i,'').replace(/\s*```$/,'').trim();
  const start=unfenced.indexOf('{'), end=unfenced.lastIndexOf('}');
  const candidates=[raw,unfenced,start>=0&&end>start?unfenced.slice(start,end+1):''].filter(Boolean);
  for(const candidate of [...new Set(candidates)]) try{return JSON.parse(candidate)}catch{}
  throw new Error('AI返回的JSON格式不完整');
}

function toArray(value) {
  return Array.isArray(value)?value:value&&typeof value==='object'?Object.values(value):value?[value]:[];
}

function normalizeAiQuote(parsed) {
  const roots=[parsed,parsed?.data,parsed?.result].filter(x=>x&&typeof x==='object');
  let items=[];
  for(const root of roots){
    for(const value of [root.items,root.quote_items,root.quoteItems,root.products,root.details,root['报价明细'],root['明细']]){
      const rows=toArray(value).filter(x=>x&&typeof x==='object'); if(rows.length){items=rows;break}
    }
    if(items.length)break;
    for(const group of toArray(root.systems||root.categories||root['系统'])) items.push(...toArray(group?.items||group?.products||group?.details).filter(x=>x&&typeof x==='object'));
    if(items.length)break;
  }
  const summary=roots.map(x=>x.summary||x.overview||x.description||x['概要']||x['说明']).find(Boolean)||'';
  const risks=roots.flatMap(x=>toArray(x.risks||x.warnings||x['风险'])).map(String);
  const questions=roots.flatMap(x=>toArray(x.questions||x.confirmations||x['待确认'])).map(String);
  const toCalc=x=>{if(typeof x==='string')return {item:'',formula:x,result:''};if(!x||typeof x!=='object')return null;return {item:String(x.item||x['项目']||x.name||''),formula:String(x.formula||x['计算']||x.process||x.calculation||''),result:String(x.result||x['结论']||x.conclusion||'')}};
  const calculations=roots.flatMap(x=>toArray(x.calculations||x['测算']||x.measurements)).map(toCalc).filter(x=>x&&(x.item||x.formula||x.result));
  const toAssumption=x=>{if(typeof x==='string')return {param:'',value:x,reason:''};if(!x||typeof x!=='object')return null;return {param:String(x.param||x['参数']||x.name||''),value:String(x.value??x['取值']??''),reason:String(x.reason||x['理由']||x.note||'')}};
  const assumptions=roots.flatMap(x=>toArray(x.assumptions||x['假设']||x.defaults||x.params)).map(toAssumption).filter(x=>x&&(x.param||x.value));
  items=items.map(x=>({
    category:String(x.category||x.system||x.type||x['分类']||x['系统']||'其他'),
    name:String(x.name||x.product||x.item||x['名称']||x['设备名称']||x['项目名称']||'待确认项目'),
    spec:String(x.spec||x.model||x.description||x['规格']||x['型号']||x['技术参数']||''),
    unit:String(x.unit||x['单位']||'项'),qty:numeric(x.qty??x.quantity??x['数量'])||1,
    cost:numeric(x.cost??x.cost_price??x['成本价']),price:numeric(x.price??x.unit_price??x['报价单价']??x['单价']),
    source:String(x.source||x['来源']||'AI建议'),
    reason:String(x.reason||x['理由']||x.remark||x['备注']||x.note||'')
  })).filter(x=>x.name);
  return {summary,calculations,assumptions,items,risks,questions};
}

function fallbackQuote(requirement='') {
  const findQty=(patterns)=>{for(const pattern of patterns){const m=requirement.match(pattern);if(m)return Number(m[1])||0}return 0};
  const counts=projectCounts(requirement);
  const cameras=counts.total||findQty([/(\d+)\s*(?:个|台|路)?\s*(?:监控|摄像头|摄像机)/i,/(?:监控|摄像头|摄像机)\s*(\d+)/i]);
  const high=counts.high;
  const aps=findQty([/(\d+)\s*(?:个|台|只)?\s*(?:AP|无线AP)/i,/(?:AP|无线AP)\s*(\d+)/i]);
  const items=[];
  const add=(category,name,spec,unit,qty,source='工程规则兜底')=>items.push({category,name,spec,unit,qty:Math.max(1,Math.round(qty||1)),cost:0,price:0,source});
  if(cameras){
    if(high)add('视频监控','高空抛物专用网络摄像机（型号待选）','变焦镜头、识别范围、安装高度及防护等级待确认','台',high,'需求数量识别');
    if(cameras-high>0)add('视频监控','红外网络摄像机（型号待选）','清晰度、焦距、室内/室外及防护等级待现场确认','台',cameras-high,'需求数量识别');
    add('视频监控','摄像机安装支架','按枪机/半球和安装环境选型','个',cameras);
    add('视频监控','室外防水盒','室外点位数量待现场复核','个',Math.max(high,Math.ceil(cameras*0.12)));
    if(high)add('视频监控','室外监控立杆及基础','高度、壁厚、基础及防雷要求待现场确认','套',Math.max(1,Math.ceil(high*0.6)));
    add('网络传输','24口PoE接入交换机','端口数量、上联带宽及PoE功率预算待选型','台',Math.ceil(cameras/20));
    add('网络传输','千兆光模块及光纤跳线','按接入交换机距离和光纤类型配置','对',Math.ceil(cameras/20));
    add('网络传输','核心/汇聚交换机','背板带宽、光口数量和管理功能待确认','台',1);
    add('存储与管理','网络硬盘录像机 NVR','通道数不低于摄像机数量，接入带宽和盘位待核算','台',1);
    add('存储与管理','监控级硬盘','容量按码率、路数和录像保存天数核算','块',Math.max(1,Math.ceil(cameras/10)));
    add('存储与管理','监控显示器','尺寸、数量及解码显示方式待确认','台',1);
    add('综合布线','六类非屏蔽网线','暂按每点90米估算，现场测量后调整','箱',Math.ceil(cameras*90/305));
    add('综合布线','PVC管槽及安装辅材','按点位路径暂估，含水晶头、标签、扎带等','批',1);
    add('综合布线','标准网络机柜','机柜高度、配电和散热按设备数量选型','台',1);
    add('综合布线','机柜PDU电源','插位数量和防雷要求待确认','个',1);
    if(high)add('施工服务','高空作业费','高空点位安装、登高设备及安全措施','点',high);
    add('施工服务','摄像机安装、布线及调试','含安装、线路施工、端接、系统联调和测试','点',cameras);
    add('施工服务','系统培训及竣工资料','含使用培训、点位表、账号交接和基础竣工资料','项',1);
  }
  if(aps)items.push({category:'无线网络',name:'无线AP（型号待选）',spec:'吸顶/面板、覆盖面积及并发量待确认',unit:'台',qty:aps,cost:0,price:0,source:'需求数量识别'});
  if(!cameras&&aps)items.push({category:'网络设备',name:'PoE交换机及网络配套',spec:'端口数量与PoE功率按最终设备选型核算',unit:'项',qty:1,cost:0,price:0,source:'工程规则兜底'});
  if(!cameras&&/全包|设备|施工|安装|调试/.test(requirement)){
    items.push({category:'综合布线',name:'线缆、管材及安装辅材',spec:'网线、电源线、管槽、水晶头及配套辅材',unit:'批',qty:1,cost:0,price:0,source:'规则兜底'});
    items.push({category:'施工服务',name:'安装、布线及系统调试',spec:'设备安装、线路施工、调试、测试及交付',unit:'项',qty:1,cost:0,price:0,source:'规则兜底'});
  }
  if(!items.length)add('其他','待确认弱电工程项目','暂未识别到标准工程量，请补充系统类型、数量和施工范围','项',1);
  return {summary:`AI返回格式不完整，已按弱电工程规则生成 ${items.length} 项可继续编辑的兜底清单。价格暂置为0，请从厂家产品库选型并复核。`,items,risks:['设备型号、PoE功率、存储容量和施工工程量尚未确认，不能直接作为最终报价。'],questions:['监控点位是室内还是室外，需要多少天录像存储？','摄像机清晰度、焦距和夜视方式有什么要求？','网线距离、机柜位置、取电条件和高空施工环境如何？']};
}

async function callDeepSeek(messages, { json = false, maxTokens = 4000, reasoningEffort = 'high' } = {}) {
  const apiKey = await unprotectSecret();
  if (!apiKey) throw new Error('尚未配置 DeepSeek API Key');
  const payload = { model: config.model || 'deepseek-flash', messages, stream:false, max_tokens:maxTokens, reasoning_effort:reasoningEffort };
  if (json) payload.response_format = { type:'json_object' };
  const response = await fetch('https://api.deepseek.com/chat/completions', { method:'POST', headers:{'Content-Type':'application/json','Authorization':`Bearer ${apiKey}`}, body:JSON.stringify(payload), signal:AbortSignal.timeout(180000) });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) throw new Error(data?.error?.message || `DeepSeek API 请求失败（${response.status}）`);
  return { content:data.choices?.[0]?.message?.content || '', usage:data.usage || null, model:data.model || payload.model, finishReason:data.choices?.[0]?.finish_reason || '' };
}

function stripTags(value=''){return String(value).replace(/<[^>]*>/g,'').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&quot;/g,'"').replace(/&#39;/g,"'").replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(_,c)=>String.fromCharCode(Number(c))).trim()}
function extractReferencePrices(text='') {
  const t=String(text||'').normalize('NFKC');
  const prices=[...t.matchAll(/[¥￥]\s*([\d,]{2,}(?:\.\d+)?)|([\d,]{3,}(?:\.\d+)?)\s*元/g)].map(m=>Number((m[1]||m[2]).replace(/,/g,''))).filter(n=>n>=20&&n<=500000);
  if(!prices.length)return null;
  prices.sort((a,b)=>a-b);
  return prices[Math.floor(prices.length/2)];
}
async function webSearch(query,limit=6){
  try{
    const response=await fetch(`https://www.so.com/s?q=${encodeURIComponent(query)}`,{headers:{'User-Agent':'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36','Accept-Language':'zh-CN,zh;q=0.9'},signal:AbortSignal.timeout(12000)});
    if(!response.ok)return [];
    const html=await response.text();
    const blocks=[...html.matchAll(/<li[^>]*class="[^"]*res-list[^"]*"[\s\S]*?<\/li>/g)].map(m=>stripTags(m[0]));
    const results=[];
    for(const b of blocks){if(b.length<10)continue;results.push({title:b.slice(0,60),price:extractReferencePrices(b)});if(results.length>=limit)break}
    return results;
  }catch{return []}
}
function extractModelCodes(text=''){
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/\s+/g,'');
  return [...new Set([...String(text||'').matchAll(/[A-Za-z]{1,5}-[A-Za-z0-9][A-Za-z0-9\-]{3,}/g)].map(m=>norm(m[0])))].filter(c=>c.length>=5).sort((a,b)=>b.length-a.length);
}
function matchCatalogProduct(item){
  // 产品目录以型号命名（海康清单无价格、锐捷为型号价），可靠信号是型号代码
  const codes=extractModelCodes(`${item?.name||''} ${item?.spec||''}`);
  const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s,;，；]/g,'');
  if(codes.length){
    for(const code of codes){
      const hits=(catalog.products||[]).filter(p=>{
      if(!(Number(p.price)>0||Number(p.cost)>0))return false;
      return norm(p.name).includes(code)||(p.sku&&norm(p.sku)===code)||norm(p.spec||'').includes(code);
      });
      if(hits.length){hits.sort((a,b)=>(Number(b.price)||0)-(Number(a.price)||0));return hits[0]}
    }
  }
  // 兜底：中文通用名与有价产品做二元组重合匹配（海康名称含“适配器/支架”等通用词）
  const itemName=norm(item?.name||'');
  const grams=t=>new Set([...t].slice(0,-1).map((_,i)=>t.slice(i,i+2)).filter(g=>/[\u4e00-\u9fa5]/.test(g)));
  const gi=grams(itemName);
  if(gi.size>=2&&itemName.length>=4){
    let best=null;
    for(const p of catalog.products||[]){
      if(!(Number(p.price)>0||Number(p.cost)>0))continue;
      const pn=norm(p.name);if(pn.length<4)continue;
      const gp=grams(pn);if(!gp.size)continue;
      let common=0;for(const g of gi)if(gp.has(g))common++;
      if(!common)continue;
      const score=common/Math.min(gi.size,gp.size);
      if(!best||score>best.score)best={p,score};
    }
    if(best&&best.score>=0.6)return best.p;
  }
  return null;
}
async function enrichItems(items){
  let catalogHits=0,webHits=0,costPriced=0,catalogOverrides=0;
  await Promise.all(items.map(async it=>{
    const p=matchCatalogProduct(it);
    if(p&&(Number(p.price)>0||Number(p.cost)>0)){
      const hadPrice=Number(it.price)>0;
      it.cost=Number(p.cost)||0;it.price=Number(p.price)||Number(p.cost)||0;
      it.source=`价格资料：${p.name}`.slice(0,80);
      const rawCode=String(p.spec||p.name||'').match(/[A-Za-z]{1,5}-[A-Za-z0-9][A-Za-z0-9\-]{3,}/)?.[0];
      if(rawCode&&!(it.spec||'').toUpperCase().includes(rawCode.toUpperCase())&&!(it.name||'').toUpperCase().includes(rawCode.toUpperCase()))it.spec=`${rawCode}｜${it.spec||''}`.replace(/｜$/,'').slice(0,120);
      if(hadPrice)catalogOverrides++;else catalogHits++;
    }
  }));
  // 有成本无报价的：按平价补上并标注需核（避免价格列空着没法汇总）
  items.forEach(it=>{
    if(!(Number(it.price)>0)&&Number(it.cost)>0){it.price=Number(it.cost);it.source=`${it.source||''}（厂家成本价，报价需加毛利）`.replace(/^（/,'（');costPriced++}
  });
  const pending=items.filter(it=>!(Number(it.price)>0)&&String(it.name||'').replace(/\s/g,'').length>=4);
  await Promise.all(pending.slice(0,10).map(async it=>{
    const results=await webSearch(`${it.name} ${it.spec||''} 京东 价格`.trim());
    const hit=results.find(r=>r.price);
    if(hit){it.price=hit.price;it.cost=Number(it.cost)||0;it.source=`联网参考价（待核）：${hit.title.slice(0,30)}`;webHits++}
  }));
  return {catalogHits,webHits,costPriced,catalogOverrides};
}

async function api(req, res, url) {
  if (req.method === 'GET' && url.pathname === '/api/health') {
    return send(res,200,{ok:true,local:true,keyConfigured:existsSync(keyFile),model:config.model,dataPath:dataDir,knowledgePath:config.knowledgePath,documents:knowledge.documents.length,cases:knowledge.documents.filter(d=>d.kind==='case').length,prices:knowledge.documents.filter(d=>d.kind==='price').length,products:catalog.products.length,formatProfile:config.formatProfile||''});
  }
  if (req.method === 'POST' && url.pathname === '/api/settings') {
    const body = await readJsonBody(req);
    if (body.clearKey && existsSync(keyFile)) await unlink(keyFile);
    if (body.apiKey) { const encrypted = await protectSecret(String(body.apiKey).trim()); await writeFile(keyFile, encrypted, 'utf8'); }
    if (body.model) config.model = String(body.model);
    config.updatedAt = new Date().toISOString(); await writeJson(configFile, config);
    return send(res,200,{ok:true,keyConfigured:existsSync(keyFile),model:config.model});
  }
  if (req.method === 'POST' && url.pathname === '/api/test-ai') {
    const result = await callDeepSeek([{role:'system',content:'只回复“连接成功”。'},{role:'user',content:'测试连接'}],{maxTokens:200,reasoningEffort:'low'});
    return send(res,200,{ok:true,message:result.content,model:result.model,usage:result.usage});
  }
  if (req.method === 'GET' && url.pathname === '/api/knowledge') return send(res,200,publicKnowledge());
  if (req.method === 'GET' && url.pathname === '/api/products') return send(res,200,{products:catalog.products,updatedAt:catalog.updatedAt,sources:catalog.sources||[],rawCount:catalog.rawCount||catalog.products.length,uniqueCount:catalog.uniqueCount||catalog.products.length,duplicateCount:catalog.duplicateCount||0,mergePolicy:catalog.mergePolicy||'same-model-latest-upload-wins'});
  if (req.method === 'POST' && url.pathname === '/api/products/rebuild') { const result=await buildProductCatalog(); return send(res,200,{ok:true,...result}); }
  if (req.method === 'POST' && url.pathname === '/api/knowledge/scan') {
    const body = await readJsonBody(req); const results = await scanKnowledge(body.path || config.knowledgePath);
    return send(res,200,{ok:true,indexed:results.length,...publicKnowledge()});
  }
  if (req.method === 'POST' && url.pathname === '/api/knowledge/reindex') {
    const existing=[...knowledge.documents];const results=[];
    for(const doc of existing) if(existsSync(doc.path)) results.push(await indexOne(doc.path,doc.kind,true));
    knowledge.updatedAt=Date.now();await writeJson(indexFile,knowledge);await buildProductCatalog();
    return send(res,200,{ok:true,indexed:results.length,...publicKnowledge()});
  }
  if (req.method === 'POST' && url.pathname === '/api/knowledge/upload') {
    let rawName=String(req.headers['x-file-name']||'file');try{rawName=decodeURIComponent(rawName)}catch{}
    const name=safeFilename(rawName); const kind=['case','price','reference'].includes(req.headers['x-file-kind'])?req.headers['x-file-kind']:'reference';
    if (!allowedExt.has(path.extname(name).toLowerCase())) throw new Error('暂只支持 xlsx、xls、csv、docx、txt、md');
    const folder=path.join(filesDir,kind); await mkdir(folder,{recursive:true}); const target=path.join(folder,`${Date.now()}-${name}`);
    await writeFile(target,await readBody(req)); const doc=await indexOne(target,kind); knowledge.updatedAt=Date.now(); await writeJson(indexFile,knowledge); if(kind==='price') await buildProductCatalog();
    return send(res,200,{ok:true,document:{...doc,text:undefined,chars:doc.text?.length||0},...publicKnowledge()});
  }
  if (req.method === 'POST' && url.pathname === '/api/format/analyze') {
    const cases=knowledge.documents.filter(d=>d.kind==='case'&&d.text).slice(-8);
    if(!cases.length) throw new Error('请先导入至少一份历史报价案例');
    const material=cases.map(d=>`【${d.name}】\n${d.text.slice(0,18000)}`).join('\n\n');
    const result=await callDeepSeek([{role:'system',content:'你是弱电工程报价模板分析师。根据历史报价表，归纳可重复使用的报价格式规则：抬头字段、明细列、费用分类、税务口径、人民币大写、说明条款、签章区、打印版式。不要抄录客户隐私，输出精炼的中文规则。'},{role:'user',content:material}],{maxTokens:5000,reasoningEffort:'low'});
    const profile=String(result.content||'').trim();if(!profile)throw new Error('AI未返回格式分析正文，原有规则未被覆盖');
    config.formatProfile=profile;config.updatedAt=new Date().toISOString();await writeJson(configFile,config);
    return send(res,200,{ok:true,profile:config.formatProfile,model:result.model,usage:result.usage});
  }
  if (req.method === 'POST' && url.pathname === '/api/ai/quote') {
    const started=Date.now(); const body=await readJsonBody(req); const query=`${body.requirement||''} ${body.projectName||''}`;
    const matched=findBestCase(query);
    if(matched&&matched.score>=60){
      const items=adaptCaseItems(matched.items,body.requirement||'',matched.doc);
      const sourceNames=[matched.doc.name,...new Set(items.map(x=>String(x.source||'').match(/厂家资料：([^；]+)/)?.[1]).filter(Boolean))];
      return send(res,200,{ok:true,strategy:'case-template',summary:`已匹配历史报价案例《${matched.doc.name}》，直接提取并生成 ${items.length} 项报价明细。数量已按当前需求适配；设备型号、厂家现价和现场工程量仍需人工复核。`,items,risks:['历史案例中的设备型号和价格可能已变化，提交客户前请用最新厂家价格资料复核。','录像保存天数、线路距离、安装高度和取电条件会影响最终数量与价格。'],questions:['录像需要保存多少天，是否要求全天候连续录像？','高空摄像头的安装高度、覆盖范围和施工条件是否与历史案例一致？','是否沿用案例中的海康威视设备，还是从当前厂家产品库重新选型？'],model:'历史案例模板引擎',usage:null,sources:sourceNames,matchedCase:{name:matched.doc.name,score:matched.score,itemCount:items.length},usedFallback:false,elapsedMs:Date.now()-started});
    }
    const docs=relevantDocuments(query);
    const context=docs.map(d=>`【${d.kind==='price'?'设备价格资料':d.kind==='case'?'历史报价案例':'参考资料'}：${d.name}】\n${relevantSnippet(d,query)}`).join('\n\n');
    const system=`你是弱电工程报价助手，按“先测算、后选型、再报价”的方法生成可人工复核的报价建议，推理过程必须可追溯。
工作流程：
1. 需求解析：提取给定条件；需求未给的工程参数（主码流码率、帧率、编码格式、供电方式、录像策略、存储方式、上墙模式等）采用行业默认值，并在 assumptions 中逐条声明取值与理由（如“400万H.265按4Mbps、25fps，画质与容量平衡点”）。
2. 工程测算（calculations，必须写出计算过程，这是选型依据）：
· 存储：单路日容量(GB)=码率×3600×24÷8÷1024；总需求(TB)=单路日容量×保存天数×路数÷1024；据此定录像机台数（注意单台接入路数与带宽上限）与每台硬盘数量（RAID5可用=(盘数-1)×单盘容量，留20%以上余量）。
· 网络：每节点端口数=摄像机路数+上联口；PoE功率=单台功耗×路数，对照整机PoE预算（余量≥30%）；路数×码率≥100Mbps时禁用百兆PoE。
· 显示：屏数→所需HDMI输出路数→解码器台数（每台HDMI路数×每路解码能力）。
· 传输：按节点到中心的估算距离定光缆长度，并注明需现场实测。
3. 选型拆项：按系统分类（前端设备/存储设备/网络设备/上墙显示/机房配套/平台软件/施工调试等，按项目实际系统调整）；已知品牌时给出典型型号或系列（如海康400万筒机DS-2CD3T46系列、32路8盘位录像机DS-9632N-I8系列、24口400W PoE交换机DS-3E2528P-HI系列、解码器DS-6916UD系列），spec必须以型号代码开头（如“DS-2CD3T46WDV3-L｜4MP｜H.265｜红外30m｜IP67”），型号不确定时写系列并标注“待选型确认”，严禁编造资料中没有的型号；每项必须写reason（选型理由，25字内，如“每节点1台，就近存25路”）。
4. 施工与辅材按点位或节点汇总，不逐点重复；明细最多30项。
价格规则：严禁编造资料中不存在的明确品牌价格；没有价格时填0并说明。锐捷/睿易设备报价单价优先取价格表中的“京东价”列（无京东价列时取一般渠道价/用户最低限价），海康设备取“价格”列。
待确认（questions）：每条写清后果，格式“若……则……+预算影响”（如“若要求6Mbps全彩夜视，硬盘需升至8TB，预算约+1.1万”）。
风险（risks）：写工程实施关键风险与缓解措施。
输出严格JSON对象：{"summary":"","calculations":[{"item":"","formula":"","result":""}],"assumptions":[{"param":"","value":"","reason":""}],"items":[{"category":"","name":"","spec":"","unit":"","qty":1,"cost":0,"price":0,"source":"","reason":""}],"risks":[""],"questions":[""]}
source字段说明控制在25字以内、spec控制在60字以内，避免输出过长。${config.formatProfile?`\n历史报价格式规则：${config.formatProfile}`:''}`;
    let result=null,aiError=null;
    for(const maxTokens of [8000,16000]){
      try{
        const attempt=await callDeepSeek([{role:'system',content:system},{role:'user',content:`项目：${body.projectName||'未命名'}\n需求：${body.requirement||''}\n\n可用知识资料：\n${context||'暂无已索引资料'}`}],{json:true,maxTokens,reasoningEffort:'low'});
        let parsed=null;try{parsed=parseAiObject(attempt.content)}catch{}
        if(parsed&&normalizeAiQuote(parsed).items.length){result=attempt;break}
        aiError=aiError||(attempt.finishReason==='length'?'AI输出被截断（配额不足）':'AI未返回可用明细');
        console.warn(`AI结果不完整（maxTokens=${maxTokens}${attempt.finishReason?',finish='+attempt.finishReason:''}），提高配额重试`);
      }catch(error){aiError=error.message;console.warn('DeepSeek调用失败：',aiError)}
    }
    let normalized,usedFallback=false;
    if(result){
      try{normalized=normalizeAiQuote(parseAiObject(result.content));if(!normalized.items.length)throw new Error('AI未返回明细')}catch(error){aiError=aiError||error.message;console.warn('AI结构化结果异常，启用规则兜底：',error.message);normalized=fallbackQuote(body.requirement||'');usedFallback=true}
    }else{normalized=fallbackQuote(body.requirement||'');usedFallback=true}
    // 价格增强：先对齐本地厂家产品库，仍未定价的走联网参考价；都查不到的留0并标记待核
    const enrichment=await enrichItems(normalized.items);
    const enrichNotes=[];
    if(enrichment.catalogHits)enrichNotes.push(`${enrichment.catalogHits} 项价格已按价格资料库对齐`);
    if(enrichment.catalogOverrides)enrichNotes.push(`${enrichment.catalogOverrides} 项价格已按价格资料库校准（资料库价优先，锐捷取京东价）`);
    if(enrichment.costPriced)enrichNotes.push(`${enrichment.costPriced} 项仅有成本价，已按平价暂填、报价需加毛利`);
    if(enrichment.webHits)enrichNotes.push(`${enrichment.webHits} 项已填联网参考价（需人工核实）`);
    if(aiError)enrichNotes.push('AI暂不可用，已按弱电工程规则生成基础清单，可重新点“AI辅助拆项”重试');
    if(enrichNotes.length){
      normalized.summary=`${normalized.summary||''}　【${enrichNotes.join('；')}】`.trim();
      normalized.risks=[...new Set([...(normalized.risks||[]),...enrichNotes.map(n=>n.replace('已填','已填'))])];
    }
    return send(res,200,{ok:true,...normalized,strategy:usedFallback?'rule-fallback':'ai-structured',model:result?.model||'工程规则引擎',usage:result?.usage||null,sources:docs.map(d=>d.name),usedFallback,aiError,enrichment,elapsedMs:Date.now()-started});
  }
  return send(res,404,{error:'接口不存在'});
}

async function serveStatic(req,res,url){
  let pathname=decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname);
  const target=path.resolve(dist,'.'+pathname);
  if(!target.startsWith(path.resolve(dist))) return send(res,403,'Forbidden','text/plain; charset=utf-8');
  try{const st=await stat(target);if(!st.isFile())throw new Error();res.writeHead(200,{'Content-Type':mime[path.extname(target)]||'application/octet-stream','Cache-Control':'no-store'});createReadStream(target).pipe(res)}
  catch{send(res,404,'Not Found','text/plain; charset=utf-8')}
}

if ((!catalog.products?.length) && knowledge.documents.some(d=>d.kind==='price')) await buildProductCatalog();

const server=http.createServer(async(req,res)=>{
  const url=new URL(req.url,`http://${req.headers.host||`${host}:${port}`}`);
  const startedAt=Date.now();
  try{if(url.pathname.startsWith('/api/'))await api(req,res,url);else await serveStatic(req,res,url)}
  catch(error){console.error(error);send(res,500,{error:error.message||'本地服务错误'})}
  finally{if(url.pathname.startsWith('/api/')){const ms=Date.now()-startedAt;try{appendFileSync(requestLogFile,`${new Date().toISOString()} ${req.method} ${url.pathname} -> ${res.statusCode} ${ms}ms\n`)}catch{}}}
});
server.listen(port,host,()=>console.log(`弱电报价工作台已启动：http://${host}:${port}`));

