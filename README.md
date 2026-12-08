# 数字人工作台

[打开公开版](https://mizy.github.io/mz-avatar-workbench/) · 浏览器内运行，不用注册。

- 内置原创示例「潮汐机器人」，可试播 10 段动作。支持骨架显示、正侧背视图、拖动时间轴、变速和循环。
- GLB 可直接预览；要播放动作，文件本身需带动画。支持内嵌贴图，暂不支持引用外部文件或需 KTX2/Basis 解码的 GLB。
- MMD 可导入含贴图的 PMX / PMD 文件夹或 ZIP，并播放骨骼和表情名称匹配的 VMD。暂不模拟布料、头发、刚体物理或 VMD 的相机轨道，也不提供自动绑骨。
- 可安装为 PWA。首次联网加载并完成缓存后，断网仍可打开工作台、试播和导入。导入文件只在本机处理，不上传、不写入离线缓存，刷新后需重新打开。
- 优先使用 mz-3d-viewer 的 WebGPU 渲染；不支持时回退到 WebGL 2。建议更新浏览器并开启硬件加速。

第三方模型、贴图和动作的授权由原作者决定。应用不分发用户导入的素材。依赖归属见[第三方声明](docs/notices.txt)。

## 开发及本地验证

`docs/` 是随提交发布的静态站点：`python3 -m http.server 8796 --directory docs`。不要直接用 `file://` 打开，否则安装和离线缓存不可用。

`source/` 存放应用源码、离线缓存模板、构建脚本以及原创示例与 MMD 测试夹具的生成器。构建需要 Python 3.9+ / Pillow、mz-3d-viewer 的 dist-lib 和匹配的 Three.js 发行目录。MMD 加载器及授权文件已随 `docs/app/vendor/mmd/` 模块保留。

```sh
blender -b -t 2 --python source/tools/make-demo.py -- /tmp/lagoon.glb
python3 source/tools/build.py --viewer /path/to/dist-lib \
  --three /path/to/three --viewer-license /path/to/mz-3d-viewer/LICENSE \
  --mmd-vendor docs/app/vendor/mmd --demo /tmp/lagoon.glb --out /tmp/avatar-release
```

如需在本地复核中文路径、贴图和 VMD 骨骼/表情匹配，运行 `python3 source/tools/mmd_test_fixture.py /tmp/mmd-fixture --utf8`，再选择该目录。传入 `--pmd` 可以生成 PMD 测试夹具。
