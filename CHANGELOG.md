# Changelog

## 1.3.0-fork.2 — 2026-12-23

- 列表增加「最新优先 / 最早优先」切换并保存偏好，可搭配未读、源、分类、搜索和收藏筛选，从全部缓存中最早的未读文章开始。
- 服务端先排序再分页，使用时间与文章 ID 的稳定游标；边读边标记已读不会因前页移出而跳过下一页。切换排序丢弃旧请求和旧游标，失败时不展示方向不符的旧列表。
- 最早优先以时间平铺，不折叠订阅源；切回最新优先恢复原分组偏好。无发布日期时用抓取时间，日期未知的文章末尾显示。
- `feeds/items` 与 Agent 的 `digest` 支持 `sortOrder`；对话摘要的时间窗口保持原有约束。

## 1.3.0-fork.1 — 2026-12-10

- 整理为保留上游 MIT 版权与历史的双语阅读 fork 候选，新增来源、第三方通知、隐私说明与发布检查清单，暂不配置虚构的维护者仓库地址。
- CI 先安装锁定依赖，覆盖 Windows/Ubuntu × Node 22/24；新增发布包内容审计与干净源码/tgz 消费安装检查。
- AI 阅读任务支持暂停、取消和断点恢复；当前文章优先，快速切换延迟启动，离开页面或心跳丢失自动暂停。取消不承诺退还提供商费用。
- 缓存区分模型、提示词和版本；旧版未知来源结果只读标注，重新生成使用当前模型。
- 诊断默认关闭，增加缓存与日志保留期限、数量/容量限制及显式清理入口；清理不触及订阅和收藏。

## 1.3.0-local.7 — 2026-12-02

- 增加独立侧栏按钮与可自定义的 B 快捷键，取代窄窗口隐藏后没有入口的行为。
- 窄阅读区与专注模式以抽屉显示导航，支持 Esc、遮罩关闭和键盘焦点管理；宽窗口保留收起偏好。
- 导航独立于抓取、文章查询和元数据错误页。缓存最近一次成功的分类与订阅元数据，断连时仍可筛选，明确标记旧计数并在恢复后更新。

## 1.3.0-local.6 — 2026-12-02

- 修复列表项中的引用链接被降为纯文本，补全提取、校验和渲染链路；表格单元格同样保留链接。
- 整项为引用链接的中文译文沿用原地址，不要求模型生成或猜测 URL。
- 兼容旧版阅读缓存，补回链接时复用既有摘要和译文。
- 用本地订阅中的《The Simulation We Are Living In》验证引用链接恢复及点击目标。

## 1.3.0-local.5 — 2026-12-02

- 方向键遵循阅读习惯：↑↓ 滚动正文，←→ 上下篇，Page Up/Down 翻页；未打开文章时滚动列表。
- 「⋯ → 键盘快捷键」可录入自定义按键或组合键、停用、恢复默认，检测冲突并持久化设置。
- 默认 F 专注、S 收藏、M 已读/未读、/ 搜索、O 原文、R 刷新；Esc 先退出专注，再关闭正文。
- 输入文字、IME 组合输入、其他 DSH 区域和隐藏页面不执行阅读快捷键；按住切换文章的按键不会连跳，滚动支持按住重复。

## 1.3.0-local.4 — 2026-12-02

- 取消翻译的文章总量限制，摘要继续使用前 12,000 字符并明确提示范围。
- 普通文章整体翻译；超长文章连续分批，参考前后原文与先前译文保持连贯，页面逐段对照。
- 复用 local.3 的摘要和译文缓存，自动补翻剩余内容；超长单段也支持缓存片段和失败续翻。

## 1.3.0-local.3 — 2026-12-02

- 保留自动摘要与译文的 12,000 字符正文预算，长文展示已处理范围。
- 对话正文读取每页最多 12,000 字符，返回续读游标、当前范围和剩余内容状态。
- 摘要、正文提取不全与分页尚未读完时，向模型明确返回覆盖说明。
- 修正空 HTML 占位正文，摘要型订阅尝试原网页补全文。
- 保留长段落并拆成阅读块，续读校验正文版本，避免跨版本拼接。

## 1.3.0-local.2 — 2026-12-02

- 简化顶部工具栏，分类筛选统一放进侧栏，默认按时间平铺文章。
- 专注阅读按钮使用蓝色强调，专注时隐藏插件页头与导航。
- 新增统一收藏夹与可编辑的收藏原因，支持原因搜索与旧收藏迁移。
- 收藏原因通过原有串行写入流程保存，跨刷新、重开和 OPML 重导入保留。
- 验证收藏原因失败重试、刷新时编辑、菜单交互和窄窗口阅读。

## 1.2.3 — 2026-11-07

