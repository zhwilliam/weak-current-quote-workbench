// DeepSeek 视觉（deepseek-flash）图片理解：图片压缩、提示词、结果归一化
// 约束：单图最长边 ≤ 2576px，文件 ≤ 10MB，避免超出模型输入上限
import Module from 'node:module';
import path from 'node:path';

// 关键：@napi-rs/canvas 是原生模块，打包后 asar 与 asar.unpacked 各有一份拷贝，
// 分别加载会形成两个模块实例，原生类（Image/Canvas）互不识别，
// 表现为 drawImage 报 "not of type (CanvasElement or Image or SVGCanvas)"。
// 因此这里统一走「绝对路径 require」，与 pdfjs 内部加载到的是同一份实例。
const require = Module.createRequire(import.meta.url);
const canvasCandidates = [];
if (process.resourcesPath) {
  canvasCandidates.push(path.join(process.resourcesPath, 'app.asar.unpacked', 'node_modules', '@napi-rs', 'canvas'));
}
canvasCandidates.push('@napi-rs/canvas');

let canvasLib = null;
for (const candidate of canvasCandidates) {
  try {
    const mod = require(candidate);
    if (mod?.createCanvas && mod?.loadImage) { canvasLib = mod; break; }
  } catch { /* 依次降级 */ }
}
if (!canvasLib) throw new Error('图像处理组件（@napi-rs/canvas）加载失败，无法处理图片与扫描版 PDF');

const { createCanvas, loadImage } = canvasLib;

export const VISION_LIMITS = {
  maxSide: 2576,          // 单边最大像素
  maxBytes: 9 * 1024 * 1024, // 留 1MB 余量，硬上限 10MB
  pdfDpi: 200,            // PDF 渲染 DPI 上限
  maxPdfPages: 6,         // 单份 PDF 最多渲染页数（控制耗时与成本）
  batchPages: 3,          // 单次请求最多带的页数
};

/**
 * 把任意图片压缩到模型可接受的范围。
 * 统一转 JPEG，控制体积；透明底填白，避免 PNG 透明区变黑。
 */
export async function prepareImageForVision(buffer, { maxSide = VISION_LIMITS.maxSide, quality = 88 } = {}) {
  const img = await loadImage(buffer);
  const srcW = img.width || 1;
  const srcH = img.height || 1;
  const longest = Math.max(srcW, srcH);
  const scale = longest > maxSide ? maxSide / longest : 1;
  const w = Math.max(1, Math.round(srcW * scale));
  const h = Math.max(1, Math.round(srcH * scale));

  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, w, h);

  let out = canvas.toBuffer('image/jpeg', quality);
  // 仍然超限 → 逐步降质量
  for (const q of [75, 62, 50]) {
    if (out.length <= VISION_LIMITS.maxBytes) break;
    out = canvas.toBuffer('image/jpeg', q);
  }
  return { buffer: out, mime: 'image/jpeg', width: w, height: h, bytes: out.length, scale: Number(scale.toFixed(3)) };
}

/**
 * PDF 单页渲染（严格单页、DPI 与最长边受限）。
 * 返回 JPEG buffer。
 */
export async function renderPdfPageToImage(page, { dpi = VISION_LIMITS.pdfDpi, maxSide = VISION_LIMITS.maxSide } = {}) {
  const baseViewport = page.getViewport({ scale: 1 });
  let scale = dpi / 72;
  const longest = Math.max(baseViewport.width, baseViewport.height) * scale;
  if (longest > maxSide) scale *= maxSide / longest;

  const viewport = page.getViewport({ scale });
  const w = Math.max(1, Math.ceil(viewport.width));
  const h = Math.max(1, Math.ceil(viewport.height));

  const canvas = createCanvas(w, h);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);

  await page.render({ canvasContext: ctx, viewport, canvas }).promise;

  let out = canvas.toBuffer('image/jpeg', 88);
  for (const q of [75, 62, 50]) {
    if (out.length <= VISION_LIMITS.maxBytes) break;
    out = canvas.toBuffer('image/jpeg', q);
  }
  return { buffer: out, width: w, height: h, bytes: out.length, dpi: Math.round(scale * 72) };
}

