// 离线摘录。每组资料独立展示，不将公开价格写入项目或成交库。
const zhPriceGuide = (() => {
  const bulletin='https://zjj.zhuhai.gov.cn/attachment/0/446/446935/3958689.pdf';
  const groups={
    materials:{
      tab:'材料信息价',tag:'不含税 · 到工地',date:'2026 年 10 月刊 · 11 月 12 日发布',
      source:'珠海市住建局 · 工程造价信息，第 19 页',url:bulletin+'#page=19',
      note:'当期市场综合价通常已考虑包装、运杂及采保费用。桥架未计防火涂层。请结合品牌、交货条件和最新询价核实。',
      label:'参考单价',
      rows:[
        ...[[0.75,3.62],[1,4.29],[1.5,6.06],[2.5,9.26],[4,14.40],[6,20.89]]
          .map(([mm,price])=>['三芯电源线','RVV 3×'+mm+' mm²','米',price]),
        ['阻燃双绞线','ZR-RVS 2×1.5 mm²','米',3.38],
        ['阻燃双绞线','ZR-RVS 2×2.5 mm²','米',5.31],
        ['镀锌电线管','DN16×1.2','米',2.62],
        ['镀锌电线管','DN20×1.5','米',4.31],
        ['镀锌电线管','DN25×1.5','米',5.21],
        ['镀锌槽式桥架','100×100 · 厚 1.0 mm','米',22.21],
        ['镀锌槽式桥架','100×200 · 厚 1.2 mm','米',39.17]
      ]
    },
    limits:{
      tab:'维修采购限价',tag:'不含税 · 项目上限',date:'2026 年 9 月 17 日',
      source:'香洲区 · 南航通航询比公告，第 43–46 项',url:'https://www.gdebidding.com/nhzcgg/206481.jhtml',
      note:'仅适用于该框架采购。安装调试按“项”报价，不能直接换成每台或每点费用。工日限价不能视作工人实发日薪。',
      label:'限价',
      rows:[
        ['监控摄像头安装调试','第 43 项','项',530.97],
        ['门禁摄像头安装调试','第 44 项','项',530.97],
        ['光纤熔接','第 45 项','芯',26.55],
        ['弱电及网络综合布线服务','第 46 项','工日',530.97]
      ]
    },
    history:{
      tab:'历史中标案例',tag:'单项税口径未注明',date:'2023 年 11 月 24 日',
      source:'珠海市社会发展研究所 · 视频监控项目采购结果',url:'https://www.gdebidding.com/zbjggg/146030.jhtml',
      note:'该项目另列设备安装、集成及综合线路铺设费。同型号网线同时有按米和按批的记录，两者不可直接换算。请重新核实当期价格。',
      label:'中标单价',
      rows:[
        ['六类网线','宇洪 TDX60C-UNU4PVN-GYBA','米',2.28,'26,000 米'],
        ['六类非屏蔽网线','宇洪 TDX60C-UNU4PVN-GYBA','批',4371.84,'1 批'],
        ['电源线','宇洪 RVV 3×1.5','米',4.75,'1,350 米'],
        ['光缆','宇洪 GDX401-B1dPE-12','米',1.98,'800 米'],
        ['PVC 线管','联塑 25 mm × 2.0','米',3.30,'13,000 米'],
        ['六类非屏蔽网络配线架','宇洪 TPX60C-UK1U024-BK · 24 口','个',407,'8 个'],
        ['镀锌铁线槽','明大 200×100×1.5','米',66,'600 米']
      ]
    },
    sea:{
      tab:'万山海运试算',tag:'不含税 · 码头到码头',date:'2026 年 10 月刊 · 11 月 12 日发布',
      source:'珠海市住建局 · 海上运费参考价格，第 28 页',url:bulletin+'#page=28',
      note:'从港珠澳大桥 1 号营地码头发运。岛内二次运输和海运包装人工、材料另核。未列岛屿或材料请单独询价。'
    }
  };
  const islands={'东澳岛':1,'大万山岛':1.1,'担杆岛':1.6,'外伶仃岛':1.5,'桂山岛':0.9};
  const freight=[
    ['zhWeight','电线、电缆、金属管材','吨',120],
    ['zhVolume','桥架、塑料管材、配电箱','立方米',166],
    ['zhSmall','小五金等零星材料','吨',180]
  ];
  const normalize=s=>String(s).normalize('NFKC').toLowerCase().replace(/[×＊*]/g,'x').replace(/[\s-]/g,'');
  function matches(row,query){
    const text=normalize(row.slice(0,3).join(' '));
    return query.trim().split(/\s+/).every(q=>text.includes(normalize(q)));
  }
  function subtotal(price,qty){
    if(qty===''||qty==null||!Number.isFinite(+qty)||+qty<0)return null;
    const cents=Math.round(price*100)*Number(qty);
    return Number.isSafeInteger(Math.round(cents))?Math.round(cents+1e-7)/100:null;
  }
  function seaCost(island,amounts){
    if(!Object.hasOwn(islands,island)||amounts.length!==freight.length)return null;
    if(amounts.some(n=>!Number.isFinite(n)||n<0))return null;
    const base=amounts.reduce((a,n,i)=>a+n*freight[i][3],0);
    // 各类运费加总后只乘一次海运系数，最终金额取整到分。
    return subtotal(islands[island],base);
  }
  return {groups,islands,freight,matches,subtotal,seaCost};
})();

