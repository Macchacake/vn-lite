# 柏宝书「每楼生图提示词」补丁（vn-lite 依赖）

柏宝书原版把 AI 的摘要 JSON 存进叶子时走白名单（`finalizeDelta` 只逐字段拷贝已知字段），
多出来的 `images` 会被丢掉，所以 `getFloorImages()` 这套读取必须有补丁支撑。
补丁不做别的，只做三件事：

1. `src/memory/images.ts`（新增）：清洗 AI 的 `images{cg,bg,items}`；
2. `src/memory/engine.ts` + `types.ts`：把清洗结果挂到叶子 `delta.images`；
3. `src/public/query.ts`：暴露 `STBaiBaiBook.getFloorImages(mesid)`。
   另外顺带给 NPC / 主角加了英文外观 `tags`（vn-lite 立绘用，老数据自动兜底）。

## 作者更新后怎么重打

```bash
cd <酒馆>/data/default-user/extensions/ST-BaiBai-Book
node <vn-lite>/tools/bbs-patch/reapply.mjs        # 自动：拉取 → 重放补丁 → 构建
```

或者手动：

```bash
git fetch origin && git reset --hard origin/main
git am <vn-lite>/tools/bbs-patch/0001-*.patch <vn-lite>/tools/bbs-patch/0002-*.patch
pnpm install && pnpm build
```

冲突通常只出现在 `src/memory/prompts.ts` 和 `src/memory/prompts/summary.txt`（作者也常改提示词）。
`git am --abort` 可以退回干净状态，再用 `git apply --3way` 手工合。

## 版本对照

- 基线：柏宝书 1.3.5（commit `0a3a1cd`）
- 打好补丁后：1.3.6（`dist/index.js` 需重新 build，手机端靠 git 更新）