### Fixed
- 刷新已有条目时补齐 `<comments>` 讨论链接（1.2.2 只在首次入库时保存该字段）。
- `feeds` 工具的 `article` 输出附带条目的讨论链接，Agent 可直接引用。

### Tests
- 125 项离线测试（新增刷新合并 comments 字段回归测试）。

## 1.2.2 — 2026-11-07

### Fixed
- **Hacker News 等只给占位描述的订阅源**：不再把 RSS 里的占位文本 "Comments" 当作文章摘要展示；
  解析 RSS 的 `<comments>` 链接，在阅读面板提供 **讨论 / Comments** 动作直达讨论区。
- **摘要回退文案更准确、更平静**：全文抓取失败时说明"源站未提供全文"，并提示可能是源站限制自动
  抓取或暂时不可用；底层错误文本只放在悬浮提示里，不再作为正文错误直接展示。
- 来源只提供标题和链接时，正文区显示明确说明（打开原文或讨论区阅读），而不是空内容或 "Comments"。

### Tests
- 124 项离线测试（新增 HN 占位摘要/`<comments>` 解析与摘要回退 UI 测试）。

## 1.2.1 — 2026-11-07

### Fixed
- **中间列表不再跳动**：点击文章、右侧阅读面板加载/刷新时，不再把文章列表滚动到选中行；
  鼠标点击保持当前滚动位置，并以选中行为锚点抵消阅读面板打开造成的列宽回流。只有键盘
  `j`/`k` 导航时才自动把选中行滚入视野。
- **未读队列自动标读不再重载列表**：在"未读"筛选下打开文章触发的自动已读，不再递增查询
  epoch、重新分页并跳位；行保留在当前列表中，直到下一次显式刷新或切换筛选。

### Changed
- **中间列表视觉精简**：移除行内分类与来源 favicon、来源仅保留低对比文本；常驻的已读按钮
  改为悬停/选中时出现；日分组与同源分组标题改为更轻的小号标签；工具栏计数与"全部已读"
  改为低强调文本；左栏分类默认折叠，减少三栏视觉噪音。

### Tests
- 122 项离线测试（新增列表滚动锚定、键盘 reveal、未读队列自动标读不重载回归测试）。

## 1.2.0 — Subscription and group management (2026-11-07)

- **UI add subscription**: a form in Sources mode (URL, optional title, category select with inline
  "new category"), Enter submit / Escape cancel, URL autofocus, validation, busy lock, and a
  Host-derived result line (fetched N items / saved but first fetch failed / refreshing / already
  subscribed). New categories are created implicitly.
- **Category management**: create, inline rename (merging on name collision), and delete. Deleting a
  non-empty category requires choosing where to move its feeds (default 未分类) with an inline
  confirmation; empty categories are persisted and shown with an empty state.
- **Move sources**: each source row has a category select (plus inline new category) that calls the
  new `update` RPC with optimistic update, per-feed busy state, and revert on failure.
- **OPML import panel**: path input + replace/merge mode (default replace), busy/validation states,
  and an added/updated/removed result line; the copy-command instruction is kept.
- **Host**: explicit ordered category list in state (with migration), `add` / `update` / `category` /
  `import` RPCs, `update` / `category` tool actions, merge-mode OPML import, duplicate detection that
  ignores scheme/www/trailing slash, unsubscribe reports the feed title, and error-code mapping for
  the new mutations.
- **Tests**: 119 offline tests (20 new client management tests plus host/core category, merge-import,
  duplicate, tool-schema, import-vs-refresh and route tests).

## 1.1.3 — Global sidebar entry (2026-11-07)

- Moved the `信息源` entry out of the per-Session Conversation View tabs into the left sidebar's global panel
  list: a new row (`sidebar.panellist` id `feeds`, order 20) sits after **Automation tasks** and before **More**,
  and opens the reader in the central `main` panel (`key: 'feeds'`). The reader is now user-level: it does not
  require or bind a Session, and switching conversations no longer hides it.
- Added a standalone sizing mode for the central panel (fills the panel; composer clearance padding removed),
  a sidebar panel icon, and a localized panel description update.

## 1.1.2 — Release preparation (2026-11-07)

- Added MIT `LICENSE`, `.gitignore`, and GitHub Actions CI (Node 22/24: syntax check + offline tests).
- Renamed the package from a local-only name to `dsh-feeds`; README rewritten for a public preview
  (generic install path, supported formats, security/privacy notes, troubleshooting, roadmap).
- `feeds add` now reports the first fetch outcome instead of unconditionally claiming success:
  success + item count, "saved but first fetch failed: <reason>", or "fetch not finished yet".
- Article SSRF hardening: reject non-`http(s)`, single-label/trailing-dot hosts, private/loopback/
  link-local addresses and IPv4-mapped IPv6; follow redirects manually (max 4) and re-validate every
  hop; the final response URL is checked too.
