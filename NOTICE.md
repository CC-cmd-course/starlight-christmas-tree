# 来源与第三方组件

- 基于 [Timo8848/gesture-Christmas_tree-3d_with_photo](https://github.com/Timo8848/gesture-Christmas_tree-3d_with_photo/tree/d5e6ebfe8409161fa7d8ba7cbac501151a5f5b61) 修改。保留 [MIT 许可及原版权声明](LICENSE)。本版修改了场景、选图、交互、音频、礼物导出、界面和打包流程。
- Three.js 0.160.0 及配套 addons，见 [MIT 许可](vendor/three/LICENSE)。
- Google MediaPipe Tasks Vision 0.10.3，JS 和 WebAssembly 构建，见 [Apache 2.0 许可](vendor/vision/LICENSE)。单文件构建将 JS 转为内嵌模块与 Worker，模型及 WASM 字节保持原样。
- [Google Hand Landmarker](https://developers.google.com/edge/mediapipe/solutions/vision/hand_landmarker) 使用 [float16/1 模型包](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task)。SHA-256 为 fbc2a30080c3c557093b5ddfc334698132eb341044ccee322ccf8bcf3607cde1。模型与应用代码分开标注，请按上游模型条款使用。
- 默认配乐为 Crimson Craftsman 的《クリスマスソング ～リアル・インスト編～》。这份录音不适用项目的 MIT 许可。公开仓库、部署网站或分发含音乐的 HTML 前，请确认已获得相应授权，或替换为允许分发的音乐。
- 交互音效、雪景、信纸、信封及示例装饰由代码绘制或合成。字体由设备提供。
- esbuild 0.25.12 仅用于构建。仓库不包含构建工具的系统可执行文件。

单文件使用 gzip 无损压缩内嵌的手势模型、WASM 和加载脚本，运行时按需解压。
