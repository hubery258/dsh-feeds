# dsh-feeds — Host ↔ Client contract

Package `dsh-feeds` (installed as a DeepSeek Harness profile bundle). Two halves share one package:

| Half | File | Owns |
| --- | --- | --- |
| Host | `index.js`, `feeds-core.js` | subscriptions, fetching/parsing, article extraction, durable state, the `feeds` agent tool, `/api/feeds/*` routes |
| Client | `client.js`, `locale/` | the `信息源` global sidebar panel (`sidebar.panellist` row + `main` panel) and its RPC calls |

This document is for contributors changing either half. It describes the wire shape the Client
consumes and the Host must keep compatible.

## RPC transport

Registered with `ctx.connection.fetch` as `POST /api/feeds/<endpoint>` with a JSON body:

```json
{ "type": "client-request", "rpcId": "<unique>", "payload": { } }
```

Response:

```json
{ "type": "server-response", "rpcId": "<same>", "result": { "ok": true, "value": {} } }
```

Failures use `{ "ok": false, "error": { "code": "feeds/…", "message": "…", "details": {} } }`.
`details` must always be an object: the DSH client transport validator rejects a failure envelope without it.
Codes in use:
`feeds/invalid-request`, `feeds/not-found`, `feeds/unknown-endpoint`, `feeds/unavailable`.

The Client calls `connection.rpc.call('/api', 'feeds/<endpoint>', payload, signal)`. This bundle declares
`connection` as a hard Host dependency, so the plugin is only active in profiles with the Web connection; the
Client still retries with backoff while the page boots before showing "host unavailable".

## Shared item shape

```ts
interface ItemView {
  id: string
  feedId: string
  feedTitle: string
  category: string
  title: string
  link: string
  summary: string            // plain text, <= 500 chars
  author: string | null
  published: number | null   // epoch ms
  fetchedAt: number | null   // epoch ms
  unread: boolean
  saved: boolean
  note: string               // 收藏原因，旧数据默认为空字符串
}
```

## `feeds/snapshot`

Payload: `{}`, or `{ compact: true }` when only navigation/statistics are needed.

`compact: true` returns the same object with `items: []` (the Client then pages through `feeds/items`);
it keeps global `stats`. The Host starts a background refresh when the data is stale.

```ts
{
  generatedAt: number
  refreshing: boolean
  progress: { done: number; total: number; errors: number } | null
  categories: Array<{
    name: string
    unread: number
    feeds: Array<{
      id: string; title: string; site: string | null; url: string; category: string
      unread: number; itemCount: number
      error: string | null
      lastFetched: number | null
    }>
  }>
  items: ItemView[]                 // newest first; [] when compact
  stats: { feeds: number; items: number; saved: number; unread: number; failed: number }
  opml: { path: string | null; importedAt: number | null }
  refreshMinutes: number
  lastRefreshAt: number | null
}
```

## `feeds/items`

Server-side filtering, search and cursor pagination over the full cache (not just the snapshot).
Payload:

```ts
{
  category?: string
  feedId?: string
  query?: string            // title + summary search, case-insensitive
  unreadOnly?: boolean
  savedOnly?: boolean
  sortOrder?: 'newest' | 'oldest' // default newest; applies before pagination
  limit?: number            // default 80, clamped 1–200
  cursor?: string           // opaque value from a previous nextCursor
}
```

Result:

```ts
{ items: ItemView[]; total: number; sortOrder: 'newest' | 'oldest'; nextCursor: string | null }
```

`total` is the number of matching items before pagination. The full matching cache is ordered by
publication time (falling back to fetch time) and a stable item ID tie-breaker. Unknown dates sort last
in both directions. Cursor paging continues from that key, so marking earlier items read does not skip
remaining unread rows. Newly arriving items preceding the cursor appear on a fresh query.

Cursors are opaque and bound to the sort direction. Invalid or opposite-direction cursors are request
errors; reset the cursor when changing order or filters. Older newest-first cursors remain accepted in
newest-first mode. The compact snapshot is navigation metadata, not the source of the sorted list.

The Client stores `sortOrder` in `dsh-feeds:prefs:v1`. Changing it closes the article and resets list
position/paging while retaining filters and individual article positions. Oldest-first uses a flat
timeline; the source grouping preference is retained for switching back to newest-first.

## `feeds/save`

Payload: `{ ids: string[]; saved?: boolean; note?: string }` — 1–2000 ids, `saved` defaults to `true`.

