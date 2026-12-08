# 数字人工作台

[打开公开版](https://mizy.github.io/mz-avatar-workbench/) · 浏览器内运行，不用注册。

- 开箱可切换两只 MMD 机器人和开源通用人偶，不用上传。内置 10 段 VMD、A-Pose / T-Pose / 双手前伸 / 招手定格，以及 7 段通用人偶动作。支持骨架显示、正侧背视图、拖动时间轴、变速和循环。
- GLB 可直接预览；要播放动作，文件本身需带动画。支持内嵌贴图，暂不支持引用外部文件或需 KTX2/Basis 解码的 GLB。
- MMD 可导入含贴图的 PMX / PMD 文件夹或 ZIP，并播放骨骼和表情名称匹配的 VMD。暂不模拟布料、头发、刚体物理或 VMD 的相机轨道，也不提供自动绑骨。
- 可安装为 PWA。首次联网加载并完成缓存后，断网仍可打开工作台、试播和导入。导入文件只在本机处理，不上传、不写入离线缓存，刷新后需重新打开。
- 优先使用 mz-3d-viewer 的 WebGPU 渲染；不支持时回退到 WebGL 2。相机按当前骨骼与表情几何更新深度裁切，播放时不改变缩放和取景。

内置示例均按 CC0 开放。通用人偶的动作来自 [Quaternius](https://quaternius.com/packs/universalanimationlibrary.html)，由 [KinemIQ 整理及导出](https://github.com/Kinemiq/free-game-animations/releases/tag/v1.0)，本项目只合并了非战斗示例。应用不发布用户导入的素材。依赖和素材归属见[许可声明](docs/notices.txt)。

视觉主题：以 [Theme Factory 的 Ocean Depths](https://github.com/anthropics/skills/blob/main/skills/theme-factory/themes/ocean-depths.md) 为参考，用深蓝舞台、暖白底色和少量青色区分重点控件。中文界面使用系统字体，不依赖外部字体请求。

## 开发及本地验证

`docs/` 是随提交发布的静态站点：`python3 -m http.server 8796 --directory docs`。不要直接用 `file://` 打开，否则安装和离线缓存不可用。

`source/` 存放应用源码、离线缓存模板、构建脚本以及原创示例与 MMD 测试夹具的生成器。构建需要 Python 3.9+ / Pillow、Blender 4.5+、`mz-3d-viewer` 的 dist-lib 和匹配的 Three.js 发行目录。本发布使用 [查看器提交 `4ed5e84`](https://github.com/mizy/mz-3d-viewer/commit/4ed5e844589064a01050b2639ff1c51429866370) 与 Three.js r187。MMD 加载器和许可文件保留在 `docs/app/vendor/mmd/`。

```sh
mkdir -p /tmp/avatar-assets
blender -b -t 2 --python source/tools/make-demo.py -- --mmd /tmp/avatar-assets/lagoon.glb
blender -b -t 2 --python source/tools/make-demo.py -- --mmd --ember /tmp/avatar-assets/ember.glb
python3 source/tools/merge-cc0-clips.py /path/to/KinemIQ_Free_Animations_CC0_GLB.zip /tmp/avatar-assets/cc0-mannequin.glb
python3 source/tools/build.py --viewer /path/to/dist-lib \
  --three /path/to/three --viewer-license /path/to/mz-3d-viewer/LICENSE \
  --mmd-vendor docs/app/vendor/mmd --demo /tmp/avatar-assets/lagoon.glb \
  --cc0-demo /tmp/avatar-assets/cc0-mannequin.glb --mmd-demos /tmp/avatar-assets --out /tmp/avatar-release
```

上游 GLB 压缩包 SHA-256：`64ca5ab4a92c9da079c5e88ca509391b0a58a24ccf2a1307b16e2f0fc6b23ffc`。本机有 Chrome 和 Playwright 时，启动本地服务后，运行 `node source/tools/presets.cjs` 验证两种渲染、姿势试播及断网打开，`BASE` 可指定其它测试地址。

如需在本地复核中文路径、贴图和 VMD 骨骼/表情匹配，运行 `python3 source/tools/mmd_test_fixture.py /tmp/mmd-fixture --utf8`，再选择该目录。传入 `--pmd` 可以生成 PMD 测试夹具。