/** 附件上传阶段：判断图片类型并按类型抽取 */
export const VISION_PROMPT = `你是弱电工程报价助手，正在阅读用户上传的文件图片。请先判断图片类型，再按类型抽取，只输出 JSON，不要任何解释文字。

{
  "kind": "quote_list | drawing | other",
  "confidence": "high | medium | low",
  "uncertain": ["看不清或不确定的字段，用英文路径标注，如 item3.model"],

  "/** kind=quote_list 时输出 **/": "",
  "columns": {"name":"原始表头文字","model":"原始表头文字","qty":"原始表头文字","price":"原始表头文字"},
  "items": [{"seq":1,"name":"设备名称","model":"规格型号","unit":"单位","qty":12,"price":340.5,"amount":4086}],
  "total": 12345.67,

  "/** kind=drawing 时输出 **/": "",
  "sheetNo": "图号",
  "sheetTitle": "图纸名称",
  "floor": "楼层",
  "systems": ["视频监控"],
  "devices": [{"category":"半球摄像机","qty":7,"basis":"文字标注：办公室A×4，办公室B×3，累加"}],
  "totalPoints": 11,
  "notes": ["图面说明栏里的关键约束"],
  "texts": ["图面上出现的关键文字，逐条列出"]
}

硬性规则（必须遵守）：
1. 型号必须逐字符照抄，包括字母大小写、连字符、数字、小数点。
2. 任何看不清的字段一律填 null 并写进 uncertain，严禁猜测、补全或编造。
3. 数量优先采用图面上的文字标注；只有符号没有标注时才逐个计数，并在 basis 里注明「图面符号计数」。
4. 同一设备在多个区域分别标注时，必须累加总数。
5. 不要编造图面上没有的设备或系统。
6. 金额必须是纯数字，不带单位、千分位、货币符号。
7. 报价清单不要抄合计行作为设备行。`;

/** 批量图片（多页 PDF）的提示词 */
export function multiPagePrompt(pageCount) {
  return `${VISION_PROMPT}

注意：本次一次提供了 ${pageCount} 张图片，按顺序是同一份文档的第 1 页到第 ${pageCount} 页。
如果多页都是设备清单，请把所有页的设备行合并输出到同一个 items 数组，seq 连续编号，不要分页。
如果某一页没有设备行（如封面、说明页），跳过该页。`;
}

/**
 * Vision 返回结果 → 内部附件 items 结构（与 Excel 清单保持一致）
 * @param parsed Vision 的 JSON
 * @param categoryOf (name, model) => 分类名
 */
export function visionListToItems(parsed, categoryOf) {
  const rows = Array.isArray(parsed?.items) ? parsed.items : [];
  const items = [];
  for (const r of rows) {
    const name = String(r?.name || '').trim();
    if (!name) continue;
    const qtyNum = Number(r?.qty);
    const qty = Number.isFinite(qtyNum) && qtyNum > 0 ? qtyNum : 0;
    const priceNum = Number(r?.price);
    const deviceUnit = Number.isFinite(priceNum) && priceNum > 0 ? priceNum : 0;
    const amountNum = Number(r?.amount);
    const lineTotal = Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0;
    const model = r?.model == null ? '' : String(r.model).trim();
    let category = '';
    try { category = categoryOf(name, model) || '其他设备'; } catch { category = '其他设备'; }
    items.push({
      category,
      name: name.slice(0, 200),
      brand: String(r?.brand || '').trim(),
      model: model.slice(0, 200),
      spec: model.slice(0, 300),
      unit: String(r?.unit || '项').trim() || '项',
      qty,
      cost: 0,
      price: deviceUnit,
      deviceUnit,
      laborUnit: 0,
      source: '图片识别',
      ...(lineTotal ? { lineTotal } : {}),
    });
  }
  return items;
}
