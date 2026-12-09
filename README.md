# 数字人工作台

[打开公开版](https://mizy.github.io/mz-avatar-workbench/) · 浏览器内运行，不用注册。

- 默认打开已公开的主页导览员。乌卡（Uka）来自 [MMDAgent-EX 原作者仓库](https://github.com/mmdagent-ex/uka/tree/659f0d1a740fec68bb2817dc9c694a35e7a15f12)，内置 PMX、贴图、9 个原版 VMD。模型和动作原样使用，贴图最大边缩至 1024 px。
- 两只原创机器人另有 3 段原创 VMD 舞蹈、10 段动作和 4 个姿势；通用人偶保留 7 段 GLB 动作。保留快选、空格播放、拖时间轴和查看骨架。原版 Uka VMD 是表情／对话动作，不标作舞蹈。三支真人动捕舞蹈「萨尔萨／查尔斯顿／街舞 Toprock」可跨角色播放；八骨的主页导览员只还原上半身。录制数据来自 CMU Graphics Lab（61_01、93_08、85_11），换成各角色自己的骨骼，舞蹈按原段落播放，默认不循环。本项目不含配乐，不模拟衣物、头发及刚体物理。
- 线上与 Mac 预览使用同一个 `docs/` 发布目录；没有本机角色目录、文件选择、上传入口或外部下载引导。界面只展示可直接播放的素材，完整来源和许可链接保留在仓库的许可声明中。可安装为 PWA，首次联网并完成缓存后可断网试播。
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
# 从文末固定的 CMU 镜像取这三份 ZIP，解压为 61_01.bvh、93_08.bvh、85_11.bvh
python3 source/tools/build.py --dance-sources /tmp/cmu-dances --viewer /path/to/dist-lib \
  --three /path/to/three --viewer-license /path/to/mz-3d-viewer/LICENSE \
  --mmd-vendor docs/app/vendor/mmd --demo /tmp/avatar-assets/lagoon.glb \
  --cc0-demo /tmp/avatar-assets/cc0-mannequin.glb --mmd-demos /tmp/avatar-assets \
  --public-guide /tmp/avatar-assets/home-guide.glb --uka /tmp/avatar-assets/uka.zip --out /tmp/avatar-release
```

上游 GLB 压缩包 SHA-256：`64ca5ab4a92c9da079c5e88ca509391b0a58a24ccf2a1307b16e2f0fc6b23ffc`。本机有 Chrome 和 Playwright 时，启动本地服务后，运行 `node source/tools/presets.cjs` 验证两种渲染、姿势试播及断网打开，`BASE` 可指定其它测试地址。

从旧版 PWA 更新：联网打开同一地址下的 `refresh.html`，它绕过旧版页面缓存，切换到新版本后自动打开工作台，无需清理其他网站的数据。

Mac 本机预览可直接启动同一个目录：

```sh
python3 source/tools/serve-preview.py --site docs
```

地址：`http://127.0.0.1:8772/`，只监听回环地址。与 GitHub Pages 没有不同的角色库。

舞蹈镜像（固定提交）：[61_01 萨尔萨](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-060-075/61/Data/61_01.zip)、[93_08 查尔斯顿](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-086-094/93/Data/93_08.zip)、[85_11 街舞 Toprock](https://github.com/Shriinivas/cmubvh/blob/3bc9c75c481ac6e622f3c378369b293d8de9be45/Sequence-081-085/85/Data/85_11.zip)。供复建使用；工作台使用者无需下载文件。

## 本机角色与配音

公共 `docs/` 不含私人角色、语音文件或声纹。用 `source/tools/build-local-studio.py --avatar ~/projects/mz-avatar --voice <本机已合成示范 WAV> --out <mz-avatar/local/ 下尚不存在的目录>` 生成单独的本机版本。只复制项目自身制作的角色版本和匿名合成示范，不复制录音参考，也不把私有资源加入离线缓存清单。

用 `source/tools/serve-preview.py --site <生成目录> --port 8772` 在回环地址打开。角色区不列机器人、乌卡或下载的参考角色。深蓝外套用 `--navy` 指向通过验证的私有 GLB。全身角色共用待机、点头、招手和三段真人动捕；胸像按实际模型使用头颈、上半身已有骨骼。角色附真实手部状态：有独立指骨可以运行「手指检查 · 张合与分指」，未分开的网格只允许腕掌动作。已撤下的早期深蓝模型只保留在本机资产库。可运行 `python3 source/tools/check-local-roster.py <生成目录>/private-studio` 检查有权重的实际骨骼。配音可在当前角色播放；没有口型形变时使用点头动作。此本机目录不要发布到 GitHub Pages。

局部大幅握拳形变仍有待修；「手指检查」是复查入口，不是对每一帧穿模或握拳质量的担保。配音胸像保留原有口型。
