// ============================================
// sd.js — ComfyUI API 客户端（本地/局域网/Tailscale）
// 流程：/object_info 选模型 → /prompt 提交 →
//       /history 轮询 → /view 取图 → 缓存返回
// 新增：多地址自动探测 / 自动回退，全部失败返回 null
//      （调用方降级内置素材，不卡演出）
// ============================================

const CLIENT_ID = 'vn-lite-' + Math.random().toString(36).slice(2, 10);
const _modelCache = { list: null, base: null, ts: 0 };
const _modelKind = new Map();     // base -> Map(模型名 -> 'unet' | 'ckpt')
const _animaAssets = new Map();   // base -> { clip, vae }（Anima 专用的文本编码器 / VAE 文件名）
const IMG_CACHE_MAX = 120;        // 内存结果缓存上限，防止长期累积
const _imgCache = new Map();      // key -> {url, filename, base, ...}
const _lastGood = { base: null, ts: 0 };

function cacheSet(key, value) {
    _imgCache.set(key, value);
    if (_imgCache.size > IMG_CACHE_MAX) {
        // Map 按插入顺序迭代，删最早的几条（简单 FIFO 淘汰）
        const drop = _imgCache.size - IMG_CACHE_MAX;
        let i = 0;
        for (const k of _imgCache.keys()) { if (i++ >= drop) break; _imgCache.delete(k); }
    }
}