function openZhPrices({display,body,esc,money}){
  const {groups,islands,freight,matches,subtotal,seaCost}=zhPriceGuide;
  const amounts=new Map();
  const tabs=Object.entries(groups).map(([key,g])=>'<button type="button" data-zh-tab="'+key+'">'+g.tab+'</button>').join('');
  display('珠海价格参考','<section id="zhPrices" class="no-print">'+
    '<div class="zh-nav" role="group" aria-label="选择参考类型">'+tabs+'</div>'+
    '<div class="zh-source"></div>'+
    '<div class="zh-filter"><input id="zhSearch" type="search" aria-label="搜索当前分类" placeholder="在当前分类搜索品名或规格"><span id="zhCount"></span></div>'+
    '<div class="zh-content"></div>'+
    '<footer>仅供内部试算，关闭窗口后清空。不会修改报价单或参与历史成交价统计。</footer></section>');
  const root=body.querySelector('#zhPrices');
  const find=s=>root.querySelector(s),search=find('#zhSearch'),content=find('.zh-content');
  function field(id,label){
    return '<input id="'+id+'" aria-label="'+esc(label)+'" type="number" step="any" min="0" inputmode="decimal" value="'+(amounts.get(id)??'')+'" placeholder="0">';
  }
  function number(input){
    return input.validity.valid?Number(input.value):NaN;
  }
  function showRows(key){
    const g=groups[key];
    const rows=g.rows.map(([name,spec,unit,price,sample],i)=>{
      if(!matches(g.rows[i],search.value))return '';
      const id='zh-'+key+i;
      return '<tr><td><b>'+esc(name)+'</b><small>'+esc(spec)+'</small></td>'+
        (sample?'<td>'+sample+'</td>':'')+'<td>'+money(price)+' / '+unit+'</td>'+
        '<td>'+field(id,name+spec+' 试算数量（'+unit+'）')+'</td>'+
        '<td><output for="'+id+'">—</output></td></tr>';
    }).filter(Boolean);
    find('#zhCount').textContent=rows.length+' / '+g.rows.length+' 条';
    content.innerHTML=rows.length?'<div class="zh-grid"><table><thead><tr><th>品名与规格</th>'+
      (key==='history'?'<th>原采购量</th>':'')+'<th>'+g.label+'</th><th>试算数量</th><th>试算金额</th></tr></thead>'+
      '<tbody id="zhRows">'+rows.join('')+'</tbody></table></div>':'<p class="zh-empty">当前分类没有匹配项，请换关键词或分类。</p>';
    g.rows.forEach((row,i)=>{
      const input=find('#zh-'+key+i);
      if(!input)return;
      const update=()=>{
        const n=number(input);
        if(Number.isFinite(n))amounts.set(input.id,input.value);
        const sum=subtotal(row[3],n);
        input.closest('tr').querySelector('output').value=sum===null?'请核对数量':input.value?money(sum):'—';
      };
      input.oninput=update;
      update();
    });
  }
  function showSea(){
    content.innerHTML='<div class="zh-voyage"><label>目的岛屿<select id="zhIsland">'+
      Object.entries(islands).map(([name,k])=>'<option value="'+name+'">'+name+' · × '+k+'</option>').join('')+
      '</select></label><div><span>海运参考金额</span><output id="zhSeaTotal" aria-live="polite"></output></div></div>'+
      '<div class="zh-cargo">'+freight.map(([id,name,unit,price])=>'<label>'+name+
        '<small>'+price+' 元 / '+unit+'</small>'+field(id,name+'（'+unit+'）')+'<span>'+unit+'</span></label>').join('')+'</div>'+
      '<p>桥架与管材按外形计体积，其他带包装的体积类货物按外包装计算。每件货物只归入一类。</p>'+
      '<div id="zhEquation"></div>';
    const dest=find('#zhIsland');
    dest.value=amounts.get('island')||'东澳岛';
    const inputs=freight.map(([id])=>find('#'+id));
    const update=()=>{
      amounts.set('island',dest.value);
      inputs.forEach(input=>{if(input.validity.valid)amounts.set(input.id,input.value)});
      const values=inputs.map(number);
      const total=seaCost(dest.value,values);
      find('#zhSeaTotal').value=total===null?'请核对数量':money(total);
      find('#zhEquation').textContent=total===null?'材料数量应为非负数。':
        '（'+values.map((n,i)=>n+' × '+freight[i][3]).join(' + ')+'）× '+islands[dest.value]+' = '+money(total);
    };
    inputs.forEach(input=>input.oninput=update);
    dest.onchange=update;
    update();
  }
  const buttons=root.querySelectorAll('[data-zh-tab]');
  function select(key){
    const g=groups[key];
    buttons.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.zhTab===key)));
    find('.zh-source').innerHTML='<div><strong>'+g.tag+'</strong><span>'+g.date+'</span>'+
      '<a href="'+g.url+'" target="_blank" rel="noopener noreferrer">'+g.source+' ↗</a></div><p>'+g.note+'</p>';
    find('.zh-filter').hidden=key==='sea';
    search.value='';
    search.oninput=key==='sea'?null:()=>showRows(key);
    if(key==='sea')showSea();
    else showRows(key);
  }
  buttons.forEach(b=>b.onclick=()=>select(b.dataset.zhTab));
  select('materials');
}
if(typeof module!=='undefined')module.exports=zhPriceGuide;
