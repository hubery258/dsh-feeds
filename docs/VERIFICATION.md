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

## 后续用户试用

`fork.1` 随后已安装至本机 DSH，用户于 2026-12-23 确认试用可用，并授权整理仓库及开发最早优先阅读。此反馈不代表远程 CI 或其他平台已验证。上文「未安装」描述保留为 2026-12-10 当次验收边界。

## 1.3.0-fork.2 开发验收 — 2026-12-23

开发分支：`feat/oldest-first-reading`，基于 `9b7ba3a`（`fork.1`）。当次检查时 GitHub CLI 凭据失效，授权流程停止，仓库上传暂缓；个人 DSH 当时仍使用 `fork.1`。后续安装和公开情况见下文。

- Windows x64 / Node.js 24.15.0；`npm run verify` 通过语法检查、189 项离线测试及 27 个发布文件的内容审计。
- `npm run verify:clean` 从独立临时源码安装锁定依赖，重跑 189 项测试、打包并安装到第二个临时项目；插件入口导入成功。
- 新增回归覆盖全部缓存最早未读、升序游标在已读变化后续页、相同日期与未知日期、过滤组合、旧游标兼容与方向校验、偏好恢复、上下篇导航、旧请求竞态、源分组恢复及查询失败。
- 独立 headless 页面使用真实 Host/Client、六个虚构源和 225 篇文章。180 篇未读跨三页严格按升序完整展示，无重复或遗漏；重载后排序与未读保留，方向键顺序正确，390px 窄屏排序栏无溢出。
- 原有模拟页面检查再次通过阅读、快捷键、收藏原因、窄屏与专注导航，以及元数据/文章查询失败后的恢复。
- 页面与模型使用临时数据和模拟服务；没有操作个人 DSH 窗口、修改个人状态或调用真实模型。每源通常保留 40 篇的原有策略保持不变，此功能不补全历史文章。
- GitHub 远程 CI、其他平台和 `fork.2` 在真实 DSH 的安装试用仍未执行。

## 后续安装与仓库公开

`fork.2` 随后按用户要求安装到 DSH desktop profile，安装前已备份插件、profile 和阅读数据。27 个安装文件与候选包逐一核对一致，入口导入成功，state.json 与安装前逐字节一致；用户将手动完成冒烟测试。这不等于真实模型或所有平台已验收。

源码仓库为 [hubery258/dsh-feeds](https://github.com/hubery258/dsh-feeds)，`main` 保留 fork.1，当前功能分支保留 fork.2；上游历史和 MIT 署名完整保留。远程 CI 结果以 [Actions](https://github.com/hubery258/dsh-feeds/actions) 为准，未创建 GitHub Release 或上游 PR。上文的「未创建仓库」「未安装」均为相应日期的历史边界。