// ---------- 地址规范化 ----------
function normalizeBase(u) {
    let s = String(u || '').trim().replace(/\/+$/, '');
    if (!s) return '';
    if (!/^https?:\/\//i.test(s)) s = 'http://' + s;
    try { new URL(s); } catch { return ''; }
    return s;
}

function baseURL(S) {
    return normalizeBase(S && S.sdUrl);
}

// 候选地址：手动地址 → 历史地址 → 酒馆同主机 8188 → 127.0.0.1
function candidateBases(S) {
    const out = [];
    const add = (u) => {
        const b = normalizeBase(u);
        if (b && !out.includes(b)) out.push(b);
    };

    add(S && S.sdUrl);
    const hist = (S && S.sdHistory) || [];
    if (Array.isArray(hist)) hist.forEach(add);

    if (typeof location !== 'undefined' && location.href) {
        try {
            const here = new URL(location.href);
            if (here.hostname && /^https?:$/.test(here.protocol)) {
                // 酒馆与 ComfyUI 在同一台电脑 / 同一主机时最常见
                add(here.protocol + '//' + here.hostname + ':8188');
                add(here.protocol + '//' + here.hostname + ':8189');
            }
            if (here.hostname === '127.0.0.1' || here.hostname === 'localhost') {
                // 18188 = adb reverse 的约定端口（手机通过 USB 连电脑时用）
                // 走 adb reverse tcp:18188 tcp:8188，手机开梯子、关 WiFi 都不影响
                add('http://127.0.0.1:18188');
                add('http://127.0.0.1:18189');
                add('http://127.0.0.1:8188');
                add('http://127.0.0.1:8189');
                add('http://localhost:18188');
                add('http://localhost:8188');
            }
        } catch { /* location 不可用时忽略 */ }
    }

    add('http://127.0.0.1:18188');
    add('http://127.0.0.1:8188');
    add('http://127.0.0.1:8189');
    add('http://localhost:18188');
    add('http://localhost:8188');
    return out;
}

function timeoutSignal(ms) {
    if (typeof AbortController === 'undefined') return undefined;
    const c = new AbortController();
    setTimeout(() => c.abort(), ms);
    return c.signal;
}

// 某个节点的 combo 选项（失败一律返回空数组，不抛错）
async function objectCombo(base, node, input, ms = 3000) {
    try {
        const r = await fetch(base + '/object_info/' + encodeURIComponent(node), { signal: timeoutSignal(ms) });
        if (!r.ok) return [];
        const j = await r.json();
        const arr = j?.[node]?.input?.required?.[input]?.[0];
        return Array.isArray(arr) ? arr : [];
    } catch (e) { return []; }
}

async function probeBase(base, ms = 3000) {
    const b = normalizeBase(base);
    if (!b) return { ok: false, reason: '地址为空' };
    try {
        // 同时探两种加载器：
        //   CheckpointLoaderSimple —— SD1.5 / SDXL 单文件（MeinaMix、Animagine）
        //   UNETLoader             —— 分离式模型（Anima：unet + 独立文本编码器 + 独立 VAE）
        const [ckpts, unets] = await Promise.all([
            objectCombo(b, 'CheckpointLoaderSimple', 'ckpt_name', ms),
            objectCombo(b, 'UNETLoader', 'unet_name', ms),
        ]);
        // unet 只收 Anima 系：flux / chroma / lumina 那些混进立绘下拉框只会误导
        const anima = unets.filter(m => /anima/i.test(m));
        const models = anima.concat(ckpts);
        if (!models.length) return { ok: false, reason: '不是 ComfyUI / 无模型' };
        const kinds = new Map();
        anima.forEach(m => kinds.set(m, 'unet'));
        ckpts.forEach(m => kinds.set(m, 'ckpt'));
        _modelKind.set(b, kinds);
        return { ok: true, base: b, model: pickModel(models), models };
    } catch (e) {
        if (e && (e.name === 'AbortError' || /abort/i.test(e.message || ''))) {
            return { ok: false, reason: '连接超时' };
        }
        return { ok: false, reason: '无法连接 / 被浏览器拦截（CORS 或 Mixed Content）' };
    }
}

// 一键探测：按顺序试所有候选地址，返回第一个可用的
async function detectComfyUI(S, onProgress) {
    const bases = candidateBases(S);
    for (const base of bases) {
        if (onProgress) onProgress('探测 ' + base + ' …');
        const res = await probeBase(base, 2500);
        if (res.ok) {
            _lastGood.base = res.base;
            _lastGood.ts = Date.now();
            _modelCache.list = null;   // 让 listModels 重新拉一次
            _modelCache.base = null;
            return { base: res.base, model: res.model, models: res.models };
        }
    }
    return null;
}

// 优先用手动地址；失败时用最近可用地址；再失败才自动探测
async function resolveBase(S) {
    const primary = baseURL(S);
    if (primary) {
        const r = await probeBase(primary, 3000);
        if (r.ok) return r.base;
    }
    if (_lastGood.base && Date.now() - _lastGood.ts < 600000) {
        const r = await probeBase(_lastGood.base, 3000);
        if (r.ok) return r.base;
    }
    const found = await detectComfyUI(S);
    return found ? found.base : (primary || null);
}

// ---------- 模型列表 ----------
async function listModels(base) {
    const b = normalizeBase(base);
    if (!b) throw new Error('empty base');
    if (_modelCache.list && _modelCache.base === b && Date.now() - _modelCache.ts < 300000) {
        return _modelCache.list;
    }
    const res = await probeBase(b, 5000);
    if (!res.ok) throw new Error(res.reason);
    _modelCache.list = res.models;
    _modelCache.base = b;
    _modelCache.ts = Date.now();
    return res.models;
}

// 默认模型优先级：Anima aesthetic（画面最好看）→ Anima base → 其他 Anima
//   → MeinaMix → Animagine XL → 列表第一个
// 版本号按数值比（v1.10 > v1.2），装了新版自动用新版。
function animeVersion(name) {
    const m = String(name).match(/v(\d+)(?:[._](\d+))?/i);
    return m ? Number(m[1]) * 1000 + Number(m[2] || 0) : 0;
}

function bestAnima(models, kind) {
    const re = new RegExp('anima[-_ ]?' + kind, 'i');
    const list = models.filter(m => re.test(m) && !/turbo/i.test(m));
    if (!list.length) return null;
    return list.sort((a, b) => animeVersion(b) - animeVersion(a))[0];
}

function pickModel(models) {
    return bestAnima(models, 'aesthetic')
        || bestAnima(models, 'base')
        || models.find(m => /anima/i.test(m))
        || models.find(m => /meinamix/i.test(m))
        || models.find(m => /animagine/i.test(m))
        || models[0];
}

// 模型走哪个加载器：优先查探测缓存，查不到按文件名兜底
function modelKindOf(base, model) {
    const m = _modelKind.get(base);
    if (m && m.has(model)) return m.get(model);
    return /anima/i.test(model) && !/\.ckpt$/i.test(model) ? 'unet' : 'ckpt';
}

// Anima 需要配套的文本编码器与 VAE（qwen_3_06b_base / qwen_image_vae）
async function animaAssets(base) {
    if (_animaAssets.has(base)) return _animaAssets.get(base);
    const [clips, vaes] = await Promise.all([
        objectCombo(base, 'CLIPLoader', 'clip_name', 4000),
        objectCombo(base, 'VAELoader', 'vae_name', 4000),
    ]);
    const clip = clips.find(m => /qwen_3_06b/i.test(m))
        || clips.find(m => /anima/i.test(m) && /txt/i.test(m))
        || '';
    const vae = vaes.find(m => /qwen_image_vae/i.test(m))
        || vaes.find(m => /qwen/i.test(m))
        || '';
    const out = { clip, vae };
    _animaAssets.set(base, out);
    return out;
}

// ---------- 服务端抠图 ----------
// 两条路都探：
//   1) ComfyUI 0.37+ 原生 BiRefNet：LoadBackgroundRemovalModel + RemoveBackground
//   2) 自带的 VN-Lite 抠图节点（onnxruntime + isnet-anime）：VNLLoadMatte + VNLMatte
// 有就用，没有就退回前端抠色，不影响任何流程。
const _matteCache = new Map();   // base -> { model, kind:'native'|'vnl' } | null

async function nodeInfo(base, name) {
    try {
        const r = await fetch(base + '/object_info/' + encodeURIComponent(name), { signal: timeoutSignal(4000) });
        if (!r.ok) return null;
        const j = await r.json();
        return j && j[name] ? j[name] : null;
    } catch (e) { return null; }
}

// 从节点定义里取某个 combo 输入的可选值
function comboOf(def, inputName) {
    const req = def && def.input && def.input.required && def.input.required[inputName];
    const list = req && req[0];
    return Array.isArray(list) ? list : [];
}

async function matteInfo(base) {
    if (_matteCache.has(base)) return _matteCache.get(base);
    let info = null;
    try {
        // 1) 原生 BiRefNet
        if (await nodeInfo(base, 'RemoveBackground')) {
            const def = await nodeInfo(base, 'LoadBackgroundRemovalModel');
            const list = comboOf(def, 'bg_removal_name');
            if (list.length) info = { model: list[0], kind: 'native' };
        }
        // 2) VN-Lite 自带节点
        if (!info && await nodeInfo(base, 'VNLMatte')) {
            const def = await nodeInfo(base, 'VNLLoadMatte');
            const list = comboOf(def, 'matte_name');
            if (list.length) info = { model: list[0], kind: 'vnl' };
        }
    } catch (e) { info = null; }
    _matteCache.set(base, info);
    return info;
}

export async function hasMatte(base) {
    const b = normalizeBase(base);
    if (!b) return false;
    return !!(await matteInfo(b));
}

// 让设置面板能显示「服务端抠图：可用 / 不可用」
export async function matteStatus(base) {
    const b = normalizeBase(base);
    if (!b) return null;
    return matteInfo(b);
}

// ---------- 最小工作流（API 格式） ----------
// 尺寸由调用方按用途传入（立绘竖长条 / 背景横图 / 图标方图）
const NEG_BASE = [
    'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digits, fewer digits, cropped',
    'worst quality, low quality, low score, bad score, average score, jpeg artifacts',
    'signature, watermark, username, blurry, deformed, disfigured, mutation',
    'extra limbs, malformed limbs, fused fingers, long neck, bad proportions',
    'poorly drawn face, blank face, simple face, poorly drawn hands',
].join(', ');

// Anima 官方 README 给的负向（score_1~3 + artist name 是它自己的训练标签体系）
// 注意 artist name 单独拆出来：用了画师标签的画风必须把它从负向里去掉，
// 否则「artist name」这一条会把画师风格一起压掉（latent.moe 榜上的配方全靠画师标签）。
const ANIMA_NEG_CORE = [
    'worst quality, low quality, score_1, score_2, score_3',
    'blurry, jpeg artifacts, chromatic aberration',
    // 官方没写但实测必加：Anima 很爱在角落签名 / 加白边
    'watermark, signature, username, text, logo, white border, letterbox',
    'bad hands, extra fingers, fused fingers, missing fingers',
].join(', ');

// Anima 官方推荐正向前缀（README：masterpiece, best quality, score_7, safe）
// 再按 latent.moe「Anima-2.9B-int8-turbo-merged」1739 张作品的高频标签补齐：
//   very aesthetic / absurdres / highres / score 9 / score 8 / ultra detailed / year 2026
// 这几个评分标签能把画面从「灰蒙蒙」拉到「清亮」，也和高分作品的用词一致。
const ANIMA_POS = 'masterpiece, best quality, very aesthetic, very awa, absurdres, highres, score_9, score_8, score_7, ultra detailed, year 2026, newest, no text, ';

// 抠图挂尾：把解码出的图接到抠图节点，再存盘。
// 两种抠图节点都输出「前景掩膜」（1=人，0=背景），JoinImageWithAlpha 的 alpha 是「透明度」，所以先取反。
function appendMatte(wf, img, matte, opts) {
    if (opts.transparent && matte) {
        if (matte.kind === 'vnl') {
            // VN-Lite 节点同时输出「去过溢色的图」和掩膜：0=image 1=mask
            wf['10'] = { class_type: 'VNLLoadMatte', inputs: { matte_name: matte.model } };
            wf['11'] = { class_type: 'VNLMatte', inputs: { matte: ['10', 0], image: img, despill: 1.0 } };
            wf['12'] = { class_type: 'InvertMask', inputs: { mask: ['11', 1] } };
            wf['13'] = { class_type: 'JoinImageWithAlpha', inputs: { image: ['11', 0], alpha: ['12', 0] } };
        } else {
            wf['10'] = { class_type: 'LoadBackgroundRemovalModel', inputs: { bg_removal_name: matte.model } };
            wf['11'] = { class_type: 'RemoveBackground', inputs: { bg_removal_model: ['10', 0], image: img } };
            wf['12'] = { class_type: 'InvertMask', inputs: { mask: ['11', 0] } };
            wf['13'] = { class_type: 'JoinImageWithAlpha', inputs: { image: img, alpha: ['12', 0] } };
        }
        wf['9'] = { class_type: 'SaveImage', inputs: { filename_prefix: 'vnl_char', images: ['13', 0] } };
    } else {
        wf['9'] = { class_type: 'SaveImage', inputs: { filename_prefix: opts.transparent ? 'vnl_char' : 'vnl_cg', images: img } };
    }
    return wf;
}

// Anima（Cosmos-Predict2-2B 系）走分离式加载：
//   UNETLoader → ModelSamplingAuraFlow(shift 3) → KSampler
//   CLIPLoader(qwen_3_06b_base, type=stable_diffusion) / VAELoader(qwen_image_vae)
// 参数取官方对比工作流：30 步 / CFG 4 / er_sde + simple。
function buildAnimaWorkflow(model, prompt, opts, assets, seed) {
    const clip = assets && assets.clip;
    const vae = assets && assets.vae;
    if (!clip || !vae) {
        throw new Error('Anima 缺少配套文本编码器或 VAE（需要 qwen_3_06b_base + qwen_image_vae）');
    }
    const pos = ANIMA_POS + prompt;
    // 画风走画师标签时，负向里不能再出现 "artist name"（会连画师风格一起压掉）
    const negCore = opts.artistStyle ? ANIMA_NEG_CORE : ANIMA_NEG_CORE + ', artist name';
    const neg = [opts.negative, negCore].filter(Boolean).join(', ');
    const W = Number(opts.w) || 768;
    const H = Number(opts.h) || 1152;
    // turbo 蒸馏版（如 Anima-2.9B-int8-turbo-merged）：latent.moe 上 1739 张的平均参数是
    // 11 步 / CFG 1.0 / euler + simple。用 30 步 CFG 4.5 跑蒸馏模型会直接糊掉。
    const turbo = /turbo/i.test(String(model));
    // 画风预设可以带自己的采样参数（如 flatposter 必须 dpmpp_2m_sde + beta 才出硬边平涂）。
    // turbo 是蒸馏权重，参数写死，不吃预设覆盖。
    const steps = turbo ? 12 : (Number(opts.steps) || 30);
    const cfg = turbo ? 1.0 : (Number(opts.cfg) || 4.5);
    const sampler = turbo ? 'euler' : (opts.sampler || 'er_sde');
    const scheduler = turbo ? 'simple' : (opts.sched || 'simple');
    const wf = {
        '4': { class_type: 'UNETLoader', inputs: { unet_name: model, weight_dtype: opts.weightDtype || 'default' } },
        '40': { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: 3.0 } },
        '41': { class_type: 'CLIPLoader', inputs: { clip_name: clip, type: 'stable_diffusion', device: 'default' } },
        '42': { class_type: 'VAELoader', inputs: { vae_name: vae } },
        '3': { class_type: 'KSampler', inputs: { seed, steps, cfg, sampler_name: sampler, scheduler, denoise: 1, model: ['40', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
        '5': { class_type: 'EmptyLatentImage', inputs: { width: W, height: H, batch_size: 1 } },
        '6': { class_type: 'CLIPTextEncode', inputs: { text: pos, clip: ['41', 0] } },
        '7': { class_type: 'CLIPTextEncode', inputs: { text: neg, clip: ['41', 0] } },
        // 单采直接完整解码：Anima 原生 768x1344 已够细，再 1.5 倍就超过它 1536² 的分辨率上限
        '8': { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['42', 0] } },
    };
    return { wf, img: ['8', 0] };
}

function buildWorkflow(model, prompt, opts = {}, matte = null, kind = 'ckpt', assets = null) {
    // 同一个角色必须用同一个种子，否则每次重画都换一张脸，
    // 观众会觉得「立绘根本不贴合人物」。opts.seed 由 art.js 按 kind|key 派生。
    const seed = Number.isFinite(opts.seed) ? (opts.seed >>> 0) : (Math.random() * 4294967295 >>> 0);

    // Anima：分离式加载，单独一条链
    if (kind === 'unet') {
        const r = buildAnimaWorkflow(model, prompt, opts, assets, seed);
        return appendMatte(r.wf, r.img, matte, opts);
    }

    const isXL = /xl/i.test(model);
    // 质量词位置随架构走：SD1.5 系（MeinaMix）必须前置才吃得住细节，
    // Animagine XL 官方规范要求放最后 + 高分标签。实测把两者混用会让脸和衣服变糙。
    // 高清修复（latent 二次采样）参数很挑：bicubic 1.5x + dpmpp_2m/karras + denoise 0.45
    // 实测能在 512x768 基础上补出脸部/衣褶细节；denoise 一旦越过 0.55 就开始整张重画、变涂抹感。
    // 只对 SD1.5 立绘开启，XL 本身分辨率够、二次采样在 8GB 卡上直接爆内存。
    const pos = isXL
        ? prompt + ', masterpiece, high score, great score, absurdres'
        : 'masterpiece, best quality, ultra-detailed, highly detailed, sharp focus, beautiful detailed eyes, ' + prompt;
    const neg = [opts.negative, NEG_BASE].filter(Boolean).join(', ');
    const fallback = isXL ? [832, 1216] : [512, 768];
    const W = Number(opts.w) || fallback[0];
    const H = Number(opts.h) || fallback[1];
    const hires = isXL ? 0 : Math.max(0, Number(opts.hires) || 0);
    const wf = {
        '3': { class_type: 'KSampler', inputs: { seed, steps: isXL ? 28 : 26, cfg: isXL ? 5 : 7, sampler_name: 'euler_ancestral', scheduler: 'normal', denoise: 1, model: ['4', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['5', 0] } },
        '4': { class_type: 'CheckpointLoaderSimple', inputs: { ckpt_name: model } },
        '5': { class_type: 'EmptyLatentImage', inputs: { width: W, height: H, batch_size: 1 } },
        '6': { class_type: 'CLIPTextEncode', inputs: { text: pos, clip: ['4', 1] } },
        '7': { class_type: 'CLIPTextEncode', inputs: { text: neg, clip: ['4', 1] } },
    };
    // img 指向最终解码出的图：单采直接 VAEDecode，开了高清修复则走 20/21/22 三个节点。
    // 二次采样用 VAEDecodeTiled 解码：768x1152 整块解码在 8GB 卡上会分块失败或爆内存。
    let img = ['8', 0];
    if (hires > 1) {
        wf['20'] = { class_type: 'LatentUpscaleBy', inputs: { samples: ['3', 0], upscale_method: 'bicubic', scale_by: hires } };
        wf['21'] = { class_type: 'KSampler', inputs: { seed: (seed + 1) >>> 0, steps: 18, cfg: isXL ? 5 : 7, sampler_name: 'dpmpp_2m', scheduler: 'karras', denoise: 0.45, model: ['4', 0], positive: ['6', 0], negative: ['7', 0], latent_image: ['20', 0] } };
        wf['22'] = { class_type: 'VAEDecodeTiled', inputs: { samples: ['21', 0], vae: ['4', 2], tile_size: 512, overlap: 64, temporal_size: 64, temporal_overlap: 8 } };
        img = ['22', 0];
    } else {
        wf['8'] = { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['4', 2] } };
    }
    return appendMatte(wf, img, matte, opts);
}

// ---------- 单个地址上的完整生成流程 ----------
async function tryGenerateOn(base, prompt, S, opts = {}) {
    const key = base + '::' + prompt + '::' + (opts.w || 0) + 'x' + (opts.h || 0) + (opts.transparent ? '|a' + (opts.keyColor || 'green') : '') + '|s' + (opts.seed >>> 0 || 0) + '|h' + (Number(opts.hires) || 0);
    // 命中时返回「完整的」结果对象（含 base/filename/subfolder/type），
    // 不能只返回 {url}：调用方 art.js store() 要靠 filename/base 建素材缓存、
    // 下载到本地、发图集事件。旧版只回 url 会让跨对话命中缓存时误判为失败、
    // 反复入队、舞台立绘/背景不更新。
    if (_imgCache.has(key)) return _imgCache.get(key);
    try {
        const models = await listModels(base);
        const model = S.sdModel && models.includes(S.sdModel) ? S.sdModel : pickModel(models);
        const kind = modelKindOf(base, model);
        const assets = kind === 'unet' ? await animaAssets(base) : null;
        const mi = opts.transparent ? await matteInfo(base) : null;
        const wf = buildWorkflow(model, prompt, opts, mi, kind, assets);

        const pr = await fetch(base + '/prompt', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ prompt: wf, client_id: CLIENT_ID }),
            signal: timeoutSignal(15000),
        });
        if (!pr.ok) throw new Error('prompt ' + pr.status);
        const { prompt_id } = await pr.json();
        if (!prompt_id) throw new Error('no prompt_id');

        // 轮询 history（最长 ~4 分钟）
        for (let i = 0; i < 240; i++) {
            await new Promise(r => setTimeout(r, 1000));
            const hr = await fetch(base + '/history/' + prompt_id, { signal: timeoutSignal(8000) });
            if (!hr.ok) continue;
            const hist = await hr.json();
            const outs = hist?.[prompt_id]?.outputs;
            if (!outs) continue; // 排队中
            const img = outs?.['9']?.images?.[0];
            if (img) {
                const sub = img.subfolder || '';
                const typ = img.type || 'output';
                // 直接用 /view 的 URL（不再转 blob）：
                // 这样地址可以持久化到设置里，图集与素材缓存重启后依然可用
                const url = base + '/view?filename=' + encodeURIComponent(img.filename) +
                    '&subfolder=' + encodeURIComponent(sub) +
                    '&type=' + encodeURIComponent(typ);
                const result = { url, filename: img.filename, subfolder: sub, type: typ, base, model };
                cacheSet(key, result);
                _lastGood.base = base;
                _lastGood.ts = Date.now();
                return result;
            }
            if (hist[prompt_id].status?.completed) throw new Error('gen failed');
        }
        throw new Error('timeout');
    } catch (e) {
        console.warn('[VN-Lite] CG 生成失败于 ' + base + '：', e.message);
        _modelCache.list = null;
        _modelCache.base = null;
        return null;
    }
}

// ---------- 主入口 ----------
// 返回 { url, filename, ... } 或 null（任何失败均静默降级）
async function generateCG(prompt, S, opts = {}) {
    if (!/^[a-zA-Z0-9]/.test(prompt)) {
        // 中文提示词：SD 不认识，直接降级，避免浪费一次生成
        return null;
    }

    const bases = candidateBases(S).slice(0, 4); // 避免离线时探测太久
    for (const base of bases) {
        const result = await tryGenerateOn(base, prompt, S, opts);
        if (result) return result;
    }
    console.warn('[VN-Lite] CG 生成失败：所有候选 ComfyUI 地址均不可用（可用「自动探测」重新选地址）');
    return null;
}

// 连通性测试（设置面板按钮用）：详细结果对象
async function testConnection(S, ms = 8000) {
    const base = baseURL(S);
    if (!base) return { ok: false, base: '', reason: '请先填写 ComfyUI 地址' };
    const res = await probeBase(base, ms);
    if (res.ok) {
        _lastGood.base = res.base;
        _lastGood.ts = Date.now();
    }
    return res;
}

export {
    generateCG,
    testConnection,
    detectComfyUI,
    probeBase,
    candidateBases,
    baseURL,
};
