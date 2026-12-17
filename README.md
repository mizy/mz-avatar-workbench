# 数字人工作台

[打开公开版](https://mizy.github.io/mz-avatar-workbench/) · 浏览器内运行，不用注册。

## 核心价值：让生成的角色能上场

面向做项目演示、视频和个人主页的创作者，把「能转着看」的 3D 角色做成「能放心剪进视频、还能在下一期继续用」的演员。首个场景是把一段 15 秒的角色解说放进视频角落，而不是再做一个模型展柜。

- **先试镜。** 用同一套握拳、逐指弯曲、翻掌、举臂和转身动作验收角色。指出哪只手、哪根手指、哪一帧出了问题，并能查看修复前后；存在连指、反折或袖口串动时，不把「绑骨成功」当成验收通过。
- **再出镜。** 计划把本机配音、口型和招呼／指向／讲解动作编成可剪辑的片段，优先交付透明 PNG 序列和 WAV。缺少脸部形变的模型会明确标记不支持口型。已经验收的角色、动作和贴图可以复用于下一段视频或主页。
- **怎么衡量。** 首版目标为 6 个不同体型角色 × 5 个动作，至少 27/30 组合无明显反折、串动或穿模，且所有已知严重坏例都能拦下。邀请 5 位创作者盲测，目标为至少 4 位在 10 分钟内导出首段、至少 3 位一周内主动做第二段。

这是产品路线和验收目标。试镜首版先提供浏览器内结构检查和可定位的人工验收；不会自动断言衣服、手指和足底接触无异常。透明片段导出、真人配音驱动口型未交付。

## 当前版本
- **3D 试镜**：直接选取或拖入自包含 GLB/VRM，模型不离开本浏览器。区分静态网格、蒙皮权重、已识别手指和形变通道。动作按实际可映射关节逐项开放，未识别时不猜、不标通过。可在时间轴记录人工通过/问题帧，用另一版本在同一固定视向和动作时刻复验；基线和记录仅保留在当前页，刷新清空。
- **3D 外观**：「原材质 / 二次元色阶」只改变舞台渲染，不改原 GLB、纹理、蒙皮、姿势或动作。二次元是分阶光照，不是图像生成或模型转换。
- **2D 试演**：原创角色「青鸢」从同一张生成原画拆成头、躯干和左右上臂、前臂、手共 8 张透明图。关节链和带权重的纹理网格驱动肩、肘、腕，避免硬切关节；另有眼睑、口型与发梢的局部变形。原画与拆图工具位于 `source/puppet-art/qingyuan/` 和 `source/tools/split-qingyuan.py`，网页仅缓存透明部件和静态后备图。可切换挥手、口型、转头、双手介绍，拖时间轴或显示骨骼。暂不导入 Live2D Cubism 文件，不使用麦克风。

- 「深蓝工作室 · 全身版」是项目原创角色，基于工作室原设定补齐腿、鞋和全身蒙皮。支持四支真人动捕；面部几何随模型保留，不附个人配音，不宣称单指动捕。
- 「卡通少年」使用 [Mint CC0 模型](https://mint.gg/free-3d-models/cartoon-character-in-t-pose)再绑骨。原贴图保留，手腕、髋膝脚均能随舞蹈运动；不是独立手指或口型示例。
- 默认打开已公开的主页导览员。乌卡（Uka）来自 [MMDAgent-EX 原作者仓库](https://github.com/mmdagent-ex/uka/tree/659f0d1a740fec68bb2817dc9c694a35e7a15f12)，内置 PMX、贴图、9 个原版 VMD。模型和动作原样使用，贴图最大边缩至 1024 px。
- 两只原创机器人另有 3 段原创 VMD 舞蹈、10 段动作和 4 个姿势；通用人偶保留 7 段 GLB 动作。保留快选、空格播放、拖时间轴和查看骨架。原版 Uka VMD 是表情／对话动作，不标作舞蹈。四支真人动捕舞蹈「萨尔萨／查尔斯顿／街舞 Toprock／印度舞」可跨角色播放；八骨的主页导览员只还原上半身。录制数据来自 CMU Graphics Lab（61_01、93_08、85_11、94_01），换成各角色自己的骨骼，舞蹈按原段落播放，默认不循环。本项目不含配乐，不模拟衣物、头发及刚体物理。
- 线上与 Mac 的**公开版预览**使用同一个 `docs/` 发布目录；公开版不包含私有角色目录和上传入口。本地文件选择只由浏览器解析；另保留现成可直接播放的公共素材，完整来源和许可链接保留在仓库的许可声明中。可安装为 PWA，首次联网并完成缓存后可断网试播。
- 使用 mz-3d-viewer WebGPU，不支持时回退 WebGL 2。相机根据实际姿势更新深度裁切，不改变缩放和取景。

原创机器人和通用人偶示例按 CC0 开放。主页导览员不按 CC0 再授权，不附带录音或声纹。通用人偶的动作来自 [Quaternius](https://quaternius.com/packs/universalanimationlibrary.html)，由 [KinemIQ 整理及导出](https://github.com/Kinemiq/free-game-animations/releases/tag/v1.0)，本项目只合并了非战斗示例。依赖和素材归属见[许可声明](docs/notices.txt)。

视觉主题：以 [Theme Factory 的 Ocean Depths](https://github.com/anthropics/skills/blob/main/skills/theme-factory/themes/ocean-depths.md) 为参考，用深蓝舞台、暖白底色和少量青色区分重点控件。中文界面使用系统字体，不依赖外部字体请求。

## 开发及本地验证

`docs/` 是随提交发布的静态站点：`python3 -m http.server 8796 --directory docs`。不要直接用 `file://` 打开，否则安装和离线缓存不可用。

`source/` 存放应用源码、离线缓存模板、构建脚本以及原创示例与 MMD 测试夹具的生成器。构建需要 Python 3.9+ / Pillow、Blender 4.5+、`mz-3d-viewer` 的 dist-lib 和匹配的 Three.js 发行目录。本发布使用 [查看器提交 `0fcf89f`](https://github.com/mizy/mz-3d-viewer/commit/0fcf89f3111739e4d0fd8a56f86676931ee119f8) 与 Three.js r187。MMD 加载器和许可文件保留在 `docs/app/vendor/mmd/`。

```sh
mkdir -p /tmp/avatar-assets
blender -b -t 2 --python source/tools/make-demo.py -- --mmd /tmp/avatar-assets/lagoon.glb
blender -b -t 2 --python source/tools/make-demo.py -- --mmd --ember /tmp/avatar-assets/ember.glb
curl -fL https://mizy.github.io/assets/avatar/guide-expressions.glb -o /tmp/avatar-assets/home-guide.glb
python3 source/tools/merge-cc0-clips.py /path/to/KinemIQ_Free_Animations_CC0_GLB.zip /tmp/avatar-assets/cc0-mannequin.glb
git clone https://github.com/mmdagent-ex/uka.git /tmp/uka-source
git -C /tmp/uka-source checkout 659f0d1a740fec68bb2817dc9c694a35e7a15f12
python3 source/tools/bundle-uka.py /tmp/uka-source /tmp/avatar-assets/uka.zip
curl -fL https://mint.gg/free-3d-models/download/cartoon-character-in-t-pose -o /tmp/avatar-assets/mint-source.glb
blender -b -t 2 --python source/tools/rig-mint-preview.py -- /tmp/avatar-assets/mint-source.glb /tmp/avatar-assets/mint-cartoon-rig.glb
# Exact release: use the reviewed binary from this checkout.
cp docs/assets/studio-a-dance.glb /tmp/avatar-assets/Studio-A-Dance.glb
# 从文末固定的 CMU 镜像取这四份 ZIP，解压为 61_01.bvh、93_08.bvh、85_11.bvh、94_01.bvh
python3 source/tools/build.py --dance-sources /tmp/cmu-dances --viewer /path/to/dist-lib \
  --three /path/to/three --viewer-license /path/to/mz-3d-viewer/LICENSE \
  --mmd-vendor docs/app/vendor/mmd --demo /tmp/avatar-assets/lagoon.glb \
  --cc0-demo /tmp/avatar-assets/cc0-mannequin.glb --mmd-demos /tmp/avatar-assets \
  --public-guide /tmp/avatar-assets/home-guide.glb --uka /tmp/avatar-assets/uka.zip --mint-demo /tmp/avatar-assets/mint-cartoon-rig.glb \
  --studio-demo /tmp/avatar-assets/Studio-A-Dance.glb --out /tmp/avatar-release
```

原创全身模型可另用 `blender -b -t 2 --python source/tools/make-studio-dance.py -- --out /tmp/studio-a-candidate` 重建。Blender 二进制输出不保证逐字节相同；正式构建只认经过复验的入库文件，生成的新文件先单独验证。

上游 GLB 压缩包 SHA-256：`64ca5ab4a92c9da079c5e88ca509391b0a58a24ccf2a1307b16e2f0fc6b23ffc`。本机有 Chrome 和 Playwright 时，启动本地服务后，运行 `node source/tools/presets.cjs` 验证两种渲染、姿势试播及断网打开，`BASE` 可指定其它测试地址。 用 `node source/tools/verify-dances.cjs` 回归四段舞蹈与离线缓存；用 `node source/tools/verify-fullbody-skin.cjs` 核对原创角色的双腕、双膝和双脚均有蒙皮权重且随播放转动，设 `RIG=mint` 校验 CC0 卡通少年。

可只修改应用壳而不更新已审公共资产：运行 `python3 source/tools/release-shell.py`，再跑 `node source/tools/verify-audition.cjs` 检查切换、选取、无上传、材质复原和问题帧复验。
从旧版 PWA 更新：联网打开同一地址下的 `refresh.html`，它绕过旧版页面缓存，切换到新版本后自动打开工作台，无需清理其他网站的数据。

Mac 本机预览可直接启动同一个目录：

```sh
python3 source/tools/serve-preview.py --site docs
```

地址：`http://127.0.0.1:8772/`，只监听回环地址。直接预览 `docs/` 时，角色与 GitHub Pages 一致；下文的私有资产预览不属于公开发布。

舞蹈镜像（固定提交）：[61_01 萨尔萨](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-060-075/61/Data/61_01.zip)、[93_08 查尔斯顿](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-086-094/93/Data/93_08.zip)、[85_11 街舞 Toprock](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-081-085/85/Data/85_11.zip)、[94_01 印度舞](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-086-094/94/Data/94_01.zip)。供复建使用；工作台使用者无需下载文件。

## 仓库与发布边界

- **公开工作台（本仓库）：** 维护唯一一份工作台源码、PWA、预览和动作播放，以及后续体检与导出功能。只发布原创且允许公开分发，或已核对再分发权限的示例角色、动作和贴图；随包记录来源与许可。
- **私有资产仓库：** 保留需版本管理的角色源文件、修复对照、校准和验证工具。目标是给同一套工作台提供标准角色包，不维护第二套产品界面。未确认分发许可的第三方下载资源默认留本机，不随工作台分发。
- **只留本机、不进任何 Git：** 原始录音、声纹参考、个人配音示范、密钥，以及禁止入库的素材。私有 Git 不用来备份这些数据。

公开发布应从空输出目录构建，只打包明确列入发布清单的资产。发布前核对最终文件和 PWA 缓存清单，不以界面是否显示为准。下文的本机预览是当前以同一工作台生成的临时覆盖目录，不是独立维护的版本，也不作为公开构建输入。

## 本机角色与配音

公共 `docs/` 不含私人角色、语音文件或声纹。用 `source/tools/build-local-studio.py --avatar ~/projects/mz-avatar --voice <本机已合成示范 WAV> --out <mz-avatar/local/ 下尚不存在的目录>` 生成单独的本机版本。只复制项目自身制作的角色版本和匿名合成示范，不复制录音参考，也不把私有资源加入离线缓存清单。

用 `source/tools/serve-preview.py --site <生成目录> --port 8772` 在回环地址打开。角色区不列机器人、乌卡或下载的参考角色。深蓝外套用 `--navy` 指向通过验证的私有 GLB。全身角色共用待机、点头、招手和三段真人动捕；胸像按实际模型使用头颈、上半身已有骨骼。角色附真实手部状态：有独立指骨可以运行「手指检查 · 张合与分指」，未分开的网格只允许腕掌动作。已撤下的早期深蓝模型只保留在本机资产库。可运行 `python3 source/tools/check-local-roster.py <生成目录>/private-studio` 检查有权重的实际骨骼。配音可在当前角色播放；没有口型形变时使用点头动作。此本机目录不要发布到 GitHub Pages。

局部大幅握拳形变仍有待修；「手指检查」是复查入口，不是对每一帧穿模或握拳质量的担保。配音胸像保留原有口型。

### 独立画件拼装：北行

「北行」的素材是独立绘制的九格部件图，不是从完成的整幅角色图反切。脚本 `source/tools/split-northbound.py` 只裁九格并去背景，保留源图。九种贴图合成 15 个部件实例；两侧手脚共用镜像贴图。网页可看零件、查看关节、拖动时间轴和复位。

`source/app/parts-rig.mjs` 的 `RIG` 是独立于动作与显示的装配数据：`parent` 为父件，`at` 是父件关节原点坐标系内的装配点（像素），`pivot` 是本件贴图中的归一化枢轴，`size` 是挂载尺寸，`range` 是局部角度限制，`order` 仅用于绘制顺序。当前是正向运动学预设，不是布娃娃物理。接物理时另加碰撞形状与质量，在这些接点上建立铰链；不要把贴图轮廓当作物理碰撞体。

用 `node source/tools/verify-parts.cjs` 检查装配长度、角度限制与边界，实播各动作、切换零件页和离线运行。

### 半身偶像：星弥

星弥是同一角色的正脸、四分之三脸、完整侧脸三张原画。构建工具 `source/tools/build-aster-turn.py` 用鼻尖、下颌、眼睛和发际的对应点计算两段形变，生成 33 张正向过渡帧；左侧复用对称构图。中央衣领和胸针单独锁定，避免跟转头一起偏移。可播放往返转头，或用 −90° 到 +90° 角度条逐帧查看。它是二维视图插值，不是 3D 网格或可导入的 Live2D 模型。测试：`node source/tools/verify-idol.cjs`。
