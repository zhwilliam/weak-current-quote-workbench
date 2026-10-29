// 附件解析：图纸（DXF/DWG 文件名结构）、文字清洗
// Excel 与 PDF 的解析在 server.mjs 内复用既有 officecli / pdfjs 能力，
// 本模块只放「不依赖外部进程」的纯解析逻辑，便于单独测试。

/* ---------------- MTEXT 富文本清洗 ---------------- */
// DXF 的 MTEXT 会带格式标记：
//   {\fSimHei|b0|i0|c134|p2;\C6;铜排}   → 铜排
//   \P 换行  \~ 不间断空格  \\ 转义反斜杠  \U+XXXX Unicode
export function cleanMtext(input = '') {
  let s = String(input);
  // 去掉字体/颜色/高度等格式块前缀 {\fSimHei|b0|i0|c134|p2;
  s = s.replace(/\{\\[^;]*;/g, '');
  // 去掉独立的颜色/字高控制码 \C6;  \H2.5x;  \A1;  \c134;
  s = s.replace(/\\([CcHhAaFfWwQqTt][^;\\]*;)/g, '');
  // 段落换行与特殊符号
  s = s.replace(/\\P/g, '\n').replace(/\\~/g, ' ').replace(/\\\\/g, '\\');
  // \U+4E2D 形式的 Unicode 转义
  s = s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
  // 去掉残余花括号
  s = s.replace(/[{}]/g, '');
  // 合并空白
  return s.replace(/[ \t ]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
}

/* ---------------- DXF 解析 ---------------- */
// DXF 是「组码行 + 值行」成对出现的文本格式。
// 只取对我们有用的实体：
//   TEXT / MTEXT → 图上所有文字标注（图名、楼层、设备标注、图签）
//   LAYER        → 图层名（专业分类：弱电-监控 / 门禁 / 桥架 …）
//   INSERT       → 块引用名（常是设备图例名，如"半球摄像机"）
export function parseDxf(raw = '') {
  const lines = String(raw).split(/\r?\n/);
  const texts = [];
  const layers = new Set();
  const blocks = new Set();
  const blockDefs = new Set();
  let entity = null;
  let inBlocksSection = false;

  for (let i = 0; i < lines.length - 1; i += 2) {
    const code = lines[i].trim();
    const value = lines[i + 1];
    if (code === '') { i -= 1; continue; } // 容错：跳过空行造成的错位

    if (code === '0') {
      entity = value.trim();
      continue;
    }
    if (entity === 'SECTION' && code === '2') {
      inBlocksSection = value.trim() === 'BLOCKS';
      continue;
    }
    if (entity === 'ENDSEC') { inBlocksSection = false; continue; }

    if (entity === 'LAYER' && code === '2') {
      const name = value.trim();
      if (name) layers.add(name);
      continue;
    }
    if (inBlocksSection && entity === 'BLOCK' && code === '2') {
      const name = value.trim();
      if (name) blockDefs.add(name);
      continue;
    }
    // TEXT / MTEXT 的正文在组码 1；MTEXT 还可能把长文分段放在 3
    if ((entity === 'TEXT' || entity === 'MTEXT' || entity === 'ATTRIB') && code === '1') {
      const t = cleanMtext(value);
      if (t) texts.push(t);
      continue;
    }
    if (entity === 'INSERT' && code === '2') {
      const name = value.trim();
      if (name) blocks.add(name);
    }
  }

  return { texts, layers: [...layers], blocks: [...blocks] };
}

/* ---------------- 图纸文字 → 结构化摘要 ---------------- */
// 从散乱的图纸文字里捞出对报价有用的信号：
//   楼层、栋号、系统类型、点位数量、图名、图号
// 楼层：必须带"层"字或 F 后缀，且数字位数受限，避免把型号（B800、B50237）误判成楼层
const FLOOR_RE = /(地下\s*\d{1,2}\s*层|[Bb]\d{1,2}\s*[Ff]层?|\d{1,2}\s*[Ff](?![A-Za-z0-9])|\d{1,3}\s*层)/g;
const BUILDING_RE = /(\d{1,3}\s*[#号]\s*[栋楼]|[A-Za-z]\s*栋|\d{1,3}\s*栋|[一二三四五六七八九十]\s*号楼)/g;
const SYSTEM_RE = /(视频监控|监控|摄像|门禁|道闸|停车|车位引导|可视对讲|对讲|网络|无线|WIFI|WiFi|AP|广播|音柱|音箱|消防|报警|门禁|布线|桥架|机柜|弱电箱|机房|UPS|配电|LED|拼接屏|信息发布)/g;
const QTY_RE = /(\d+)\s*(个|路|台|套|只|点位|处|米|m|M)/g;
const SHEET_NO_RE = /(?:图\s*号|图纸编号|图号)[:：]?\s*([A-Za-z]{1,4}[-－]?\d{1,4}[A-Za-z]?)/;
const SHEET_NAME_RE = /([一-龥A-Za-z0-9（）()·\-\s]{4,30}(?:平面图|系统图|布线图|原理图|大样图|布置图|设计说明|图例|总平面图))/;

export function summarizeDrawingTexts(texts = [], layers = [], blocks = []) {
  const all = texts.join(' \n ');
  const uniq = (arr) => [...new Set(arr.map((x) => String(x).trim()).filter(Boolean))];

  const floors = uniq((all.match(FLOOR_RE) || []).map((s) => s.replace(/\s+/g, '')));
  const buildings = uniq(all.match(BUILDING_RE) || []);
  const systems = uniq(all.match(SYSTEM_RE) || []);
  // 点位数量：取“数字+单位”里数字最大的一批，避免把图号、比例当成点位
  const qtyHits = [...all.matchAll(QTY_RE)]
    .map((m) => ({ n: Number(m[1]), unit: m[2], raw: m[0] }))
    .filter((x) => x.n > 0 && x.n <= 20000)
    .sort((a, b) => b.n - a.n)
    .slice(0, 12);

  const sheetNo = (all.match(SHEET_NO_RE) || [])[1] || '';
  const sheetName = (all.match(SHEET_NAME_RE) || [])[0]?.trim() || '';

  return {
    floors,
    buildings,
    systems,
    quantities: qtyHits.map((x) => x.raw),
    sheetNo,
    sheetName,
    layers: layers.slice(0, 60),
    blocks: blocks.slice(0, 40),
    textCount: texts.length,
  };
}

/* ---------------- DWG 文件名 / 目录结构摘要 ---------------- */
// 不解析 DWG 内容时的兜底：文件名本身就含大量工程信息。
export function summarizeDwgNames(names = []) {
  const norm = names.map((n) => String(n).replace(/\.dwg$/i, '').trim());
  const join = norm.join(' \n ');
  const uniq = (arr) => [...new Set(arr.map((x) => String(x).trim()).filter(Boolean))];
  return {
    count: norm.length,
    floors: uniq(join.match(FLOOR_RE) || []).map((s) => s.replace(/\s+/g, '')),
    buildings: uniq(join.match(BUILDING_RE) || []),
    systems: uniq((join.match(SYSTEM_RE) || [])),
    kinds: uniq(norm.map((n) => (n.match(/(平面图|系统图|布线图|原理图|大样图|布置图|设计说明|图例|详图|目录)/) || [])[1]).filter(Boolean)),
    samples: norm.slice(0, 30),
  };
}

/* ---------------- 从文件路径推断附件类型 ---------------- */
export function attachmentTypeOf(ext = '') {
  const e = String(ext).toLowerCase();
  if (['.xlsx', '.xls', '.csv'].includes(e)) return 'list';
  if (['.pdf', '.dwg', '.dxf', '.jpg', '.jpeg', '.png', '.webp', '.bmp'].includes(e)) return 'drawing';
  return 'unknown';
}
