// ============================================
// styles.js — 画风预设 / 出图尺寸 / 性别标签
// 只靠提示词实现，不依赖 LoRA，装上就能用。
// 标签尽量用 Danbooru 体系（Animagine 系列吃这套）。
// ============================================

export const STYLE_PRESETS = {
    otome: {
        label: '乙女向（女性向恋爱游戏）',
        desc: '干净线条 + 顺滑上色 + 高光，人物清秀、颜色干净（Anima 实测最好看的一档）',
        tail: 'anime style, clean lineart, soft cel shading, hair highlight, detailed eyes, detailed face, delicate facial features, gentle color palette, rim light, romantic lighting',
        neg: 'harsh shadows, gritty, muscular, ugly, deformed, washed out, flat shading, dull colors',
    },
    shoujo: {
        label: '少女漫（网点漫画）',
        desc: '网点、速度线、大眼睛、高对比描边',
        tail: 'shoujo, manga style, screentone, halftone, speed lines, large expressive eyes, thick lineart, high contrast, flower motif, sparkle',
        neg: 'photorealistic, 3d, cgi',
    },
    cel: {
        label: '赛璐璐动画（番剧截图）',
        desc: '平涂 + 清晰描边 + 干净高光，像 TV 动画截图',
        tail: 'anime screencap, cel shading, flat color, clean thick lineart, vibrant colors, sharp shadows, tv anime, official art, detailed eyes',
        neg: 'painterly, sketch, rough lines, blurry',
    },
    webtoon: {
        label: '韩系条漫（网漫）',
        desc: '干净线稿 + 渐变上色，韩式乙女漫常见画法',
        tail: 'webtoon style, manhwa, clean lineart, soft cel shading, gradient shading, glossy hair, tall proportions, romance comic, detailed eyes',
        neg: 'chibi, rough sketch',
    },
    painterly: {
        label: '厚涂（半写实）',
        desc: '笔触厚重、光影戏剧化，偏概念设定图',
        tail: 'painterly, thick brush strokes, semi-realistic, detailed skin, dramatic lighting, rich colors, chiaroscuro, concept art',
        neg: 'flat color, cel shading, chibi',
    },
    watercolor: {
        label: '水彩（轻小说插画）',
        desc: '水彩晕染、纸纹、色调柔和',
        tail: 'watercolor (medium), soft washes, paper texture, light novel illustration, gentle colors, wet on wet, blooming, soft edges',
        neg: 'harsh lines, neon, 3d',
    },
    gothic: {
        label: '暗黑哥特',
        desc: '低饱和、深阴影、血色点缀，适合悬疑/吸血鬼题材',
        tail: 'dark fantasy, gothic, moody lighting, deep shadows, desaturated, crimson accent, ornate, elegant, dramatic, chiaroscuro',
        neg: 'bright pastel, cheerful, chibi',
    },
    retro: {
        label: '复古 90 年代动画',
        desc: '颗粒感、褪色调、老动画质感',
        tail: 'retro artstyle, 1990s (style), film grain, muted colors, vintage anime, soft vignette, retro color palette',
        neg: 'modern digital, glossy, 3d',
    },
};

export const DEFAULT_STYLE = 'otome';

export function styleOf(S) {
    const id = (S && S.stylePreset) || DEFAULT_STYLE;
    const p = STYLE_PRESETS[id] || STYLE_PRESETS[DEFAULT_STYLE];
    const custom = S && S.artStyle ? String(S.artStyle).trim() : '';
    return { id: STYLE_PRESETS[id] ? id : DEFAULT_STYLE, preset: p, tail: [p.tail, custom].filter(Boolean).join(', ') };
}

// 拼提示词：去重、去空、统一逗号分隔
export function joinTags(list) {
    const seen = new Set();
    const out = [];
    for (const part of list) {
        if (!part) continue;
        for (const raw of String(part).split(',')) {
            const t = raw.trim();
            if (!t) continue;
            const k = t.toLowerCase();
            if (seen.has(k)) continue;
            seen.add(k);
            out.push(t);
        }
    }
    return out.join(', ');
}

// 只有「会往背景上画东西」的标签才需要从透明底立绘里摘掉。
// 人物上色/线条风格（gradient shading、screentone、glossy hair、film grain…）
// 属于画风，删掉会让脸和衣服变得又平又糙——这是之前立绘丑的主因之一。
export const BG_TAGS = new Set([
    'sparkle', 'floating particles', 'bokeh', 'backlighting', 'romantic atmosphere',
    'lens flare', 'glow', 'halo', 'flower petals', 'cherry blossoms', 'petals',
    'gradient background', 'detailed background', 'scenery', 'light rays', 'sunburst',
    'vignette', 'soft vignette', 'depth of field', 'blurry background', 'flower motif',
]);

export function stripBgTags(tail) {
    return String(tail || '')
        .split(',')
        .map(t => t.trim())
        .filter(t => t && !BG_TAGS.has(t.toLowerCase()))
        .join(', ');
}

// 出图尺寸：Anima 官方建议约 1MP（1024²/896×1152/832×1216），
// 超出太多会糊、太小人物细节不够。
export const SIZE = {
    char: [832, 1216],   // 2:3 竖幅 —— 全身立绘（比 768×1344 更不容易裁脚，脸也更大）
    bg: [1216, 832],     // 3:2 横图
    item: [1024, 1024],  // 1:1 图标
    cg: [1216, 832],
};

// 立绘提示词模板（默认全身）
// 注意：不要写 portrait / close-up / face focus —— 这几个词会把构图拉回头肩像，
// 实测会生成「一张大脸 + 一个全身小人」的怪图。
// 这串是实测过脚不会被裁、人物约占画面高度 85% 的组合。
export const DEFAULT_PORTRAIT_TPL =
    'solo, full body, standing, front view, looking at viewer, feet visible';

export const DEFAULT_ITEM_TPL =
    'game item icon, single object, centered, simple dark background, soft rim light';
