const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const server=fs.readFileSync('server.mjs','utf8'),client=fs.readFileSync('dist/app.js','utf8');
const parse=new Function('crypto',server.slice(server.indexOf('function parseOfficeCells'),server.indexOf('async function buildProductCatalog'))+server.slice(server.indexOf('function quoteNumber'),server.indexOf('function reconcileList'))+';return parsePriceDocument')(crypto);
const quote=new Function(client.slice(client.indexOf('function quoteProduct('),client.indexOf('function addFromLibrary('))+';return quoteProduct')();
function sample(head,values){
  const row=(cells,n)=>'[/设备/row['+n+']] '+cells.map((x,i)=>String.fromCharCode(65+i)+n+'='+x).join('\t');
  const [product]=parse({kind:'price',name:'test',text:row(head,1)+'\n'+row(values,2)});
  assert(product);
  return quote({...product,origin:'vendor'});
}
const p=sample(['设备名称','品牌','技术参数','产品型号','单价'],['摄像机','海康威视','红外30米','DS-2CD1234','322']);
assert.equal(p.name,'摄像机');
assert.equal(p.spec,'海康威视 / DS-2CD1234');
assert.equal(p.price,322);
assert.equal(p.description,'红外30米');
assert.equal(sample(['型号','产品说明','价格'],['RG-EG105G V2','产品介绍：带机量100台','399']).spec,'RG-EG105G V2');
assert.equal(sample(['设备名称','参数说明','价格'],['支架','支持壁挂','20']).spec,'');
assert.equal(sample(['产品名称','品牌 / 型号','单价'],['摄像机','DS-2CD1234｜4MP｜红外30米','288']).spec,'DS-2CD1234');
assert.equal(quote({origin:'user',spec:'手工规格'}).spec,'手工规格');
console.log('Vendor mapping tests passed');
