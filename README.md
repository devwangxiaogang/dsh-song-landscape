# dsh-song-landscape · 宋画清供

为 **DeepSeek Harness (DSH)** 设计的独立**宋画风格山水皮肤插件**。

以熟绢温润基底、矿物颜料双主色体系（**石青**主交互 + **朱砂**印鉴/警示）、四套宋代山水流派构图、五档天象气韵与宣和装裱微意象为核心，兼顾沉浸美感与长文/代码高对比阅读舒适度。

## 一、核心特性

### 1. 四套宋代山水流派（独立构图 · 预留居中阅读气口）

| 画卷 | 馆藏底本 | 皮肤中的构图 |
| --- | --- | --- |
| 千里青绿 | 宋佚名《别苑春山图》，12 世纪上半叶，大都会艺术博物馆 1989.363.8。[馆藏记录](https://www.metmuseum.org/art/collection/search/40056) | 保留横卷两翼的山色，提亮中部烟波。 |
| 溪山巨碑 | 传北宋屈鼎《夏山图》，约 1050 年，大都会艺术博物馆 1973.120.1。[馆藏记录](https://www.metmuseum.org/art/collection/search/39915) | 镜像布局让主峰落在右侧，正文前方留出山谷。 |
| 寒江边角 | 南宋马麟《春郊回雁图》，13 世纪中叶，克利夫兰艺术博物馆 1952.285。[馆藏记录](https://www.clevelandart.org/art/1952.285) | 取右下临水行人的局部，向左延展绢地。 |
| 雪麓寒林 | 传南宋刘松年《溪山雪意图》，约 12 世纪末，大都会艺术博物馆 1984.274。[馆藏记录](https://www.metmuseum.org/art/collection/search/40987) | 雪岸和松树集中在画幅下方与右侧，冷色绢地承托正文。 |

四幅数字图像均由馆方以 CC0 1.0 开放。原图尺寸、来源和 SHA-256 载于 [art/provenance.json](art/provenance.json)。皮肤展示的是适配界面的裁切和调色版本。

### 2. 古绢昼卷 & 靛墨夜山（严格跟随 DSH 明暗模式）

- **古绢昼卷（浅色 `songDay`）**：缃色熟绢基底（`#F3ECDC`）+ 焦墨正文（`#201E1B`）+ **石青**交互主色（`#2B5B6C`）+ **银朱**印鉴与警示（`#A63429`），适配 DSH 四层 `--dsw-alias-bg-base` 叠加透明公式（`a=0.14 → 45.3%` 复合纸幕）。
- **靛墨夜山（深色 `songNight`）**：深靛松烟暗绢（`#10161B`）+ 素绢暖白正文（`#EDE5D4`）+ **亮石青**主色（`#66AABB`）+ **绀纸泥金**装裱细线（`#D2AA62`），暗绢层次沉稳通透、绝无白线反色或泥褐发闷。
- 完整覆盖 DSH 全部 **162** 个 `--dsw-*` 设计令牌（含 `--dsw-menu-surface-fill` 与 `--dsw-menu-backdrop-filter` 防弹层发白），对话框 `[role="dialog"]` 强制不透明素绢卡片。

### 3. 五档天象气韵 & 装裱排版细调

在 **设置 → 通用 → 宋画皮肤**（480px 紧凑无溢出布局）中可一键控制：

1. **宋画皮肤**：`原皮肤 | 宋画` + 背景动效开关（选择 `原皮肤` 时即时零残留撤出：释放令牌、卸载画布/样式表/品牌印章与外壳标记）。
2. **画卷流派**：`青绿 | 巨碑 | 边角 | 雪景`（悬停预取目标画卷，解码完成后平滑交叉淡入，绝不闪白）。
3. **天象气韵**：`实况 | 晴 | 云 | 雨 | 雪` — 默认离线 `晴`（零外网请求），可手动锁定任意天象；切换 `实况` 后展开城市输入框并接入免费免 key 的 Open-Meteo 实况天气（12 分钟缓存，`credentials: "omit"`）。降水使用 0 字节外网的确定性 512² 内联 SVG 墨雨丝 / 蛤粉雪点瓦片。
4. **装裱与排版**：`[绫边]`（双线装裱边框与天头锦线）、`[题跋]`（右侧竖排题跋与朱文印）、`[宋印]`（侧栏 24×24 宋式朱印品牌位）、`[宋体]`（正文宋体 / DSH 默认无衬线切换）。

## 二、目录结构

```text
dsh-song-landscape/
├─ package.json                # DSH bundle + web client 声明（零依赖、无 postinstall）
├─ cordis.patch.yml            # 挂载单行 Cordis 节点（无 !!js）
├─ lib/
│  ├─ index.js                 # 零导入 Node 宿主空壳
│  ├─ client.js                # 预编译的 lazy-CJS 浏览器端包（由 tools/build-client.mjs 生成）
│  └─ assets/                  # 32 张离线烘焙 2048×1152 WebP（4 流派 × 4 天象 × 2 明暗）
├─ src/client/                 # 模块化客户端源码（constants/palettes/styles/scene/weather/slots/index）
├─ art/                        # 宋画流派定义、深度遮罩、Stage B 离线烘焙画布与内容哈希清单
├─ preview/                    # 离线预览台（4 层 DSH 壳模拟 / 480px 设置页 / 原画对照实验室）
└─ tools/                      # 客户端组装、资产烘焙、profile-link 接线、静态校验与 CDP QA 套件
```

## 三、安装与开发

### 接入 DSH Profile（可逆）

```bash
# 查看当前状态（不修改文件）
node tools/profile-link.mjs status --profile desktop

# 预览将要执行的变更（dry-run）
node tools/profile-link.mjs install --profile desktop --dry-run

# 安装（若检测到已安装 dsh-ink-landscape 会给出冲突提示，可加 --exclusive 自动移除）
node tools/profile-link.mjs install --profile desktop

# 卸载并自动备份原 package.json
node tools/profile-link.mjs uninstall --profile desktop
```

> **多皮肤共存保护**：若同一 DSH profile 中同时装有 `dsh-ink-landscape` 且已启用，首次加载 `dsh-song-landscape` 时会自动休眠于「原皮肤」并在设置行提示冲突；同时支持 `dsh-skin:activate` 互斥事件总线避免叠加打架。

### 本地离线开发与校验

```bash
# 重新制作画卷时运行这四步。安装成品已包含全部图片。
node tools/fetch-refs.mjs
node tools/prep-plates.mjs
node tools/gen-masks.mjs
node tools/bake-song.mjs all

# 组装客户端，校验令牌、图片和临时 profile，再运行离线浏览器验收
node tools/build-client.mjs

node tools/verify.mjs
node tools/probe-qa.mjs --all
node tools/shot-matrix.mjs --offline
node tools/perf-gate.mjs

# 启动离线预览服务
node tools/serve.mjs 54778
# 打开 http://127.0.0.1:54778/preview/index.html
# 或   http://127.0.0.1:54778/preview/settings.html
```

## 四、性能与兼容契约

- **纯合成层动效**：零运行时 CSS/SVG `filter`、零 `<canvas>`、零常驻 `requestAnimationFrame`，仅对 `transform` / `opacity` 做 GPU 合成动画；标签页隐藏（`visibilitychange`）与 `prefers-reduced-motion` 自动暂停。
- **首屏克制**：仅下载当前流派 × 天象 × 明暗的 **1 张** WebP（≤ 120 KB），另色调延迟 4 s 空闲预取（`saveData` 自动跳过）；资源 URL 携带内容哈希 / `ART_VERSION` 绕过 DSH 1 年 `immutable` 缓存。
- **零侵入回退**：切回「原皮肤」或卸载插件后，DSH 逐像素恢复出厂状态。
