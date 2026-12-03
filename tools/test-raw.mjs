// 原样跑一份「外部配方」：正/负向、步数、CFG、采样器、尺寸全都从 JSON 读，
// 用来复刻 latent.moe 上那些作品的实际参数。
//
// 支持四种开关（都写在 JSON 里）：
//   "rescale": 0.7     → 模型后面插 RescaleCFG，CFG 30 这种高值才不会烧成一片
//   "init": "x.webp"   → 图生图（图片放 D:/ComfyUI/input），配合 "denoise": 0.55
//   "size": [w,h]      → 输出尺寸
//   "shift": 3.0       → ModelSamplingAuraFlow 的 shift
//
// 用法：node tools/test-raw.mjs config.json
import { readFileSync } from 'node:fs';

const cfgFile = process.argv[2];
const C = JSON.parse(readFileSync(cfgFile, 'utf8'));
const BASE = (C.base || 'http://127.0.0.1:8189').replace(/\/+$/, '');
const [W, H] = C.size || [832, 1216];

const wf = (seed = C.seed ?? 139826194503701) => {
    const g = {
        '4': { class_type: 'UNETLoader', inputs: { unet_name: C.unet, weight_dtype: 'default' } },
        '40': { class_type: 'ModelSamplingAuraFlow', inputs: { model: ['4', 0], shift: C.shift ?? 3.0 } },
        '41': { class_type: 'CLIPLoader', inputs: { clip_name: C.clip || 'qwen_3_06b_base.safetensors', type: 'stable_diffusion', device: 'default' } },
        '42': { class_type: 'VAELoader', inputs: { vae_name: C.vae || 'qwen_image_vae.safetensors' } },
    };

    // 高 CFG 必须配 RescaleCFG，否则画面直接过曝
    let modelOut = ['40', 0];
    if (C.rescale) {
        g['43'] = { class_type: 'RescaleCFG', inputs: { model: ['40', 0], multiplier: Number(C.rescale) } };
        modelOut = ['43', 0];
    }

    // 图生图：LoadImage → 缩放到目标尺寸 → VAEEncode
    let latent = ['5', 0];
    let denoise = 1;
    if (C.init) {
        g['50'] = { class_type: 'LoadImage', inputs: { image: C.init } };
        g['51'] = { class_type: 'ImageScale', inputs: { image: ['50', 0], upscale_method: 'lanczos', width: W, height: H, crop: 'center' } };
        g['52'] = { class_type: 'VAEEncode', inputs: { pixels: ['51', 0], vae: ['42', 0] } };
        latent = ['52', 0];
        denoise = Number(C.denoise ?? 0.55);
    } else {
        g['5'] = { class_type: 'EmptyLatentImage', inputs: { width: W, height: H, batch_size: 1 } };
    }

    g['3'] = {
        class_type: 'KSampler',
        inputs: {
            seed, steps: C.steps ?? 30, cfg: C.cfg ?? 4.5,
            sampler_name: C.sampler || 'er_sde', scheduler: C.sched || 'simple',
            denoise, model: modelOut, positive: ['6', 0], negative: ['7', 0], latent_image: latent,
        },
    };
    g['6'] = { class_type: 'CLIPTextEncode', inputs: { text: C.pos, clip: ['41', 0] } };
    g['7'] = { class_type: 'CLIPTextEncode', inputs: { text: C.neg || '', clip: ['41', 0] } };
    g['8'] = { class_type: 'VAEDecode', inputs: { samples: ['3', 0], vae: ['42', 0] } };
    g['9'] = { class_type: 'SaveImage', inputs: { filename_prefix: 'sty_' + (C.tag || 'raw'), images: ['8', 0] } };
    return g;
};

const r = await fetch(BASE + '/prompt', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt: wf() }) });
const j = await r.json();
if (!j.prompt_id) { console.error('提交失败：' + JSON.stringify(j).slice(0, 600)); process.exit(1); }
const id = j.prompt_id;
const t0 = Date.now();
while (Date.now() - t0 < 900000) {
    const rec = (await (await fetch(BASE + '/history/' + id)).json())[id];
    if (rec?.status?.status_str === 'error') {
        const err = (rec.status.messages || []).find(m => m[0] === 'execution_error');
        console.error('执行错误：' + JSON.stringify(err && err[1]).slice(0, 800));
        process.exit(1);
    }
    if (rec?.status?.status_str === 'success' || rec?.status?.completed) {
        const files = [];
        for (const o of Object.values(rec.outputs || {})) for (const f of (o.images || [])) files.push(f.filename);
        console.log(`${C.tag} | ${C.unet} ${C.steps}步 CFG${C.cfg}${C.rescale ? ' rescale' + C.rescale : ''} ${C.sampler}/${C.sched} ${W}x${H}${C.init ? ' img2img@' + denoise : ''} → ${files.join(',')} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
        process.exit(0);
    }
    await new Promise(r => setTimeout(r, 1500));
}
console.error('超时');
process.exit(1);
