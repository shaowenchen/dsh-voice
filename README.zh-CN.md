# dsh-voice

[English](./README.md) | 简体中文

面向语音输入与输出的 DeepSeek Harness 插件：本地流式语音输入、浏览器朗读输出，以及语音使用统计。

仓库地址：<https://github.com/shaowenchen/dsh-voice>

## 安装

从 GitHub 安装（默认 `master` 分支）：

```sh
dsh plugin --profile web add github:shaowenchen/dsh-voice
```

### 升级

本地修改先提交并 push 到 GitHub，再从 GitHub 更新 profile 中的插件：

```sh
dsh plugin --profile web update dsh-voice
```

本插件只以 GitHub 为安装源。本地 `link:` / `file:` 安装已废弃且不再支持，请勿从本地检出目录安装。

安装后重启 `dsh web`。由于包中声明了 `dsh.bundle.patch`，`dsh plugin` 会自动把 `dsh-voice` 加入 profile 的 `dsh.profile.bundles`。

运行要求：DSH `>=0.3.0-rc.1 <0.5.0`、Node.js `>=22`。语音输入使用 Web Audio，需要 `localhost` 或 HTTPS；语音输出使用浏览器内置的 `SpeechSynthesis` API。

## 概览

`dsh-voice` 包含三块能力：

1. **语音输入** —— 对话输入框下方有一个麦克风图标，点击后开始本地流式听写。本地 SenseVoiceSmall ONNX 模型在说话过程中持续转写，并把短语插入当前草稿。
2. **语音输出** —— 每条已完成的助手回复下方都有一个喇叭按钮。点击后使用浏览器系统语音朗读该回复，再次点击停止。音色、语速和音调可在语音页配置。
3. **语音页** —— 侧边栏的 **语音** 页包含输入模型配置与下载、输出语音设置、待处理转写，以及精简的语音使用统计。

## 功能

### 语音输入

- 点击输入框下方的纯图标麦克风按钮开始实时听写；再次点击停止并提交最后一个短语。没有底部弹窗，也没有双击交互。
- 浏览器通过 Web Audio 按 20 ms 分帧采集音频。采用带自适应噪声底的能量 VAD 检测语音；说话过程中约每 700 ms 重新转写当前话段，约 560 ms 静音后提交。
- 草稿为空时，通过 `inputActions.setDraft` 写入并修订临时文本；草稿已有内容时，通过 `inputActions.insertText` 在光标处插入已确认的短语。
- 点击事件中先同步发起麦克风请求，再创建并恢复 AudioContext。移动端 Safari 需要这个顺序；带约束的音频请求失败时会退回 `{ audio: true }` 重试。
- 模型就绪状态、配置（识别器、ID、支持语言、磁盘/内存、下载源、模型目录）、下载/取消准备、刷新、待处理转写（复制/忽略）以及最近一次听写消息或错误，都在 **语音** 页。
- 如果由于草稿变化导致插入失败，转写文本会保留在浏览器内存中，并在 **语音** 页显示，可复制或忽略。
- 移动端错误会本地化显示：权限被拒（在微信、QQ、微博、支付宝、钉钉等内置浏览器中会追加提示）、非 HTTPS 页面、没有麦克风、麦克风被占用，以及音频采集被阻止。

### 语音输出（朗读）

- 插件在助手消息操作栏注册了一个朗读操作。按钮显示喇叭图标；朗读时显示四根跳动的波形条，并带有 `data-action-ongoing="true"`。
- 点击后，客户端向 Host 请求该助手消息的可见文本（`POST /api/dsh.voice/message`，`op: "message-text"`），去掉代码块、链接、标题、强调等 Markdown 结构，再用 `SpeechSynthesisUtterance` 朗读。
- 再次点击正在朗读的回复按钮会取消合成；开始朗读另一条回复会打断上一条。
- **语音** 页的 **语音输出** 卡片显示浏览器语音合成是否可用及声音列表、声音选择器（自动或指定系统声音）、语速（0.5–2.0）、音调（0–2.0）和 **试听** 按钮。设置保存在浏览器的 `localStorage["dsh-voice.tts"]`。
- 朗读不会上传文本；语音合成使用设备上的浏览器/操作系统声音。

### 语音使用

- **语音使用** 卡片显示今日语音次数、时长、转写字符数和估算 Token，以及插件听写统计（今日、7 天、30 天、累计）和近 7/30 天语音次数。
- 当会话日志确实包含音频事件时，会话语音事件优先于插件听写记录。没有音频事件时（当前 DSH 版本会把听写发送的消息记为普通文本），由插件的 `voice-usage.json` 记录填充语音统计，并把对应的次数/字符/Token 从文字分类移到语音分类。
- 一次听写会话在停止、取消或因失败结束且已有确认文本时记录一条使用记录。不保存音频或转写正文。