- State durability: `load()` quarantines a corrupt `state.json` (`state.json.corrupt-<timestamp>`) and
  starts empty instead of bricking the plugin; writes now fsync before the atomic rename and use a
  unique temp name.
- Reliability: a scoped refresh requested during a full refresh no longer reports a fetch that never
  ran; a fully failed refresh no longer advances `lastRefreshAt` (so stale-data retries are not
  suppressed for a whole interval); an invalid pagination cursor is reported as a client request
  error instead of a server outage.
- Bound stored RSS bodies: 64 KiB per item, 2 MiB per feed, so a hostile/large feed cannot bloat
  `state.json`.
- OPML import with an empty/malformed file is rejected instead of wiping the subscription list.
- Host cross-review P1 fixes: failure envelopes now carry `details` (required by the DSH transport
  validator); Atom `content type="xhtml"` and raw-HTML RSS descriptions parse instead of going blank;
  feed/discovered-feed/article URL gating now also resolves DNS and rejects private answers; script/
  style removal is linear (an 8 MiB hostile feed can no longer freeze the Host for minutes); private
  article images are dropped on both sides.
- Host P2 fixes: redirect-aware relative link resolution, 5-minute backoff after a fully failed
  refresh, disposable tool registration, global 25 MiB state serialization cap, image host filtering.
- Second client cross-review fixes: auto-read timer no longer re-arms after an explicit "mark unread"
  and never fires while the tab is hidden; optimistic read/save decisions are overlaid over in-flight
  item queries (and queue views refresh after a toggle); keyboard j/k/m/r and `/` keep working when a
  button has focus (Enter on a row title opens the article); article image failure state resets per
  image; focus mode survives next/previous; a failed "load more" keeps loaded rows; removing a source
  prunes it locally before re-fetching; the help popover is anchored to its button; last-refresh copy
  handles "never"; the article cache uses its constant and promotes on hit.
- Reader state fixes from cross-review: the 2s auto-read timer no longer overrides a manual "mark
  unread"; the 30s metadata poll no longer collapses loaded pages/scroll after a read; "Retry full
  text" force applies only to the retried article; `contentKind: "feed"` is treated as full content;
  a failed filtered query hides stale rows; "Only failed fetches" has an empty state; per-source
  refresh shows a busy state; a truncated snapshot shows the host-unavailable state; the missing
  `markAll.failed` locale key was added.
- Removed personal paths from the manual smoke tool; internal acceptance records moved out of the
  publishable tree.

## 1.1.1 — Reader panel fixes (2026-11-07)

- A−/A+ text sizing (14–28px) in the reading toolbar, persisted; headings/quotes/code/tables scale.
- Reader children use `border-box`; long titles/links wrap; code and tables keep their own horizontal
  scrolling instead of clipping.
- Clicking a source shows all its articles (clearing stale unread/saved filters); restored filters are
  reconciled against source/category conflicts.
- Current filters and a clear action are visible; empty lists distinguish no-unread / no-saved /
  no-cache / fetch-failure and offer to show all source articles; failed requests show retry instead
  of claiming no matching content.
- Health banner limited to the relevant source; redundant Mark0 hidden on empty lists.

## 1.1.0 — Reader upgrade (2026-11-07)

- Host-side filtering/search over the full cache; 80-item first page with stable cursor pagination,
  global totals no longer capped by an 800-item snapshot.
- Source-grouped summaries (expand above 3), time-order option, source icons loaded lazily without
  Referer, local text fallback (no third-party icon service).
- Three independently scrolling panes (sources / articles / reading), responsive two-column or
  overlay reading page.
- Reader text 17px default (15/17/19/21), summary/compact density, read marking after 2s dwell
  (configurable), saved-for-later, previous/next article, restored selection and scroll position.
- RSS full content preferred (available after refresh), preserving code indentation, safe links,
  tables and images; web extraction falls back to summary with retry. Bounded output is labeled.
- Conversation hand-off inserts a prompt referencing `itemId` and requires `feeds.article` first;
  never auto-sends and never triggers a paid model call by itself.
- Background refresh keeps following; pauses while hidden and resumes when visible; stale responses
  cannot overwrite newer filters or read state; failed disk writes report and roll back; mutations
  are serialized and refresh merges into the latest user state.
- Single-flight first load, atomic writes, deduped bounded article cache, 8 MiB download limits.

## 1.0.0 — Initial release

- Feedly/RSS subscriptions in DSH: OPML import, RSS 2.0 / Atom / RDF / JSON Feed parsing,
  reading view with images and article extraction, unread/saved state, source management,
  agent tool (`feeds`), cold-boot route hardening.
