# dsh-feeds · 双语阅读增强 fork

基于 [michaelfeng/dsh-feeds](https://github.com/michaelfeng/dsh-feeds) 的 DeepSeek Harness 阅读插件二次开发版。上游提供订阅解析、存储、阅读面板和 Agent 工具；本 fork 增加双语阅读、自动摘要、收藏原因、自定义快捷键和故障恢复。原 MIT 版权及许可完整保留，见 [LICENSE](LICENSE)、[上游与改动说明](UPSTREAM.md)。

当前开发版本：`1.3.0-fork.2`，位于 `feat/oldest-first-reading` 分支；[main](https://github.com/hubery258/dsh-feeds/tree/main) 保存已试用的 `fork.1` 初版。当前提供源码和自行打包安装方式，尚未创建 GitHub Release 或上游 PR。本项目由需求驱动并使用 AI 辅助开发，不将上游基础功能声明为原创。

## 从最早的未读开始

在文章列表上方的「文章顺序」选择「最早优先」，再启用「未读」，即可从全部本地缓存中最早的未读文章开始。分类、订阅源、搜索和收藏筛选仍可配合使用。默认仍是「最新优先」，选择会在本机保存；← / → 按当前顺序切换上下篇。

排序先覆盖整份缓存，再分页加载，不是只倒转当前页。以发布日期为准，缺失时采用抓取时间，日期完全未知的文章放在末尾。最早优先时使用时间平铺，避免按源折叠打乱顺序；切回最新优先后恢复原来的分组偏好。这只查看已经缓存的文章，不补抓订阅中已消失的历史文章。沿用现有缓存策略：每源通常保留 40 篇，已收藏文章可额外保留；最早的已缓存未读不等于该源全部历史中的最早未读。

## 阅读与 AI

- 按分类、订阅源、未读和收藏夹筛选，字体与低频设置收纳在折叠菜单。
- 支持 Markdown、图片、代码、表格和原文链接；收藏可以填写原因。
- AI 摘要最多读取前 12,000 字符；长文清楚标注摘要范围。翻译没有文章总量上限，普通文章整体翻译，超长文章携带前后原文和先前译文连续分批，逐段对照显示。
- 自动生成沿用本机阅读偏好。可在文章「阅读设置」中关闭，或按需点击「生成摘要和译文」。**生成会把正文发送给你配置的 DSH 模型服务，也可能产生该服务的费用。** 插件没有额外配置的集中服务。
- 停留约 350ms 后才自动开始，减少快速浏览时误触生成。当前文章优先；切换、关闭文章或隐藏浏览器标签会暂停旧任务。可暂停、取消、继续或重新生成；保留已完成结果。取消已发送请求是尽力而为，服务端可能仍计费。
- 缓存包含模型 provider、model 和提示词版本；一次任务固定使用启动时的模型。旧版未记录模型的缓存只读展示并标注来源未确认，不会静默当作当前模型结果；点击重新生成可切换到新缓存。
- 「阅读设置 → 缓存与诊断」可设置缓存保留天数、清理 AI 缓存或日志。缓存默认 30 天，维护时最多保留 200 篇、64 MiB；内存保留最多 50 个非活动任务。活动缓存可能暂时超过维护上限。
- 完整模型诊断日志默认关闭。手动开启后包含文章、提示词和模型回复；维护上限为 7 天、100 份、8 MiB。清理缓存与日志不会删除订阅、已读状态、收藏或收藏原因。

## 快捷键与导航

| 按键 | 默认操作 |
| --- | --- |
| ↑ / ↓ | 滚动正文，未打开文章时滚动列表 |
| ← / → | 上一篇 / 下一篇 |
| Page Up / Down | 翻页 |
| B | 展开 / 收起订阅侧栏 |
| F / S / M | 专注阅读 / 收藏 / 已读状态 |
| / / O / R | 搜索 / 打开原文 / 刷新 |
| Esc | 先关闭侧栏抽屉，再退出专注，最后返回列表 |

在「⋯ → 键盘快捷键」中录入按键或组合键、停用、恢复默认。输入文字和其他 DSH 区域不会触发。宽度不超过 1200px 或处于专注模式时，侧栏按需以抽屉展开；分类与订阅元数据会缓存，连接失败时保留导航并标注计数可能过期。

## 开发、检查与打包

需要 Node.js **22.13+**、npm，以及支持 profile bundle、`llm` 和 `agentDefaultModel` 服务的 DSH。`fork.1` 已在本机 DSH 安装并由用户试用；`fork.2` 已安装供冒烟测试，具体边界见 [验收记录](docs/VERIFICATION.md)。CI 覆盖 Windows/Ubuntu 与 Node 22/24，以 [实际运行记录](https://github.com/hubery258/dsh-feeds/actions) 为准，不能把配置视为已通过。

```sh
git clone --branch feat/oldest-first-reading https://github.com/hubery258/dsh-feeds.git
cd dsh-feeds
npm ci --ignore-scripts
npm run verify
npm run verify:clean
npm pack --ignore-scripts
```

`verify` 包含语法检查、离线回归测试和发布包内容审计。`package-lock.json` 必须提交，禁止省略依赖安装步骤。`private: true` 用于防止误执行 npm publish，不影响公开 GitHub 仓库和生成 tgz。

## 在 DSH 安装

本 fork 沿用包名 `dsh-feeds`、面板和工具标识 `feeds`，作为上游的**替换版本**，不能与上游同时启用。

1. 完全退出 DSH，备份 profile 的 package.json、锁文件，以及原插件实际 dataDir 下的 state.json。
2. 从此源码生成 tgz，然后使用本机已验证的 CLI 路径或 PATH 中的 dsh 命令安装：

```sh
dsh plugin --profile desktop add /absolute/path/dsh-feeds-1.3.0-fork.2.tgz
```

3. 完全重启 DSH。配置中的 dataDir 应指向你要继续使用的数据目录。本 fork 默认 `~/.dsh/rss-reader`；**上游旧版可能是 `~/.dsh/feeds`，升级时保留或显式指定原 dataDir，不能假定两者相同。**
4. 检查分类、订阅和收藏数量，以及摘要、翻译、暂停与链接。回退时重装备份的旧包并保留数据目录。不要直接用新实例覆盖旧 state.json。

不同 DSH 版本的 CLI 可能变化，先用 `dsh plugin --help` 检查实际支持。原有插件目录安装方式可参阅 DSH 对应版本说明，不把上游旧命令当作当前保证。

## 导入订阅

优先使用阅读器导出的标准 OPML，在插件订阅管理中选择「合并」导入。OPML 通常只包含源和分类，不能代替收藏原因、已读状态等完整数据备份。

可选迁移 Fluent Reader 缓存：

```sh
node tools/import-fluent.mjs --help
node tools/import-fluent.mjs /absolute/path/to/fluent-reader /absolute/path/to/NEW-data-dir
```

该脚本只读 Fluent Reader 数据库，只写一个尚无 state.json 的新目录，支持导入订阅、缓存文章、已读和星标；它不是持续同步。Windows Store 版默认路径只在 Windows 自动探测，其他安装位置需显式传入。迁移完成后再调整 dataDir，不直接覆盖现有阅读记录。

## Agent 与后续范围

`feeds` 工具可查询摘要、阅读正文及按游标续读，管理订阅。每次对话读取最多 12,000 字符，并说明全文、部分正文或 RSS 摘要的覆盖范围。自动摘要和翻译依赖默认模型服务；失败时仍可阅读原文。

每天发现新源、持久化个人推荐偏好、微信定时推送尚未作为完整功能交付。完整数据导出恢复与更精细的版式保真也不在本次发布候选改动范围。

## 数据、来源和维护

见 [SECURITY.md](SECURITY.md)、[CONTRACT.md](CONTRACT.md)、[贡献说明](CONTRIBUTING.md) 和 [发布检查清单](docs/RELEASE_CHECKLIST.md)。不要上传真实订阅、文章缓存、诊断日志、令牌或包含个人订阅的截图。

这是由 [hubery258](https://github.com/hubery258) 独立维护的派生版本，问题与建议请提交到 [本 fork 的 Issues](https://github.com/hubery258/dsh-feeds/issues)。上游原说明保存于 [历史快照](docs/UPSTREAM_README.md)。