`note` 最多 2000 字，省略时保留旧原因，空字符串清空原因。取消收藏会一起清除原因。
同一存储队列按请求顺序保存收藏和原因，写入失败会回滚。查询结果的 `note` 参与关键词搜索。

Result: `{ changed: number }`. Saved markers persist per source (`state.feeds[].saved`) and survive
refresh; unsubscribing removes them with the feed.

## `feeds/add`

Payload: `{ url: string; title?: string; category?: string }` — creates one subscription. `url` may omit
the scheme (https:// is assumed); only http(s) URLs are accepted. A missing/empty `category` becomes
`未分类`; a new category name is created implicitly. Result:

```ts
{
  added: boolean,            // false when the URL is already subscribed
  feedId?: string,
  category?: string,
  refreshing: boolean,       // first fetch still running
  fetched: boolean,          // first fetch finished without error
  itemCount: number,
  error: string | null,
}
```

## `feeds/update`

Payload: `{ feedId: string; title?: string; category?: string }` — renames a feed and/or moves it to a
category (created when new). Result: `{ updated: true, feed: { id, title, category } }`.

## `feeds/category`

Payload: `{ op: 'create' | 'rename' | 'delete'; name: string; newName?: string; moveTo?: string }`.

- `create` → `{ created, name, categories }` (empty categories are stored explicitly and render in the
  sources list with no feeds)
- `rename` → `{ renamed, merged, name, moved, categories }`; renaming onto an existing name merges the
  two categories
- `delete` → `{ deleted, name, moved, moveTo, categories }`; a non-empty category requires `moveTo` and
  its feeds are moved there first

Errors use `feeds/invalid-request` (bad name/arguments) or `feeds/not-found`.

## `feeds/import`

Payload: `{ path: string; mode?: 'replace' | 'merge' }` (default `replace`). `merge` keeps existing
subscriptions and adds missing ones while refreshing title/site/category for URLs already present;
`replace` swaps the list (existing behavior, read/saved state for matching URLs is kept). Result:
`{ mode, feeds, added, updated, removed, categories, refreshing, stats }`; the Host starts a background
refresh.

## `feeds/mark`

Payload: `{ ids?: string[]; category?: string; feedId?: string; unread?: boolean }` — at least one
target selector. Result: `{ marked: number; unread: number }` where `unread` is the new global count.

## `feeds/refresh`

Payload: `{ feedId?: string }` (omit for all feeds). Waits up to 45 s; after that the refresh keeps
running in the background. Result: a compact snapshot (see above) with `refreshing` possibly `true`.

## `feeds/article`

Payload: `{ itemId: string; force?: boolean }` (`force` bypasses a cached extraction failure).

The Host prefers the RSS full content stored at fetch time (`bodyHtml`); otherwise it fetches the
article page and extracts readable content. Non-http(s) and private/loopback article URLs are
rejected (SSRF guard). Feed summaries that are only a placeholder (for example Hacker News'
`<description>Comments</description>`) are stored as an empty summary; an RSS `<comments>` link is
preserved in `item.comments` so the UI can offer the discussion. Result:

```ts
{
  item: { id, title, link, summary, comments: string, author: string | null, published: number | null, unread: boolean }
  feed: { id, title, category, site: string | null }
  content: string                     // readable text, bounded
  contentKind: 'article' | 'text' | 'summary'   // 'article' covers stored RSS full content
  contentSource: 'feed' | 'web' | 'summary'   // provenance
  contentError: string | null         // e.g. "HTTP 403" when falling back to the summary
  truncated: boolean
  blocks: Array<
    | { type: 'paragraph'; text: string; links?: Array<{ text: string; href: string }> }
    | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
    | { type: 'quote'; text: string }
    | { type: 'list'; ordered: boolean; items: string[] }
    | { type: 'code'; text: string; language?: string }
    | { type: 'table'; rows: string[][] }
    | { type: 'image'; src: string; alt: string; caption: string }
  >
}
```

Image `src` values are absolute `http(s)` URLs on public hosts (private/loopback sources are dropped by the
Host and again by the Client); the Client loads them with `referrerPolicy="no-referrer"`.

## `feeds/remove`

Payload: `{ feedId: string }`. Result: `{ removed: boolean; stats }`.

## Agent tool `feeds`

Registered on the Host for the model; same operations as the RPC surface plus management actions:

`digest` (default), `sources`, `refresh`, `article`, `import`, `add`, `update`, `category`, `mark`,
`article`, `remove`.

| action | parameters |
| --- | --- |
| `import` | `path` (absolute or `~/…`), `mode?` = `replace` \| `merge` |
| `add` | `url` (scheme optional), `title?`, `category?` |
| `update` | `feedId`, `title?`, `category?` (creates the category when new) |
| `category` | `op` = `create` \| `rename` \| `delete`, `name`, `newName?` (rename), `moveTo?` (delete non-empty) |
| `mark` | `itemIds` / `category` / `feedId`, `read` |
| `remove` | `feedId` |
| `digest` | `sinceHours?`, `limit?`, `category?`, `feedId?`, `unreadOnly?`, `sortOrder?` = `newest` \| `oldest` |
| `article` | `itemId`, `cursor?`, `limit?`（默认及最大 12000 字符） |

`digest.sortOrder` 只改变其查询时间窗口内的顺序，不改变 `sinceHours` 默认 24 小时的范围；阅读页面的缓存列表不受该窗口限制。

`article` 工具返回 `content` 的一个分页，以及 `start`、`end`、`totalChars`、`hasMore`、`nextCursor`。
续读传入同一 `itemId` 与上次 `nextCursor`。游标绑定正文版本，正文变化后要求重新从头读取。
`contentKind=summary` 表示只有摘要，`truncated=true` 表示正文提取有缺失。渲染给模型的文字同时说明这些范围。
推荐可依据部分内容，工具提示模型说明依据，续读由对话按需发起。

`feeds/analysis` 的 `start=true` 启动自动摘要和翻译。摘要正文预算为 12000 字符，`limited`、`inputLimit` 和 `summaryChars` 仅描述摘要范围。
翻译无文章总量上限；`translationChars` 是需翻译的全部原文字符数，`translationBatchLimit` 是单次目标文本大小（12000 字符），不影响后续内容继续翻译。普通文章一次翻译，超长文章按顺序分批，附带前后各最多 3000 字符原文及最近最多 2000 字符译文，提示模型保持指代、术语与语气一致。
超长单段内部拆分时缓存片段，完成后合并回原段 id；失败后复用当前模型/提示词版本的已完成片段。v3 未记录模型来源的缓存只读展示为 `legacy`，不会自动补翻或冒充当前模型；显式重新生成后建立 v4 缓存。

### Reading task control and storage

`feeds/analysis` 新增可选 `owner`（1–160 字符的视图生命周期令牌）、`foreground`、`resume` 和 `force`。`start` 启动，`retry` 重试失败，`resume` 恢复手动暂停/取消，`force` 显式重建当前模型的结果。视图优先任务会暂停其他排队/运行任务；每次模型调用固定使用任务启动时的 `{provider,model}`。

任务状态为 `idle/queued/running/paused/cancelled/ready/error/legacy`。暂停和取消保留已完成结果，未完成批次不写入。`pauseReason` 区分 user、navigation、expired 等原因。缓存键包含 schema、PROMPT_VERSION、模型身份及正文；内存最多保留 50 个非活动结果，旧结果仍可从持久缓存读取。

`feeds/analysis-control` 接收：

| action | 参数和结果 |
| --- | --- |
| status | 返回 settings、cache/logs 的 count/bytes、limits |
| pause / cancel | key；返回 job，保留已完成内容 |
| release | owner；关闭视图并停止其任务，不需要重新提取文章 |
| configure | settings: `{diagnostics?:boolean,cacheDays?:1..365}` |
| clear-cache / clear-logs | 清理派生文件；AI 缓存清理先停止所有活动任务，绝不触及 state.json |

客户端启动前停留 350ms；离开视图发送 release。运行中轮询刷新 owner 心跳，15 秒无心跳自动暂停；已释放令牌短期拒绝迟到的启动请求。取消传递 AbortSignal，提供商未及时确认时也阻止后续批次和过期结果写入，不保证已发请求不计费。

`reading-settings.json` 保存日志开关和缓存期限。诊断默认关闭。缓存默认 30 天、维护上限 200 文件/64 MiB；诊断 7 天、100 文件/8 MiB。维护只处理固定生成目录中的匹配 JSON 常规文件，活动结果暂受保护。旧日志不会仅因关闭开关立即删除，可由明确清理操作删除。具体隐私范围见 SECURITY.md。

### Inline article links

段落、标题和引用的 `links: [{text,href}]` 保持不变。列表可带 `itemLinks: Array<Array<{text,href}>>`，与 `items` 的索引对应；表格可带 `cellLinks: Array<Array<Array<{text,href}>>>`，与 `rows` 的行列对应。无链接时 Host 可以省略这些可选字段，旧客户端仍可使用原有纯文本数组。
Client 对所有链接重新校验，只显示允许的绝对 HTTP(S) 地址，使用新窗口与 `noopener noreferrer`。整段、整项或整单元格本身为唯一链接时，译文文字沿用该原始地址；部分锚文本仍出现在译文中时也可保留链接，不猜测翻译后锚文本的位置。URL 全部来自原文，不由模型生成。
补充 `itemLinks/cellLinks` 后若新缓存键不存在，会查找同一模型/提示词版本中仅去掉这些新元数据的缓存键。未记录模型身份的 v3 结果只能作为 legacy 展示，不能自动并入新模型结果。

### Reader keyboard preferences

快捷键为客户端功能，不增加 Host RPC。配置保存在 `dsh-feeds:prefs:v1` 的 `shortcuts` 对象，以 action id 为键、规范化按键字符串为值（例如 `Ctrl+Shift+n`）；空字符串表示停用。缺失或无效项回退默认值，重复按键只保留第一项。
支持 `scrollUp/scrollDown/pageUp/pageDown/previous/next/focus/save/read/search/open/refresh/navigation`。默认 ↑↓、PageUp/PageDown、←→、F/S/M、/、O、R、B。`Escape` 和 `Tab` 保留给退出与焦点移动，设置面板支持键盘焦点循环与关闭后恢复焦点。
快捷键只在可见 RSS 阅读页、非输入控件上处理。正文存在时滚动正文，否则滚动列表；切换文章和状态操作忽略按住重复，滚动允许重复。设置面板打开时只处理录入、退出和焦点移动，禁止触发文章操作。

### Navigation availability

侧栏由显式按钮和 `navigation` 快捷键控制，不依赖源抓取结果。阅读区宽度大于 1200px 时默认显示，可用 `navHidden` 客户端偏好折叠；宽度不超过 1200px 或处于专注阅读时，按需以带遮罩的抽屉展开。`ResizeObserver` 观察插件自身宽度，抽屉显示状态不持久化。Esc 优先关闭抽屉，再退出专注，最后关闭文章。
最近一次成功的订阅元数据保存在客户端 `dsh-feeds:navigation:v1`（最多 262144 字符），只含分类、源、统计和时间信息，不含文章正文、列表或译文。初始化元数据失败时使用缓存并提示计数可能过期，文章查询与分类筛选可独立尝试；无缓存时显示导航骨架和重试入口。后台重试恢复后替换缓存元数据。
阅读页面正文取自 `feeds/article` RPC，摘要预算独立于正文显示长度。

- `digest` renders each item with its `id` (pass it to `mark`/`article`); `sources` renders feed ids.
- `add` reports both halves of the outcome: subscription saved, and whether the first fetch succeeded
  (`fetched`, `itemCount`, `error`).
- `update`/`category` accept the same validation as the RPC surface (`feeds/invalid-request` /
  `feeds/not-found`).
- `import` defaults to `replace`; only an absent `mode` defaults, an unknown mode is a client error.
  `merge` adds missing subscriptions and refreshes title/category for existing URLs without removing
  anything.

## Category model

`state.categories` is an ordered explicit list; `categories()` returns that order followed by any feed
categories not listed, so empty categories created through `feeds/category` survive restarts. Renaming merges
on collision; deleting moves feeds to `moveTo` first. OPML `replace` resets the list to the file's categories,
`merge` appends new ones.

## Durability and concurrency

- One `state.json` in `dataDir` (fsync + atomic rename via a unique temp file); mutations are
  serialized and roll back in memory when the write fails.
- A corrupt existing state file is quarantined as `state.json.corrupt-<timestamp>` and the plugin
  starts with an empty store instead of failing every request forever.
- Refresh merges into the latest user state: network-owned fields (items, timestamps, etag, error) come
  from the refresh, while user-owned fields (title, category, url, addedAt) always come from the current
  state, so a category move or rename made during a refresh is never reverted. Only a full refresh with
  at least one successful source advances `lastRefreshAt`; a scoped refresh requested during a full
  refresh runs afterwards rather than joining a target set that predates it.
- When every source fails, the Host backs off (5 minutes) before another automatic refresh; manual
  `feeds/refresh` is never blocked by that backoff.
- Feed, discovered-feed and article URLs pass one gate: syntax/private-literal checks plus DNS
  resolution (private answers rejected) when `allowPrivateHosts` is not enabled.
- `state.json` is bounded: per-item/per-feed body budgets plus a global 25 MiB serialization cap that
  drops the oldest stored bodies.
- The Host declares `inject = ['tools', 'connection']`, so route registration always waits for the
  Host connection during a cold boot. `last-boot.json` records `{ connection, routes }` for diagnosis.
