<div align="center">
  <img src="./docs/screenshot-main.png" alt="墨界 Inkverse：无限画布、QuickShape、自制笔刷与拖色填充" width="100%">
  <h1>墨界 Inkverse</h1>
  <p><strong>把 Procreate 的手写感，放进一张没有边界的纸。</strong></p>
<p>免费开源 · iPad 独立 App · 无限画布 · Apple Pencil 压感 · 自制笔刷 · QuickShape · 拖色填充 · 图片插入</p>
</div>

<p align="center">
  <a href="https://github.com/Toayoo/inkverse/releases/latest"><strong>⬇️ 下载 iPad App（未签名 IPA）</strong></a>
  &nbsp;·&nbsp;
  <a href="https://toayoo.github.io/inkverse/">在线预览</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/Toayoo/inkverse">GitHub 仓库</a>
</p>

<p align="center">
  <a href="https://github.com/Toayoo/inkverse/actions/workflows/build-ios.yml"><img src="https://github.com/Toayoo/inkverse/actions/workflows/build-ios.yml/badge.svg" alt="Build unsigned IPA"></a>
  <a href="https://github.com/Toayoo/inkverse/actions/workflows/pages.yml"><img src="https://github.com/Toayoo/inkverse/actions/workflows/pages.yml/badge.svg" alt="Deploy web preview"></a>
</p>

> **它不是 Safari 里打开的网页。**  
> 这个仓库会打包出一个独立的 iPad App：桌面有自己的图标，启动后全屏运行，没有地址栏，也不需要先打开 Safari。App 使用 WKWebView 承载已经写好的无限画布绘制引擎（Capacitor 原生外壳），手写笔迹实时渲染在本地。

