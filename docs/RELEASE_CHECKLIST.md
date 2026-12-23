# 发布候选检查清单

当前状态：源码公开于 [hubery258/dsh-feeds](https://github.com/hubery258/dsh-feeds)，`main` 为 fork.1，fork.2 在独立功能分支。尚未创建 GitHub Release 或上游 PR。源码整理与 CI 不会自动覆盖个人 DSH 安装。

## 已具备的检查

- 保留上游 LICENSE、Git 历史、署名与基线提交，新增 UPSTREAM.md 和第三方通知。
- 固定依赖锁文件；npm ci 后运行 npm run verify。
- CI 配置 Windows/Ubuntu × Node 22/24，但只有实际运行记录才算该组合通过。
- 发布包内容审计；干净临时目录安装 tarball 并验证模块可加载。
- 模型任务的前台优先、暂停、取消、恢复、关闭视图/超时停止、旧模型缓存和日志保留有离线测试。

## 公开前由维护者完成

- 维护者为 hubery258；`origin` 指向个人 fork，`upstream` 指向 michaelfeng/dsh-feeds，每次推送前仍应核对目的地。
- 核查 git status、未跟踪文件和完整待发布 diff，按功能整理提交。禁止把本地数据、.internal/、测试结果或真实订阅截图加入提交。
- 保持 LICENSE 原版权不删减；package.json repository/homepage/bugs 指向本 fork，禁止把 fork 支持入口指向上游。
- 跑远程 CI，并在真实 DSH 上用演示源手动验收。确认页面/工具 feeds 标识与上游不能同时启用。
- 用户安装前备份 state.json 和 profile，明确上游 feeds 与本 fork rss-reader 的路径差异。
- 确认旧版缓存会显示来源未知；重新生成会产生模型调用。诊断默认关闭，开启后的正文数据处理说明清晰。
- 写公开预览版说明与已知限制，再决定 GitHub Release。private: true 暂保留，防误发 npm。

## 本次不包含

全量阅读数据导出/恢复、每日发现与推荐闭环、微信定时推送、跨平台 DSH 实机验收，以及上游 PR。不得用本地模拟模型验收代替真实模型翻译质量承诺。
