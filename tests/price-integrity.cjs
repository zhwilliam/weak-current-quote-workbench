const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const code=fs.readFileSync('server.mjs','utf8');
const part=(a,b)=>code.slice(code.indexOf(a),code.indexOf(b,code.indexOf(a)));
const lib=part('function parseOfficeCells','async function buildProductCatalog')
  +part('function parseAiObject','function fallbackQuote')
  +part('function mergedProducts','const SKIP_NAME')
  +part('function caseCategory','function normalizedCaseText')
  +part('function modelKeys','function auditQuote')
  +part('function detectListHeader','// ---- 统一入口')
  +part('function restoreVendorFields','restoreVendorFields(catalog.products');
const testApi=new Function('crypto','catalog','userProducts',lib+
  ';function extractOffice(file){return file};return {parsePriceDocument,restoreVendorFields,priceIndex,reliableProduct,enrichItems,reconcileList,analyzeListFile,normalizeAiQuote}');
const catalog={products:[]};
const custom={name:'机柜整理',spec:'机柜理线，含标识、配件',unit:'次',price:250,cost:100};
const api=testApi(crypto,catalog,{products:[custom]});
const text=(...rows)=>rows.map((cells,i)=>'[/设备/row['+(i+1)+']] '+cells.map((x,j)=>String.fromCharCode(65+j)+(i+1)+'='+x).join('\t')).join('\n');
const doc={kind:'price',name:'报价',text:text(
  ['产品名称','产品型号','单位','采购单价','报价单价','物料代码','施工单价'],
  ['屏幕','DS-X888','台','83','','123456789','50'],
  ['网关','DS-Y888 V2','台','100','100','123456790','100'],
  ['枪机','DS-Z888(4mm)','台','80','125','123456791','25']
)};
const products=api.parsePriceDocument(doc);
assert.deepEqual(products.map(x=>x.price),[0,100,125]);
assert.equal(products[0].priceMissing,true);
assert.equal(products[0].cost,83);
catalog.products=products.map(x=>({...x,price:x.price||x.cost,saleColumn:undefined}));
api.restoreVendorFields(catalog.products,[doc]);
assert.deepEqual(catalog.products.map(x=>x.price),[0,100,125]);
const index=api.priceIndex();
const match=(spec,unit='台')=>api.reliableProduct({name:'设备',spec,unit},index);
assert.equal(match('DS-Z888(4mm)').price,125);
assert.equal(match('123456791').price,125);
assert.equal(match('DS-X888').cost,83);
assert.equal(match('DS-Y888 V2').price,100);
for(const spec of ['DS-Z888(6mm)','DS-Z888','DS-Y888 V3','DS-Y888','兼容 DS-X888','DS-X888-L'])assert.equal(match(spec),null);
assert.equal(match('DS-Z888(4mm)','套'),null);
(async()=>{
  const normalized=api.normalizeAiQuote({items:[custom,{...custom,spec:'机柜理线，不含标识、配件'},{name:'摄像机',description:'红外30米',qty:1}]});
  await api.enrichItems(normalized.items);
  assert.equal(normalized.items[0].spec,custom.spec);
  assert.equal(normalized.items[0].price,250);
  assert.equal(normalized.items[1].price,0);
  assert.equal(normalized.items[2].spec,'');
  assert.equal(normalized.items[2].reason,'红外30米');
  const imported=await api.analyzeListFile(text(
    ['设备/项目名称','型号及规格','单位','工程量','设备单价（元）','安装单价','合价（元）'],
    ['枪机','DS-Z888(4mm)','台','2','90','30','240'],
    ['网关','DS-Y888 V2','台','待定','100','',''],
    ['屏幕','DS-X888','台','2~5','','',''],
    ['电源','DC-012','个','4','','20','400'],
    ['配件','DK-111','个','2','0','','200']
  ),'测试清单');
  assert.equal(imported.columns.model,'型号及规格');
  assert.equal(imported.columns.qty,'工程量');
  assert.equal(imported.summary.missingQty,2);
  assert.equal(imported.summary.totalAmount,640);
  const thirds=await api.analyzeListFile(text(
    ['设备名称','单位','数量','合价'],['接线盒','个','3','100']
  ),'反算清单');
  assert.equal(thirds.items[0].deviceUnit,33.33333333);
  assert.equal(thirds.summary.totalAmount,100);
  const result={items:[],risks:[]};
  api.reconcileList(result,[{...imported,type:'list',name:'测试清单'}],false);
  await api.enrichItems(result.items);
  const rows=result.items;
  assert.equal(rows[0].price,90);
  assert.equal(rows[0].cost,80);
  assert.equal(rows[1].price,30);
  assert.equal(rows[1].cost,0);
  assert.equal(rows[1].optional,false);
  assert.equal(rows[2].qty,0);
  assert.equal(rows[3].qty,0);
  assert.equal(rows[3].price,0);
  assert.equal(rows[3].cost,83);
  assert.equal(rows[4].price,100);
  assert.equal(rows[5].optional,true);
  assert.equal(rows[6].price,0);
  const combined=await api.analyzeListFile(text(
    ['设备名称','设备型号','单位','数量','综合单价','施工单价'],['枪机','DS-Z888(4mm)','台','1','120','30']
  ),'综合报价');
  assert.equal(combined.summary.totalAmount,120);
  assert.equal(combined.items[0].combined,true);
  api.reconcileList(result,[{...combined,type:'list',name:'综合报价'}],true);
  assert.equal(result.items[1].optional,true);
  api.reconcileList(result,[{type:'list',name:'旧缓存',items:[{name:'枪机',qty:1,deviceUnit:120,laborUnit:30,priceSource:'按合价÷数量反算'}]}],true);
  assert.equal(result.items[1].optional,true);
  console.log('Price integrity tests passed');
})().catch(error=>{console.error(error);process.exitCode=1});
