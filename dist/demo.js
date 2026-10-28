const $ = selector => document.querySelector(selector);
const toast = text => { const box=$('#demoToast'); box.textContent=text; box.classList.add('show'); clearTimeout(toast.timer); toast.timer=setTimeout(()=>box.classList.remove('show'),2200); };

$('#openProductDrawer').addEventListener('click',()=>{$('#productDrawer').classList.add('open');$('#drawerBackdrop').classList.add('open')});
const closeDrawer=()=>{$('#productDrawer').classList.remove('open');$('#drawerBackdrop').classList.remove('open')};
$('#closeProductDrawer').addEventListener('click',closeDrawer);
$('#drawerBackdrop').addEventListener('click',closeDrawer);

$('#densityToggle').addEventListener('click',event=>{document.body.classList.toggle('compact');event.currentTarget.textContent=document.body.classList.contains('compact')?'舒适模式':'紧凑模式';toast(document.body.classList.contains('compact')?'已切换为紧凑表格':'已切换为舒适表格')});

$('#aiDemoButton').addEventListener('click',event=>{const button=event.currentTarget;button.disabled=true;button.textContent='分析中…';setTimeout(()=>{button.disabled=false;button.textContent='重新拆项';button.closest('.ai-command').classList.add('result-visible');toast('AI 已识别 5 类报价项目（Demo）')},650)});

document.querySelectorAll('[data-demo-add]').forEach(button=>button.addEventListener('click',()=>{button.textContent='已加入';button.disabled=true;toast('已加入当前报价（Demo，不写入正式数据）')}));
document.querySelectorAll('.filter-row button').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.filter-row button').forEach(item=>item.classList.remove('active'));button.classList.add('active')}));
document.querySelectorAll('.rail-nav button').forEach(button=>button.addEventListener('click',()=>{document.querySelectorAll('.rail-nav button').forEach(item=>item.classList.remove('active'));button.classList.add('active');toast(`${button.querySelector('b').textContent}：Demo 仅展示报价编制页面`)}));
