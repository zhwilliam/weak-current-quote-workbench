/* 报价复核规则由本地服务和报价页面共用。只返回核对提示，不改工程量。 */
function quoteChecks(items, requirement='', market={}){
  const findings=[];
  function issue(group, message, rows=[]){
    findings.push({group,message,rows});
  }
  const groups=new Map(), missing=[],loss=[],unknown=[];
  const norm=v=>String(v??'').normalize('NFKC').toLowerCase().replace(/\s/g,'');
  items.forEach((x,i)=>{
    const n=i+1;
    if(!(x.qty>0&&x.price>0))missing.push(n);
    if(x.qty>0&&x.price>0){
      if(!(x.cost>0))unknown.push(n);
      else if(+x.price<+x.cost)loss.push(n);
    }
    if(!x.name)return;
    const k=JSON.stringify([x.name,x.spec,x.unit].map(norm));
    if(!groups.has(k))groups.set(k,[]);
    groups.get(k).push(n);
  });
  if(missing.length)issue('金额','数量或售价未填、为零或为负，请确认是否甲供、利旧或尚待询价。',missing);
  if(loss.length)issue('金额','售价低于成本，请核实折扣和含税口径。',loss);
  if(unknown.length)issue('成本','缺少有效成本，预计毛利可能偏高。',unknown);
  for(const rows of groups.values())if(rows.length>1)issue('重复','同名、同规格、同单位，核对是否分区计量。',rows);
  const names=items.map(x=>String(x.name||''));
  const has=re=>names.some(n=>re.test(n));
  const context=[requirement,...names].join(' ');
  const check=(pattern,label)=>{if(!has(pattern))issue('范围',label)};
  const scope=quoteChecks.resolveScope(requirement,market);
  const supply=scope==='仅供货',maintenance=scope==='运维服务',turnkey=scope==='包工包料';
  const place=String(market?.region||'');
  if(/万山|东澳岛|桂山岛|担杆岛|外伶仃岛|珠海.*海岛/.test(place+' '+requirement)){
    check(/海运|船运|船费/,'万山各岛项目请核实码头交货与船运，避免到场价重复计取海运。');
    check(/岛内转运|岛内搬运|二次运输|二次搬运/,'请另核岛内转运、包装及二次进场。海运系数只用于对应的码头间运费。');
  }
  if(/珠海|横琴|金湾|香洲|斗门|万山/.test(place)&&!supply){
    if(/海边|海岛|码头|临海|沿海|滨海|岸线/.test(context))check(/耐候|防腐|盐雾/,'沿海现场请核对箱体、立杆和紧固件防腐要求，以及恶劣天气下的施工安排。');
    if(/网线|信息点|综合布线/.test(context))check(/链路测试|信息点测试|布线测试|认证测试/,'按图纸核对信息点和链路测试是否已含，敷设工程量与采购损耗分开核算。');
  }
  if(has(/施工综合费/)&&has(/安装施工费|升降车|施工调试|安装、布线|布线费|安装调试费/))
    issue('重复','已有施工综合费，请确认其他安装、布线及登高费用是否已计入。');
  if(supply||turnkey)check(/运输|运杂|物流|配送|装卸/,'按交货地点核实运输、装卸和二次搬运是否已含。');
  if(supply&&has(/安装费|调试费|安装调试|安装、布线|安装施工费|施工综合费/))issue('范围','当前为仅供货，请核对清单中单列的安装调试费。');
  if(turnkey){
    check(/验收|培训|移交/,'核对检测验收、培训及竣工资料移交费用。');
    check(/备件|备品|售后|质保/,'核实质保期、备品备件及售后响应是否已计入综合价。');
  }
  if(maintenance){
    check(/巡检|检修|故障|维修|维保|运维/,'核实巡检频次、故障响应时限、驻场与人工费用。');
    check(/备件|更换|备品/,'确认设备维修更换和备件由哪一方承担，避免与免费质保重叠。');
    if(!market?.months&&!/[0-9]+ *(?:个?月|年)/.test(requirement))issue('范围','未明确服务期，请核对起止日期和计费月数。');
  }
  if(maintenance||/专线|租赁|网络租用/.test(context)){
    check(/专线费|专线租|线路租|网络租|链路租/,'确认运营商专线按条、按月还是包年计费，核对开通费和甲方直付部分。');
    if(/视频|监控|前端|管道|室外/.test(context))check(/电费|管道租/,'核对前端电费和管道租赁由谁承担。');
  }
  if(/国标接入|28181|平台接入|平台对接|联网对接|平台扩容/.test(context)){
    check(/接入授权|许可|通道授权|点位授权/,'核对平台现有授权余量、增购通道和授权期限。');
    check(/平台对接|联调|接入调试/,'核对原平台厂商配合、接口联调和接入验收的费用边界。');
  }
  if(/监控|摄像机|摄像头|球机|枪机|视频安防/.test(context)){
    if(!supply&&!maintenance){
      check(/调试|联调|安装|施工/,'确认安装、调试、验收和移交是否含在设备综合价内。');
      if(/室外|户外|周界|立杆|园区|道路/.test(context)){
        check(/设备箱|防水箱|配电箱|控制箱|抱杆箱/,'核对室外设备箱、供电及防水接头是否已含。');
        check(/防雷|浪涌|接地/,'确认防雷与接地的承包范围及既有条件。');
        if(/立杆/.test(context))check(/基础|预埋/,'核对立杆是否包含基础、预埋件和地面恢复。');
      }
      if(/高空|登高|升降车|吊装/.test(context))check(/升降|登高|吊装|高空作业/,'复核高空作业设备、进退场及台班是否已含。');
      if(/光纤|光缆|光模块/.test(context)){
        check(/熔接|成端|预端接/,'确认光纤端接、熔接与测试是否已含或使用预端接。');
        check(/跳纤|光纤跳线|尾纤|终端盒|ODF/i,'复核两端配线、跳纤和终端盒。');
        check(/光模块|收发器|光口/,'确认链路两端光接口及模块是否随设备提供。');
      }
    }
    if(!maintenance&&/录像|保存|存储/.test(requirement)&&!/利旧存储|云存储|不录像/.test(requirement))
      check(/硬盘(?!录像机)|存储阵列|存储服务器|云存储|存储卡|磁盘阵列/,'有录像需求，未见独立存储介质，请确认内置盘、利旧或另购。');
  }
  if(has(/安装.*布线|布线.*安装|包工包料/)&&has(/线路敷设|穿线费|布线费|网线敷设/))
    issue('重复','同时出现安装布线综合项和独立布线费，请核对施工范围。');
  if(items.some(x=>/光纤|终端盒/.test(x.name)&&/(?:包含|已含|含)熔接/.test(x.name+' '+x.spec)&&!/不含熔接/.test(x.name+' '+x.spec))&&has(/^光纤熔接|^熔接费/))
    issue('重复','光纤综合项可能已含熔接，请核对单列费用。');
  return findings;
}
quoteChecks.resolveScope=function(requirement='',market={}){
  if(market?.scope&&market.scope!=='按需求判断')return market.scope;
  if(/仅供货|只供货|仅设备|不含施工|甲方施工/.test(requirement))return '仅供货';
  if(/交钥匙|包工包料|总包/.test(requirement))return '包工包料';
  if(/运维项目|维护服务|维保项目|纯运维|仅维保/.test(requirement))return '运维服务';
  return '按需求判断';
};
if(typeof module!=='undefined')module.exports=quoteChecks;