> **当前状态**：v2.1.0。Web 端已通过 50 个单元测试和 17 个浏览器自动化场景验证；iOS 安装包由 GitHub Actions 在 macOS 26 / Xcode 26 上构建，可在 [GitHub Releases](https://github.com/Toayoo/inkverse/releases/latest) 直接下载未签名 IPA。v2.1.0 起 Apple Pencil 压感改由 WKWebView 原生力度观察器读取，仍需在 iPad 实机上确认最终手感与延迟，欢迎反馈。

---

## 为什么做这个

Procreate 的手感很好，但画布有边界；常见的笔记 App 要么按订阅收费，要么无限画布和手写质感只能二选一。

墨界想做的是：

- **没有页面边界**：画布向四面八方无限延伸，网格、横线、点阵会一直铺下去。
- **接近 Procreate 的书写感**：压感钢笔、带纸纹颗粒的铅笔、马克笔、荧光笔、笔刷橡皮、整笔橡皮和自制笔刷；每一笔都按压力生成不同宽度的矢量轮廓。
- **Procreate 式的辅助**：QuickShape 手绘吸附、色相环 + SV 方形取色、从左侧拖色到封闭区域填充。
- **把图片放进笔记**：从相册或文件选图，作为独立图层插入当前视野，可在图片上方直接书写；笔记、导出与备份都会保留图片。
- **像笔记软件一样管理内容**：多篇笔记、图层、撤销/重做、本地自动保存、导出 PNG 与备份文件。
- **真的可以免费用**：MIT 开源，不订阅、不联网、不注册账号，所有内容只保存在你自己的设备上。

## 功能

### 无限画布

- 世界坐标画布，向任意方向平移，**没有纸张尺寸、没有页数限制**。
- 双指拖动平移、捏合缩放；单指拖动画布（可在「设置 → 单指绘画」中切换）。
- 缩放范围 2% – 800%，左下角一键回到 100%、放大/缩小、**适应全部内容**。
- 平移和缩放时保留视口快照，并只对新露出的边缘/区域增量渲染矢量内容：拖动过程中不会出现白块，松开后再做一次完整的高清矢量重绘。
- 界面面板、笔记库、弹窗和导出流程都带进出过渡动画；导出时显示生成中状态；尊重系统的「减弱动态效果」。

### Procreate 式笔刷

- **钢笔**：压感线条，适合日常书写、勾线。
- **铅笔**：重做为带纸纹颗粒的铅笔：笔迹内部与边缘有石墨颗粒感，压力改变粗细，不再只是低透明度的圆笔。
- **马克笔**：圆头、粗细较均匀，适合标题和重点。
- **荧光笔**：半透明、正片叠底，叠在文字上不会遮挡下面的笔迹。
- **笔刷橡皮**：像素级擦除，只作用于当前图层。
- **整笔橡皮**：划过哪条笔迹就整条删除；一次划过多条笔迹可一步撤销，默认只作用于当前图层。
- **自制笔刷**：把任意绘画笔刷“复制为自制笔刷”，修改名称、笔尖（圆头/平头）、最小粗细、压感曲线、颗粒纹理、起笔/收笔收锋与混合模式，实时预览并保存。自制笔刷会自动进入顶部快捷栏，可再次编辑或删除。
- 每支笔独立记忆**大小、不透明度、平滑度**，带实时笔迹预览。
- 笔刷参数以快照随笔迹保存：修改或删除自制笔刷后，已经画好的笔迹不会变化。
- **Apple Pencil 压感**：iPad App 的 WKWebView 外壳新增原生 `UITouch.force` 观察器，读取 Pencil 力度并按设备最大力度归一化后送入 JS 压感计算，不再依赖 WebKit 可能缺失的 `PointerEvent.pressure`。浏览器预览仍回退到 PointerEvent 压力路径；「设置 → Apple Pencil 压感」下方会显示当前实际使用的压感来源（原生 Pencil / Web 事件），方便确认。WebKit 合并事件中压力为 0 导致整笔变平的问题仍保留修复。
- 输入点经过 Catmull-Rom 平滑和重采样；轮廓旁加入同向圆连接，修复粗笔急转弯时因轮廓自相交产生的“漏风”小孔。

<p align="center">
  <img src="./docs/screenshot-brush.png" alt="铅笔笔刷面板与颗粒笔迹预览" width="46%">
  <img src="./docs/screenshot-color.png" alt="色相环、饱和度/明度方块与 RGB 滑杆" width="52%">
</p>

### QuickShape 形状吸附

- 画完形状后**保持笔不抬起**，停在结尾约 0.46 秒（可在「设置 → 吸附等待时长」调整为 0.30–0.90 秒），当前笔迹自动吸附成规整形状。停笔时的轻微手抖（<2.6 CSS px）不会重置等待计时。
- 支持：直线、弧线、折线（包括箭头状的连续折线）、圆 / 椭圆、三角形、矩形 / 正方形、一般四边形。
- **吸附后继续按住拖动，会实时缩放、旋转已经吸附好的形状**；抬笔才确认。想保留手绘，在触发吸附前抬笔即可，也可以关闭形状识别。
- 箭头按“折线逐段拉直”处理，不会自动额外补画箭头；分开几笔画出的箭头与 Procreate 的 QuickShape 一样会分别吸附。
- 识别在本地完成，结果仍是一条普通笔迹（沿用当前颜色、笔刷与图层），可正常撤销/重做。
- v2.1.0 重写了闭合形状判定：对带抖动、圆角、轻微缺口的轮廓做多尺度简化与拟合误差校验，并用凸包最小外接矩形的填充率（矩形接近 1、椭圆只有 π/4）把“圆角矩形”优先判成矩形，再检查三角形 / 四边形或椭圆。用模拟手绘压力测试集验证：抖动矩形、圆角矩形、椭圆、三角形、直线、弧线和箭头折线全部识别正确，矩形不再被误判为椭圆，波浪线和涂鸦也不会被强行吸成折线。
- 可选后续增强：第二指按下后 15° 磁吸旋转，以及强制正圆 / 正方形 / 等边三角形。

### 插入图片

- 顶部右侧新增**图片按钮**：点按后从相册或文件选择图片（JPG、PNG、HEIC/HEIF 等，iPadOS 可解码的格式），插入到当前视野中心。
- 每次插入会新建一个「图片 N」图层并选中，放在原当前图层上方；图片绘制在该图层笔迹下方，所以直接在最上层书写即可给图片做标注。可以在图层面板里隐藏、删除、复制、上下移动这个图层。
- 图片会按比例缩小（最长边 1600 px 上限）并重新编码保存；太大或太小的图都会先适配到当前视野（最大 68% × 62%，小图放大到最长边 160 px 左右）。HEIC 也会转成通用格式，重新打开和导出都正常。
- 插入是可撤销的；自动保存、当前视图 / 全部内容 PNG 导出、备份与导入都会包含图片。整笔橡皮不会删除图片；笔刷橡皮会在当前图层擦掉图像像素。
- 当前版本只支持“插入到当前视野中心”，尚不支持插入后拖动位置、缩放、旋转或裁剪。

<p align="center">
  <img src="./docs/screenshot-image.png" alt="把图片插入为独立图层并在上方书写" width="100%">
</p>

### 颜色、吸管与拖色填充

- 右侧「颜色」面板提供**色相环 + 下方正方形 SV 取色区**：色环选色相，方块横向调节饱和度、纵向调节明度；同时保留 RGB 滑杆、十六进制显示、常用色板、最近颜色与系统取色器入口。
- **吸管**常驻左侧快捷区：点一下吸管，再点画布任意位置即可取色，取完自动回到原工具，并写入最近颜色。快捷键 `I`。
- **拖色填充**：按住左侧当前颜色圆点，拖到画布中的封闭图形内部松手即可填色，类似 Procreate 的 ColorDrop。默认只以当前图层笔迹为边界；在「设置 → 参考全部可见图层」开启后，其他可见图层的笔迹也能作为边界，颜色始终填到当前图层。
- 填充以栅格色块保存（本版没有单独的油漆桶按钮）。它在当前图层笔迹下方渲染，不会盖住轮廓线；放大很多倍或导出超大图时边缘可能不如矢量笔迹锐利。
- 左侧快捷区还显示当前颜色、最近四个颜色以及**粗细 / 不透明度**滑杆；左侧旧竖向工具栏已取消。

### 顶部快捷栏与界面

- **顶部中央**：横向滚动的笔刷快捷栏，包含钢笔、铅笔、马克笔、荧光笔、笔刷橡皮、整笔橡皮、自制笔刷与「自制」入口；放不下时可左右滑动。
- **顶部右侧**：撤销、重做、插入图片、笔刷设置、图层、设置。原来的「纸张」与「导出」入口已移入「设置」。
- **右侧面板**：笔刷、颜色、图层、设置四个标签页。设置里集中了单指绘画、压感、QuickShape、吸附等待时长、纸张样式与颜色、填充参考范围、导出与备份、清除数据。

### 多种底板

「设置 → 纸张」内置 4 种无限延伸的底板：

| 底板 | 说明 |
| --- | --- |
| 空白 | 纯净纸张，适合自由排版、拼贴、绘画 |
| 点阵 | 轻量圆点网格，适合手账、思维导图 |
| 方格 | 小格子画布，适合数学、工程、图表 |
| 横线 | 常规横线纸，适合课堂笔记、日记 |

纸张颜色、网格颜色、网格间距都可以调整。底板不是图片，也不是只铺满当前屏幕；它会随着画布无限延伸。

<p align="center">
  <img src="./docs/screenshot-paper.png" alt="设置里的纸张样式、颜色与间距" width="44%">
</p>

### 图层

- 新建、复制、上移、下移、重命名、删除、显示/隐藏图层。
- 每个图层独立不透明度；橡皮只擦当前图层；整笔橡皮只删除当前图层的整条笔迹（不会删除填充色块）。
- 绘制、橡皮、图层结构操作都进入撤销/重做历史（最多 80 步）。

<p align="center">
  <img src="./docs/screenshot-layers.png" alt="图层面板与多图层示例" width="78%">
</p>

### 笔记管理

- 笔记库：新建、打开、重命名、创建副本、删除，带当前画布缩略图。
- 本地自动保存，标题、图层、纸张、相机位置都会恢复。
- 导出 **当前视图 PNG**、**全部内容 PNG**，或可再次导入的 **笔记备份文件（.inkverse.json）**；备份包含笔迹、填充、图层、底板、自定义笔刷参数快照与相机位置。
- iPad App 内通过系统分享面板存储到「文件」、照片或发送到其他 App；导入通过系统文件选择器完成。
- 导出入口在「设置 → 导出与备份」；导出时有生成中状态与淡出动画，成功后会显示提示。

### 其他

- 深色界面，适配 iPad 横屏/竖屏、Split View 与 Stage Manager 下的窄窗口。
- 面板、弹窗、笔记库、导出与提示卡都有过渡动画，并尊重系统「减弱动态效果」。
- 离线可用：App 自带全部资源，不需要网络。
- 浏览器预览版是 PWA，可安装到主屏幕并离线启动。
- 无账号、无遥测、无广告；笔记内容不会离开设备。

## 安装到 iPad

> 需要：一台 Windows 或 Mac 电脑、iPad（iPadOS 15 或更新）、数据线、任意免费 Apple ID。如果想自己从源码重新构建，还需要一个 GitHub 账号。  
> 不需要：Mac、付费开发者账号、App Store。

### 最快：直接下载已构建的 IPA

打开 [GitHub Releases](https://github.com/Toayoo/inkverse/releases/latest)，下载 `Inkverse-unsigned.ipa`，然后直接跳到[第 3 步](#第-3-步用免费-apple-id-签名并安装)签名安装。

下面的第 1、2 步只适用于想自己修改代码、重新构建的情况。

### 第 1 步：把仓库放到 GitHub

本仓库地址是 [Toayoo/inkverse](https://github.com/Toayoo/inkverse)，可以直接 **Fork**；如果要把本项目部署到你自己的仓库，新建仓库后推送到 `main` 分支：

```bash
git init -b main
git add .
git commit -m "Initial commit: 墨界 Inkverse"
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin main
```

### 第 2 步：让 GitHub 自动编译 IPA（可选）

仓库里的 `.github/workflows/build-ios.yml` 会使用 GitHub 的 macOS 26 云构建机（Xcode 26 + Swift Package Manager）自动编译：

1. 打开仓库的 **Actions** 页面。
2. 选择 **Build unsigned iPad IPA**。
3. 如果是首次，点 **Enable workflow** / **I understand my workflows, go ahead and enable them**。
4. 点击 **Run workflow**，确认 `main` 分支，等待任务变绿（通常几分钟）。
   - 推送到 `main` 时也会自动触发。
5. 打开这次运行结果，在页面底部的 **Artifacts** 下载 `Inkverse-unsigned-ipa`。
6. 下载得到的是一个 zip，解压后得到未签名的 **`Inkverse-unsigned.ipa`**。

工作流只负责编译，不会签名，也不需要向 GitHub 提供 Apple ID 或证书。

### 第 3 步：用免费 Apple ID 签名并安装

#### 方案 A：Sideloadly（Windows 上最简单）

1. 从 [sideloadly.io](https://sideloadly.io/) 安装 Sideloadly；Windows 需要 Apple 的 iTunes / Apple Devices 驱动。
2. 用数据线连接 iPad，在 iPad 上点「信任此电脑」。
3. 把 `Inkverse-unsigned.ipa` 拖进 Sideloadly，输入你的 Apple ID。
4. 点击 **Start**，按提示输入双重验证码，等待签名并安装完成。
5. 首次打开若提示不受信任：在 iPad 的 **设置 → 通用 → VPN 与设备管理** 中信任你的 Apple ID 证书。
6. 如果系统提示开启「开发者模式」，按提示到 **设置 → 隐私与安全性 → 开发者模式** 开启并重启。

#### 方案 B：AltStore（可以自动续签）

1. 在电脑上安装 AltServer，连接 iPad，用同一个 Apple ID 把 AltStore 安装到 iPad。
2. 用 AltServer 或 AltStore 的「安装 IPA」功能安装 `Inkverse-unsigned.ipa`。
3. 保持电脑和 iPad 在同一个 Wi-Fi，并运行 AltServer，AltStore 可以在签名过期前自动续签。

#### 方案 C：有 Mac 的话

```bash
npm ci
npm run build
npx cap sync ios
npx cap open ios
```

在 Xcode 26 中选择 `App` target，给 **Signing & Capabilities** 选择你自己的 Team，连接 iPad 后直接 Run 即可。免费 Apple ID 同样可以安装，只是 7 天需要续签。

### 关于 7 天有效期（重要）

免费 Apple ID 的签名有效期是 **7 天**，这是 Apple 的限制，所有免费侧载 IPA 都一样。到期后 App 会提示无法打开，重新用 Sideloadly 签名安装，或让 AltStore 自动续签即可。

**续签/覆盖安装时不要先删除 App。** 卸载会清空本地笔记。建议每次续签前先用 App 内的「设置 → 导出与备份 → 备份笔记文件」留一份备份。

### 可选：先通过浏览器预览

如果只是想先看看界面，仓库还配置了可选的 GitHub Pages 工作流：

1. 在仓库的 **Settings → Pages → Build and deployment** 中，把 **Source** 选为 **GitHub Actions**。
2. 运行 **Deploy web preview to GitHub Pages** 工作流（推送到 `main` 会自动触发）。
3. 打开 `https://<你的用户名>.github.io/<仓库名>/`。

这只是网页预览，不是最终形态；要让 iPad 上出现独立图标，请按上面的 IPA 步骤安装。

## 使用说明

### 书写与导航

| 操作 | 效果 |
| --- | --- |
| Apple Pencil 在画布上书写 | 当前工具落笔，支持压感 |
| 单指拖动（关闭「单指绘画」时） | 平移画布 |
| 单指书写（开启「单指绘画」时） | 用当前工具绘画；双指仍可移动/缩放 |
| 双指拖动 / 捏合 | 平移 / 缩放，缩放以双指中点为中心 |
| 笔刷橡皮 / 整笔橡皮 | 只作用于当前图层；整笔橡皮会把划过的笔迹整条删除 |
| 画完停住不抬约 0.46 秒 | QuickShape 吸附成直线、弧线、折线、圆/椭圆、三角形或四边形；继续拖动可缩放/旋转，抬笔确认 |
| 按住左侧当前颜色圆点，拖到封闭图形内部松手 | 拖色填充（默认参考当前图层，可在设置中改为参考全部可见图层） |
| 点击左侧吸管再点画布 | 从画布取色，取完回到原工具（快捷键 `I`） |
| 左下角按钮 | 缩放、回到 100%、适应全部内容 |

> iPadOS 的 WebKit 限制：Apple Pencil 接触屏幕时，系统会把触摸输入让给手写笔，手指和 Pencil 不能严格同时输入。这是系统级行为，也顺带带来了很强的防误触效果。

### 界面

- **顶部左侧**：笔记库、标题、保存状态。
- **顶部中央**：横向滚动的笔刷快捷栏：钢笔、铅笔、马克笔、荧光笔、笔刷橡皮、整笔橡皮、自制笔刷，以及「自制」入口。
- **顶部右侧**：撤销/重做、笔刷设置、图层、设置。
- **左侧快捷区**：当前颜色、吸管、最近颜色、粗细与不透明度滑杆。
- **左下角**：缩放控制与「适应全部内容」。
- **右侧面板**：笔刷、颜色、图层、设置四个标签页。「设置」里包含单指绘画、压感、QuickShape 与等待时长、纸张、填充参考范围、导出与备份、清除数据。
- **颜色面板**：色相环 + 饱和度/明度方块、RGB 滑杆、常用色板、最近颜色与系统取色器。

常用快捷键：`B` 钢笔、`P` 铅笔、`M` 马克笔、`H` 荧光笔、`E` 笔刷橡皮、`Shift+E` 整笔橡皮、`I` 吸管、`[`/`]` 调整粗细、`F` 适应全部内容、`0` 回到 100%、`+`/`-` 缩放、`⌘Z`/`⇧⌘Z` 撤销/重做。

### 图层

图层从上到下排列，盖在下面的图层之上。选中一个图层后书写，笔迹和拖色填充只会落在当前图层。通过眼睛按钮隐藏图层；隐藏的图层不能直接绘制。笔刷橡皮和整笔橡皮只对当前图层有效——要擦掉某一层的字，先选中它。填充色块位于当前图层笔迹的下方，不会被整笔橡皮当成笔迹删除。

### 备份与导出

「设置 → 导出与备份」有三项：

- **当前视图 PNG**：导出当前相机看到的画面（按设备像素渲染，不含 UI）。
- **全部内容 PNG**：计算所有可见图层的范围，拼成一张长边不超过 4096 像素的大图。
- **备份笔记文件**：导出 `.inkverse.json`，包含全部笔迹（含笔刷参数快照与填充色块）、图层、底板和相机位置，可重新导入旧版 v1.1 备份；不包含缩略图，以减小体积。

备份文件可以在笔记库的「导入备份」中重新导入（导入后会作为新笔记加入）。

## 常见问题

**GitHub Actions 里显示 Success，但我要去哪里找 App？**  
在 Actions 运行详情页的 **Artifacts** 区域下载 `Inkverse-unsigned-ipa`；下载的是压缩包，解压后才是 `.ipa`。Artifact 有保留期限，过期后重新运行工作流即可。

**可以直接把这个 IPA 装到 iPad 吗？**  
不能直接装：它是未签名的，需要 Sideloadly、AltStore 或 Xcode 用你的 Apple ID 重签一次。这样做的好处是不需要付费开发者账号。

**为什么不做成 App Store 应用？**  
App Store 发布需要付费 Apple Developer 账号并通过审核；当前版本基于 WKWebView 外壳，也更适合侧载。长期来看，如果手写体验验证成功，原生重写后再考虑上架会更稳妥。

**换一台 iPad 或删除 App 后，笔记还在吗？**  
不在。数据只存在当前 App 的本地存储里，请提前导出备份文件。浏览器预览版和 iPad App 的数据也是彼此独立的。

**签名到期后续签，笔记会丢吗？**  
只要覆盖安装、没有先卸载 App，本地数据通常保留。为了保险，续签前导出备份。

**侧载工具提示 Bundle ID 冲突 / 签名失败怎么办？**  
如果是 GitHub Actions 编译失败，先查看日志里出错的步骤。如果是 Sideloadly/AltStore 签名失败，可把 `capacitor.config.json` 和 `ios/App/App.xcodeproj/project.pbxproj` 中的 `com.inkverse.notes` 换成你自己的标识（如 `com.example.inkverse`），重新构建后再试。

## 项目结构

```text
.
├─ index.html                 界面骨架
├─ styles.css                 iPad 优先的界面样式
├─ src/
│  ├─ main.js                 交互、状态、笔记库、导入导出
│  ├─ geometry.js             相机数学、笔迹轮廓生成、平滑与采样
│  ├─ brushes.js              内置笔刷默认值、压力曲线与笔刷快照
│  ├─ renderer.js             Canvas 2D 分层渲染、增量导航、颗粒纹理、填充色块与边界蒙版
│  ├─ model.js                笔记/图层/笔迹/填充数据模型与规范化
│  ├─ settings.js             设置、色环换算、自制笔刷与调色板
│  ├─ shapes.js               QuickShape 识别、化简与直线/弧线/椭圆/多边形拟合
│  ├─ fill.js                 封闭区域洪泛填充与填充色块生成
│  ├─ erase.js                整笔橡皮命中检测
│  ├─ pressure.js             Apple Pencil 合并事件压力回退
│  ├─ color-wheel.js          色相环 + 饱和度/明度方块取色器
│  └─ store.js                IndexedDB 持久化
├─ public/
│  ├─ icons/                  PWA 与 App 图标
│  ├─ manifest.webmanifest
│  └─ sw.js                   浏览器版离线缓存
├─ ios/                       Capacitor 生成的 Xcode 工程（SPM）
├─ assets/                    图标/启动图的源文件
├─ tests/                     Node 单元测试
├─ docs/                      README 截图
├─ .github/workflows/
│  ├─ build-ios.yml           自动生成未签名 IPA
│  └─ pages.yml               可选：发布网页预览到 GitHub Pages
├─ capacitor.config.json
├─ vite.config.js
└─ package.json
```

## 开发

需要 Node.js 24+。iOS 构建需要 macOS 上安装 Xcode 26+（Capacitor 8 使用 Swift Package Manager，不再需要 CocoaPods）。

```bash
npm ci
npm run dev          # 本地浏览器预览
npm test             # 50 个 Node 单元测试
npm run build        # 构建网页资源到 dist/
npm run ios:sync     # 构建并同步到 ios/ 工程
```

本版还执行了 17 个浏览器自动化场景（绘制、压感回退、原生压感桥接模拟、布局与图层、色环/吸管、自制笔刷、QuickShape 稳健性、整笔橡皮、拖色填充、增量导航、导出/导入动画、触控、笔记库、离线重载、响应式布局、图片插入与刷新/备份）。端到端脚本位于开发工具目录，不随 App 打包。

在 Mac 上：

```bash
npm run ios:sync
npx cap open ios     # 用 Xcode 打开工程
```

或者不打开 Xcode，手动构建一个未签名包：

```bash
xcodebuild \
  -project ios/App/App.xcodeproj \
  -scheme App \
  -configuration Release \
  -sdk iphoneos \
  -destination 'generic/platform=iOS' \
  -derivedDataPath build \
  CODE_SIGNING_ALLOWED=NO CODE_SIGNING_REQUIRED=NO CODE_SIGN_IDENTITY="" \
  build
```

### 加一种新底板 / 新画笔

- 新底板：在 `src/settings.js` 的 `PAPER_STYLES` 增加类型，并在 `src/renderer.js` 的 `drawBackground()` 增加绘制逻辑；设置里的纸张选项会自动出现新按钮。
- 新内置画笔：在 `src/brushes.js` 的 `TOOLS` 中增加预设（默认值、压力曲线、颗粒、笔尖、收锋、混合模式），并把它的 id 加入 `BUILTIN_BRUSH_ORDER`；顶部快捷栏与设置会自动包含它。保存的旧笔迹不会受新预设影响。
- 新的自制参数：在 `brushes.js` 的渲染字段与 `index.html` 的笔刷编辑弹窗里同步加入，并在 `renderer.js` / `geometry.js` 中读取。

## 数据与隐私

- 所有笔迹、填充、插入的图片、笔记、设置与自制笔刷都存在设备的 IndexedDB（数据库名 `inkverse-local`）。
- 应用不发起任何分析、广告或远程同步请求；截图中的演示内容也不会被内置到 App 中。
- 浏览器版会注册 Service Worker 以缓存静态资源，仅用于离线加载，同样不传输数据。
- 清理 Safari 网站数据、删除 App 或恢复设备会清空本地笔记。请用「备份笔记文件」做长期保存。

## 已知限制与验证范围

这是 v2.1.0，目标是把「无限画布 + 手写笔记 + Procreate 式常用辅助 + 图片排版」做完整，而不是复制 Procreate 的全部能力：

- 绘制引擎运行在 WKWebView 中，不是 PencilKit / Metal 原生画布。Apple Pencil 的手写延迟、防误触与系统级联动可能不如 Procreate；没有 Pencil 双击切换工具、倾斜阴影、涂抹、动画辅助等。
- **压感**：v2.1.0 起 iPad App 使用原生 WKWebView 外壳读取 `UITouch.force`，不再依赖 PointerEvent 压力；该桥接已通过代码构建与模拟输入验证，但我无法替你在真机上测试最终手感与延迟。若设置页「压感来源」仍显示“Web 事件”，请把该行文字反馈给我，可能还需要按设备继续校准力度曲线。
- **铅笔颗粒**是程序化纹理（可调强度），不是扫描纸纹级的手绘材质；自定义笔刷不支持导入外部笔尖/纹理图片，也不含流量/Wet Mix/双笔刷/颜色动态等高级参数。
- **QuickShape** 是本地几何启发式识别（不是机器学习模型）：支持直线、弧线、折线（含箭头折线）、圆/椭圆、三角形、矩形与四边形；不识别五角星、正多边形等其他形状。v2.1.0 针对抖动、圆角与轻微缺口重写了判定，但特别潦草或不闭合的图形仍可能吸附失败或落到近似类别；写出很规整的笔画并长时间停顿也可能触发吸附，可关闭识别或调长等待时长。暂未实现第二指磁吸旋转与强制正圆/正方形。
- **图片插入**：当前只能在当前视野中心插入并作为独立图层，暂不支持拖动/缩放/旋转/裁剪，也不支持从剪贴板直接粘贴；图片会缩到最长边 1600 px 再保存，备份文件会随之变大。整笔橡皮只删除笔迹，不删除图片。
- **拖色填充**保存为栅格色块（不是矢量），高倍放大或超大图导出时边缘可能变软；填充不会随之后新增/修改的轮廓自动重算；整笔橡皮只删除笔迹，不删除填充。
- 没有套索/区域选择、移动已画笔迹、文字输入框、复制粘贴笔迹（QuickShape 吸附后的形状可缩放旋转）。
- 图层合成在软件里完成；极大的笔记（数万笔）在低端 iPad 上可能出现完整重绘变慢。增量导航只补画新露出区域，但松手后仍需一次全量矢量重绘。可以按图层隐藏内容或拆分到多篇笔记。
- 没有 iCloud / 跨设备同步，数据只在本机。
- 验证范围：50 个 Node 单元测试和 17 个浏览器自动化场景已执行通过（含原生压感桥接模拟、旧版笔记/备份兼容、模拟压感、拖色填充、QuickShape 稳健性、整笔橡皮、增量导航、离线重载、图片插入与刷新/备份）；iOS 安装包由 GitHub Actions 在 macOS 26 / Xcode 26 上成功编译；尚未在 iPad 实机 + Apple Pencil 上验证最终压感手感、手写延迟与压感曲线。发现问题可以带日志提 Issue。
- 采用免费侧载，签名 7 天到期；它不适合作为 App Store 长期分发的最终形态。如果这个项目验证成功，下一步值得把绘制层迁移到原生 Swift + PencilKit/Metal，保留现有的无限画布与交互设计。

### 路线图

- [ ] 原生 PencilKit / Metal 绘制后端，进一步接近 Procreate 手感
- [ ] 套索选择、移动/缩放笔迹
- [x] 图片插入（当前固定居中、作为独立图层）
- [ ] 图片拖动/缩放/裁剪、文字框
- [ ] 更多底板（康奈尔、周计划、音乐五线谱等）
- [ ] 手势设置（双指轻点撤销、三指重做等）
- [ ] QuickShape 第二指 15° 磁吸旋转、强制正圆/正方形/等边三角形
- [ ] 拖色填充阈值调节、更多自制笔刷参数（流量、纹理导入等）
- [ ] iCloud / 本地文件夹同步
- [ ] App Store 版本（需要 Apple Developer 账号，并评估原生重写）

## 许可

[MIT](./LICENSE)

第三方依赖：Capacitor、@capacitor/filesystem、@capacitor/share、Vite（均为 MIT）。图标与界面文案为本项目原创。

---

<div align="center"><sub>墨界 Inkverse · 一支笔，一张没有边界的纸。</sub></div>
