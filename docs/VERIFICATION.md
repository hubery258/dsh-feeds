# 1.3.0-fork.1 本地验收记录

日期：2026-12-10（Asia/Shanghai）。本次仅整理本地源码与候选包，未创建远程 fork、提交/推送、发布版本或 PR，也未替换个人 DSH 安装实例。

## 已执行

- Windows x64 / Node.js 24.15.0。
- `npm run verify:clean`：从当前 Git 跟踪及未忽略的源码文件创建干净临时副本，执行锁文件安装、语法检查、178 项测试及包内容审计，全部通过。
- 将生成的 tgz 安装到第二个临时消费项目，依赖安装和 `import('dsh-feeds')` 成功。未依赖源码目录的 node_modules。
- 独立 headless 页面夹具：摘要、长文对照、快捷键、收藏原因、窄屏抽屉、专注阅读、注入元数据/文章查询失败及恢复通过；新增暂停/继续、诊断默认关闭/手动开启、清理日志和缓存、订阅及收藏保留均通过。仅使用临时数据和模拟模型，没有操作个人 DSH 窗口，没有调用真实模型。
- 源码候选文件扫描：未发现检查模式中的个人用户目录、常见令牌或私钥特征。发布包使用显式文件列表，并审计禁止个人状态、缓存、日志、.internal/ 等内容。此检查不是对任意 Git 历史的完整安全保证。
- 根 LICENSE 与上游基线没有差异；UPSTREAM.md 记录来源、基线与贡献边界，第三方通知包含 Marked 的许可。
- 可选 Fluent Reader 迁移工具 `--help` 正常；本次未在个人数据库执行迁移。

## 未执行及边界

- 远程 GitHub CI、Linux/Node 22 运行以及 macOS 实机验收。CI 已配置 Windows/Ubuntu × Node 22/24，配置不等于已通过。
- 此候选版本在真实 DSH 上的完整安装与提供商实测；此前 local.7 的使用结果不能替代本候选的验收。
- 真实模型翻译质量、计费、远程取消请求是否被提供商执行；取消只能阻止本地后续批次与过期结果入库。
- GitHub fork 地址和维护身份尚未填写，package.json 不虚构 repository/homepage/bugs。origin 仍指向上游，公开前按 RELEASE_CHECKLIST.md 整理提交和目的地。

## 复验

```sh
npm ci --ignore-scripts
npm run verify
npm run verify:clean
npm pack --ignore-scripts
```

CI 不发布任何内容。`private: true` 防误发 npm，不阻碍 GitHub fork。AI 数据清理始终与 state.json 中的订阅、已读、收藏和收藏原因分离。

## 后续用户试用与仓库公开

`fork.1` 随后已安装至本机 DSH，用户于 2026-12-23 确认试用可用，并授权整理仓库及开发最早优先阅读。此反馈不代表远程 CI 或其他平台已验证。上文「未安装」和「未配置仓库」均为 2026-12-10 当次验收边界。

源码仓库为 [hubery258/dsh-feeds](https://github.com/hubery258/dsh-feeds)，保留上游历史；`main` 保存 fork.1，fork.2 的开发和验收记录位于其独立功能分支。远程 CI 结果以 [Actions](https://github.com/hubery258/dsh-feeds/actions) 为准。没有创建 GitHub Release 或上游 PR。