### 隐私

- 音频在浏览器中采集，只发送到本机 Host 的 `/api/dsh.voice/speech` 路由，再由 Host 在内存中转发给本地 SenseVoice Provider。音频和转写正文不会写入磁盘。
- `voice-usage.json` 只保存次数、时长、字符数、Token 数和本地小时分布。
- 朗读从本机 Host 读取回复文本并在本地合成语音，不会把文本发送给任何第三方 TTS 服务。
- 不会修改会话日志。

## 面板

侧边栏入口：**语音**。面板标题：**语音**，副标题：**本地语音输入与朗读输出**。

面板包含：

- **语音输入** —— 识别器就绪状态、配置表、下载源、下载本地模型/取消准备、刷新状态、待处理转写、最近一次听写消息，以及隐私说明。
- **语音输出** —— 浏览器语音合成可用性、声音选择、语速和音调滑块、试听/停止，以及朗读说明。
- **语音使用** —— 语音指标和听写统计。

### 输入框入口

输入框 dock 注册了一个纯图标按钮（`conversation.composer.dock`，id 为 `dsh-voice-entry`，order 为 2）。按钮通过 `mousedown.preventDefault()` 保持编辑器焦点。模型就绪时单击开始/停止听写；模型未准备、正在准备或存在待处理转写时，单击打开 **语音** 页（无法进行布局导航时显示短暂提示）。

## 配置

### 配置覆盖示例

Bundle patch 会插入 `dsh-voice-speech-to-text`、`dsh-voice-speech-to-text-sensevoice` 和 `dsh-voice` 三行。需要时可在 profile 的 `cordis.patch.yml` 中覆盖语音行：

```yaml
- id: dsh-voice-speech-to-text
  name: '@deepseek-ai/dsh-experimental-speech-to-text'
  config:
    autoOrder:
      - sensevoice-local
    defaultProvider: sensevoice-local
    language: auto
```

## HTTP 路由

所有路由都注册在 DSH 需要认证的 `/api` Fetch 通道上。

- `GET /api/dsh.voice` —— 统计载荷，包含语音分类数据和 `voiceInputs`。
- `GET /api/dsh.voice/speech` —— 语音目录（Provider、就绪状态、限制）。
- `POST /api/dsh.voice/speech` —— `prepare`、`cancel-prepare`、`transcribe`、`record`。
- `POST /api/dsh.voice/message` —— `{ op: "message-text", sessionId, messageId }` 返回一条已完成的助手回复的 `{ ok: true, text }`（供朗读使用）。找不到消息时返回 404。

## 使用示例

- **听写**：点击输入框旁的麦克风图标，开始说话，再点击停止图标（或再次点击麦克风）提交最后一个短语。
- **朗读回复**：点击任意已完成的助手回复下方的喇叭按钮；再次点击停止。音色、语速、音调在 **语音** 页的 **语音输出** 卡片中设置。
- **读取回复文本**（朗读使用）：

```json
POST /api/dsh.voice/message
{ "op": "message-text", "sessionId": "<session id>", "messageId": "<message id>" }
```

- **语音使用 CLI**：

```sh
node bin/dsh-voice.js
node bin/dsh-voice.js --json
```

## 本地开发与测试

```sh
npm ci
npm run test:ci     # core、speech、host、client、render 测试
npm test            # 包含 dsh 插件安装测试
```

本地修改后先提交并 push 到 GitHub，再更新 profile：

```sh
git push origin master
dsh plugin --profile web update dsh-voice
```

## 文件结构

```
├── bin/dsh-voice.js        # 独立的语音使用 CLI
├── cordis.patch.yml        # 语音注册表/Provider + Host 的 bundle 行
├── docs/                   # 部署记录与 UX 评审历史
├── lib/
│   ├── client.js           # 语音页、输入框入口、朗读操作
│   ├── config.js           # Cordis 配置模式
│   ├── core.js             # 会话日志聚合辅助函数
│   ├── index.js            # Host 路由
│   ├── speech.js           # 语音路由辅助函数 / WAV 校验
│   ├── voice-usage.js      # 语音听写使用记录
│   └── ...
├── locale/{zh,en}.json
├── test/
└── icon.svg
```

## 已知限制

- 朗读需要浏览器支持 `SpeechSynthesis` 且有可用声音；可用声音及质量取决于设备和浏览器。
- 朗读只针对已完成的助手回复，正在流式生成的回复不能朗读。
- 本地识别器只有 SenseVoiceSmall，没有云端回退。
- 语音输入需要 `localhost` 或 HTTPS 以及 Web Audio。
- 听写结束且已有确认文本时就会写入语音使用记录，即使文本从未发送。

## 许可证

MIT；见 [LICENSE](./LICENSE)。
