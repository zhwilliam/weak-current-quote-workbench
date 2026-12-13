/* 报价复核规则由本地服务和报价页面共用。只返回核对提示，不改工程量。 */
function quoteChecks(items, requirement=''){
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
  if(/监控|摄像机|摄像头|球机|枪机|视频安防/.test(context)){
    if(!/仅供货|仅设备|不含施工|甲方施工/.test(requirement)){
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
    if(/录像|保存|存储/.test(requirement)&&!/利旧存储|云存储|不录像/.test(requirement))
      check(/硬盘(?!录像机)|存储阵列|存储服务器|云存储|存储卡|磁盘阵列/,'有录像需求，未见独立存储介质，请确认内置盘、利旧或另购。');
  }
  if(has(/安装.*布线|布线.*安装|包工包料/)&&has(/线路敷设|穿线费|布线费|网线敷设/))
    issue('重复','同时出现安装布线综合项和独立布线费，请核对施工范围。');
  if(items.some(x=>/光纤|终端盒/.test(x.name)&&/(?:包含|已含|含)熔接/.test(x.name+' '+x.spec)&&!/不含熔接/.test(x.name+' '+x.spec))&&has(/^光纤熔接|^熔接费/))
    issue('重复','光纤综合项可能已含熔接，请核对单列费用。');
  return findings;
}
if(typeof module!=='undefined')module.exports=quoteChecks;
