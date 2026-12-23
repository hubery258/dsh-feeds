# Contributing to the bilingual reading fork

本 fork 基于 michaelfeng/dsh-feeds，遵守根目录 LICENSE 与 UPSTREAM.md 的来源说明。问题与建议请提交到 [hubery258/dsh-feeds](https://github.com/hubery258/dsh-feeds/issues)，不要把 fork 特有问题直接指向上游。

## 开发和验证

```sh
npm ci --ignore-scripts
npm run verify
npm run benchmark
```

Node.js 22.13+；当前唯一运行时 npm 依赖为锁定的 Marked。CI 必须先 npm ci，再执行检查。Host 使用 Node ESM，Client 仍为 DSH 加载的单文件模块，仅 require React，不引入 JSX 或 Harness 私有包。

- index.js：RPC 与 DSH 接入；feeds-core.js：解析、抓取、事务性状态。
- reading-assistant.js：模型固定身份、任务队列、暂停/取消/断点恢复与缓存版本。
- reading-storage.js：设置、缓存与诊断的保留/清理；维护只能触及生成数据，不可删除 state.json。
- client.js：阅读界面、导航、快捷键和 AI 任务控制。
- locale/：与 Client 内联字典保持同步；tools/：导入、包审计与手动检查。

新增行为需有能验证故障与恢复的测试，保持 i18n、CONTRACT.md、README 和 CHANGELOG 一致。更改模型提示词时提升 PROMPT_VERSION；不跨模型复用未知来源结果。不得把任务取消解释为服务端费用可撤回。

不要执行文章 HTML、信任模型返回的 URL、放宽 URL 安全门或把凭据写入日志。个人 state.json、缓存、日志、截图和 .internal/ 不得纳入提交或公开包。

尽量一个 PR 聚焦一个问题。向上游提交前重新阅读其 CONTRIBUTING.md；本 fork 允许的 Marked 依赖及产品选择不代表上游也接受。保留上游署名，不使用虚构个人仓库 URL。

## 验证边界

离线模型夹具验证队列、缓存和格式；浏览器夹具只使用临时数据，并不操作用户 DSH 窗口。真实模型质量、提供商计费和各 DSH 版本需要另行验收。记录实际执行过的 OS、Node 与 DSH 版本，不把 CI 配置等同于已通过远程 CI。
