# 上游来源与署名

- 上游项目：[michaelfeng/dsh-feeds](https://github.com/michaelfeng/dsh-feeds)
- 二次开发基线：`62f930cf521c71bbee6a72cb2b2c3108f8fad359`（上游版本 1.2.3）。此处记录基线，不表示上游最新版本。
- 原版权：`Copyright (c) 2026 dsh-feeds contributors`。
- 原 MIT 许可完整保留于根目录 LICENSE；本 fork 也采用 MIT。保留上游 Git 历史。

## 贡献边界

上游提供 RSS/Atom/RDF/JSON Feed/OPML 解析、源管理、原文抓取和提取、本地状态写入、基础阅读 UI、DSH Host/Client 接入及 feeds 工具。

本 fork 的新增和调整包括 AI 摘要与上下文翻译、模型区分的缓存、可暂停的阅读任务、诊断数据管理、收藏原因、自定义快捷键、极简界面、可展开的侧栏和离线导航、正文续读覆盖提示、列表及表格链接修复、最早优先的缓存阅读，以及 Fluent Reader 只读迁移工具。

功能迭代使用 AI 辅助实现与测试，不将上游代码或全部 RSS 引擎描述为从零原创。

## 发布关系

公开 fork：[hubery258/dsh-feeds](https://github.com/hubery258/dsh-feeds)，维护者为 [hubery258](https://github.com/hubery258)。本地 `origin` 指向此 fork，`upstream` 保留上游地址。不得向上游直接推送本 fork 的产品改动。

`main` 保存 `fork.1` 源码初版；`feat/oldest-first-reading` 保存 `fork.2` 最早优先排序功能。仓库保留完整上游历史和根 MIT 许可，目前未创建 GitHub Release，也未提交上游 PR。

包名和 feeds 标识暂保留以支持替换安装；这不代表上游官方版本，也不支持同时启用两个 feeds 实例。将通用修复拆成聚焦 PR 是后续可选工作，不能假定上游会接受 AI 依赖或本 fork 的全部产品选择。
