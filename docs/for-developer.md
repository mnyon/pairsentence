# PairSentence 开发说明

> AI 与自动化代理先读 [AGENTS.md](../AGENTS.md)；设计取舍见 [decisions.md](decisions.md)；文档索引见 [README.md](README.md)。

## 项目结构

源码统一放在根目录 `src/` 下；插件清单、构建脚本和发布资源保留在 `plugin/`，构建产物输出到 `dist/`。

```text
PairSentence/
├─ src/                         # 插件运行时源码，按依赖方向分层
│  ├─ domain/                   # 领域层：状态、规则、校验（不依赖 DOM 与宿主）
│  │  ├─ engine.js              # 配对、关联、图谱分量及冷却规则
│  │  └─ validation.js          # JSON 图谱校验
│  ├─ usecases/                 # 应用用例层：串行事务与持久化边界
│  │  └─ application.js
│  ├─ adapters/                 # 适配层：与思源和宿主耦合的部分
│  │  ├─ siyuan/
│  │  │  ├─ adapter.js          # 工作空间存储、SQL 与原生连接块 API 适配
│  │  │  ├─ connection.js       # 原生连接块的 Markdown 与属性构建
│  │  │  └─ navigation.js       # 思源块协议跳转
│  │  └─ host/
│  │     └─ mobile-input.js     # 移动端输入与键盘桥接
│  ├─ ui/                       # 界面层：页面、动效、模板与样式
│  │  ├─ app.js                 # 页面控制器与交互装配
│  │  ├─ motion.js              # 交互动效
│  │  ├─ view.html              # 页面模板
│  │  ├─ style.css              # 基础界面样式
│  │  ├─ settings.css           # 设置区域样式
│  │  └─ mobile.css             # 移动端样式
│  └─ plugin/
│     └─ shell.cjs              # 思源插件生命周期与宿主桥接（组合根）
├─ test/                        # 与 src 分层对应的测试
│  ├─ engine.test.js
│  ├─ application.test.js
│  ├─ validation.test.js
│  ├─ navigation.test.js
│  ├─ mobile-input.test.js
│  ├─ plugin.test.js
│  ├─ review.test.js
│  ├─ native-connection.test.js
│  ├─ ui-layout.test.js
│  ├─ architecture.test.js      # 分层、esbuild 模块图、依赖与版本守卫
│  ├─ ui-app.test.js            # happy-dom 桌面 UI 流程
│  ├─ version.test.js           # 包、插件与标签版本一致性
│  └─ docs.test.js              # 本地文档链接守卫
├─ plugin/                      # 插件元数据、构建和发布资源
│  ├─ build.mjs                 # esbuild 打包、包内 README 与 ZIP 发布包
│  ├─ plugin.json               # 插件清单
│  ├─ icon.svg / icon.png       # 插件图标
│  └─ 许可证与第三方声明
├─ docs/                        # 文档索引、开发、使用与设计决策
├─ .github/workflows/           # CI 检查与发布工作流
├─ dist/                        # 构建生成目录，不应直接编辑
├─ .editorconfig                # 编码、换行与缩进约定
├─ .gitattributes               # 文本 LF、图片/压缩包二进制
├─ .nvmrc                       # Node 22
├─ eslint.config.js              # ESLint flat config
├─ AGENTS.md                    # AI / 自动化代理入口
├─ Agent.md                     # 最近变更与交接状态
├─ package.json                 # npm 脚本与项目元数据
├─ package-lock.json            # 开发工具锁定版本
├─ README.md                    # 项目概览（中文，GitHub 首页）
├─ README.en.md                 # 英文说明（集市默认）
└─ LICENSE                      # 项目许可证
```

- 分层依赖方向是 `domain <- usecases <- ui / adapters`；`adapters/` 是唯一允许直接接触思源协议与宿主 API 的目录，`plugin/shell.cjs` 作为组合根把它们装配起来。
- `src/ui/app.js`：发现页、设置页、日记选择/迁移对话框与应用用例装配。
- `src/ui/view.html`：插件页面模板。
- `src/ui/style.css`、`src/ui/settings.css`、`src/ui/mobile.css`：基础界面、设置及手机适配。
- `src/domain/engine.js`：配对、关联索引、连通分量、历史规则与原生连接校准。
- `src/usecases/application.js`：串行用例、日记写入、旧数据迁移与保存成功后发布的状态边界。
- `src/domain/validation.js`：JSON 图谱校验；保持旧备份兼容，并允许 `legacyEdges`。
- `src/adapters/siyuan/navigation.js`：思源笔记块跳转。
- `src/ui/motion.js`：交互动效，不参与持久化决策。
- `src/plugin/shell.cjs`：思源生命周期、原生页签、移动全屏与同步通知。
- `src/adapters/siyuan/adapter.js`：当前工作空间 API、插件存储与原生连接块写入。
- `src/ui/app.js` 中的「今日回顾」读取今天修改过的文档，按页面 `updated` 排序并以普通视图展示；只读，不写入笔记。
- `src/adapters/siyuan/connection.js`：原生连接块的短引用、思考文本转义和属性构建。
- `src/adapters/host/mobile-input.js`：隔离页面中输入框的手机焦点与键盘桥接。
- `plugin/build.mjs`：用 esbuild 从 `src/plugin/shell.cjs` 打包真实模块图，并由根目录 README 生成包内说明，生成目录和标准 ZIP。`siyuan` 保持 external，CSS/HTML/图标通过虚拟资源模块注入。
- 包内说明在构建时生成：`README.en.md` → 包内 `README.md`（default），`README.md`（中文）→ 包内 `README.zh-CN.md`；图片改写为 `main` 分支的绝对 URL。不要另建 `plugin/README.md`，也不要提交生成的副本。

先运行 `npm ci` 安装开发工具。`npm run check` 会执行 ESLint、带覆盖率门槛的测试和构建，检查领域、用例、输入处理、存储、打包、分层与文档链接，并生成 `dist/pairsentence/` 和 `dist/package.zip`。不要编辑生成文件。

## 配对与保存

插件提供 link/skip 两种卡片。跳过的组合会产生一个冷却时间，从 10 分钟倍增，最长 24 小时，并降低重复组合的候选分数；不隔离单个片段。原有会话近期回避仍生效，旧备份的关联和思考保留。领域层保留旧判断历史的兼容规则。

配对产生的策略约为 45% 探索孤立片段、35% 将孤立片段接入已有分量、20% 连接不同分量。无候选时回退，回避已在同一分量的片段。查询最多 160 个超过 15 字符的段落。

页面每 45 秒、恢复焦点及提交判断前核对片段，隐藏时停止定时查询；每完成 12 次判断补充候选。确认缺失的节点暂不可用，相同 ID 恢复后接通；快照与关联元数据保留。

所有修改均在私有草稿中计算，保存成功后才发布状态。判断、同步、迁移和撤销串行执行。新联想的思考只写入日记；JSON 边只保留两端 ID、原生块 ID 和迁移标记。未配置日记笔记本或今日日记不存在时，链接流程会停下并询问，不会被静默提交。

## 工作空间存储

图谱、旧数据、迁移进度与偏好保存在 `data/storage/petal/pairsentence/`，使用思源数据同步。日记笔记本 ID 也保存在工作空间偏好中，因此换设备不需要重复配置。仅支持单人、同一时间一台设备修改。读取失败不能作为空图谱，写入需核实成功状态。存在未提交输入时延后读取同步数据。

普通卸载保留私有插件存储；手动删除该目录会丢失记录。本插件没有删除数据的卸载钩子。当前版本只提供旧数据 JSON 导出，不提供导入；导出不包含配色偏好。上述操作不修改笔记原文。

## 今日日记与连接索引

设置中的日记笔记本保存在工作空间偏好里。建立联想时，插件把连接写入所选笔记本的今日日记：

```markdown
---
……
↳ ((第一段 ID "短引用")) ↔ ((第二段 ID "短引用"))
```

- `/api/diary` 在非创建模式下调用 `/api/filetree/getDailyNoteInfo`；今日日记不存在时，应用层返回 `needs-daily-note`，由界面明确询问后，下一次提交才允许 `/api/filetree/createDailyNote`。插件不会静默创建日记。
- 每条连接前插入一个独立的 `---` 分隔线块；连接正文是单个段落，不添加 Emoji 或“思考：”前缀。
- 连接块带 `custom-pairsentence`、`custom-pairsentence-a/b`、`custom-pairsentence-edge`、`custom-pairsentence-origin` 和 `custom-pairsentence-divider`。分隔线块 ID 保存在连接块属性中，撤销时一起删除。
- 新联想的思考只存在于日记；JSON 边不保存 `thought`，只保存两端 ID 与原生块信息。旧 JSON 中的思考保留在归档/导出数据中。
- 启动和同步时查询原生连接块，重建有效边索引。日记中删除连接块后，对应边会从发现逻辑中移除；旧思考仍保留在可导出的旧数据中。
- 原生写入失败不会提交 JSON 边，界面会保留当前配对和思考让用户重试。
- 随机片段查询排除带 `custom-pairsentence` 属性的连接块，以及旧版遗留的 `PairSentence 联想` 文档。
- 旧数据迁移由启动检查和设置页共同触发；每条旧边写成今天日记中的一个连接段落，完成一条后保存迁移标记，支持中断续传。
- 联想列表、阅读器和星图已经移除；日记是唯一阅读入口。

## 今日回顾

顶栏「今日回顾」是只读的跨设备修改汇总，作为普通视图切换，不打开弹窗；不依赖 `recent-doc.json`（后者是本机浏览历史，且被同步排除）。

- `/api/review` 接收 `{date:"YYYYMMDD"}`，严格校验真实日期后再拼接 SQL。
- 文档查询使用 `blocks.type = 'd' AND updated` 的当天范围，并按 `updated DESC, id DESC` 排序；排除旧版 PairSentence 联想文档。
- 返回 `{date, docs}`；界面以页面为单位渲染，按文档 `updated` 支持正序/倒序，最多显示 300 篇。
- 数据只代表本机已经同步的内容；`updated` 是创建/编辑设备写入的本地时间字符串，不含时区，跨时区时顺序可能偏移。
- 同一篇笔记多次编辑只保留最后一次时间，因此它不是逐次编辑审计日志，也没有设备来源字段。

## 手机界面

600px 以下采用单列片段，常用按钮至少 44px，输入字号 16px。容器使用动态视口和安全区。

移动端选填思考在页内展开，不自动聚焦文本框；桌面端保留模态对话框。保存失败保留输入，取消不提交。

Shadow DOM 会把输入框点击重定向为宿主容器，思源全局 canInput 无法识别。因此在实际输入框触摸时启用原生焦点，点击中同步 focus，并调用可用的 Android/Harmony 键盘桥接。绑定覆盖动态编辑框和搜索框，卸载时移除。浏览器测试不等同于原生输入法实机验收。

发布与后续更新见下文“开发与发布”与“只更新介绍图片时”。

## 架构与业务逻辑定位

### 调用链

运行时由插件壳创建页面并注入适配器，页面控制器再装配应用用例：

```text
src/plugin/shell.cjs
  -> startPairSentence()
    -> src/ui/app.js
      -> src/usecases/application.js
        -> src/domain/engine.js
      -> src/adapters/siyuan/adapter.js
        -> 思源文件 API / SQL API
```

`plugin/build.mjs` 用 esbuild 从 `src/plugin/shell.cjs` 入口打包完整模块图（domain、usecases、ui、adapters）到单个 `index.js`；CSS、HTML 和图标通过虚拟资源模块注入。`dist/` 是生成目录，不应直接编辑。

### 业务逻辑集中位置

- `src/domain/engine.js` 是领域层。负责图谱状态、片段合并、同步删除、连通分量、配对候选、`explore/attach/bridge` 分类、冷却、拒绝隔离、建立关联和原生边校准。
- `src/usecases/application.js` 是业务用例层，也是持久化事务边界。负责加载、刷新、同步、提交判断、撤销、日记状态检查和旧数据迁移；所有命令串行执行，必须先校验、计算和保存，保存成功后才发布内部状态。
- `src/ui/app.js` 是 UI 控制器和视图投影。负责发现页、设置页、日记笔记本选择、今日日记创建确认、迁移对话框、提示和动画，不应直接修改内部图谱。
- `src/adapters/siyuan/adapter.js` 是基础设施适配层，将应用层的 repository/fragments/connections 端口映射到思源插件存储、日记 API、SQL 查询和原生连接块 API。
- `src/plugin/shell.cjs` 只负责思源生命周期、桌面页签、移动全屏视图、数据变更通知和宿主事件桥接。

因此，修改业务规则时优先查看 `src/domain/engine.js`；修改保存、同步、撤销、并发、日记写入或迁移行为时查看 `src/usecases/application.js`；修改按钮和页面交互时才进入 `src/ui/app.js`。

`test/architecture.test.js` 会守卫这条分层线：`domain/` 与 `usecases/` 中不得出现 `document`、`window`、`localStorage`、`fetch`、`siyuan` 等宿主或传输 API，且导入只能指向内层目录；esbuild metafile 必须覆盖 `src/` 下所有运行时源文件，构建产物只能保留 `siyuan` 一个运行时 `require`。

### 核心数据流

启动流程为：读取已有图谱 -> 读取原生连接索引 -> 随机加载片段 -> 校验当前节点是否仍存在 -> 选择下一组片段 -> 渲染页面。建立关联流程为：

1. `src/ui/app.js` 收集当前 `pairId` 和思考文本。
2. 如果没有选择日记笔记本，界面先要求选择；如果今日日记不存在，应用返回 `needs-daily-note`，界面询问是否创建。
3. 用户确认后，`src/usecases/application.js` 校验 ticket 并重新查询两个片段。
4. `src/domain/engine.js` 计算判断结果并修改私有草稿。
5. `src/adapters/siyuan/adapter.js` 先写入今日日记，失败则不提交 JSON；写日记成功后保存图谱索引。
6. `src/domain/validation.js` 校验完整图谱，`src/usecases/application.js` 发布新状态，UI 更新计数、播放动效并进入下一组。

同步、迁移和撤销也遵循同一个“私有草稿 -> 校验 -> 持久化 -> 发布”流程。界面拿到的是 detached snapshot，不能通过修改快照反向改变应用内部状态。

### 状态模型

图谱根对象由以下字段组成：

```text
{
  version: 1,
  nodes: {},       # 思源片段及 seen、failures、deleted 等探索字段
  edges: [],       # 当前有效关联索引；新边的 thought 为空
  legacyEdges: [], # 可选：旧联想归档，保留 thought，供迁移和导出
  history: {},     # 片段对的 link/reject/skip 冷却记录
  stats: { decisions: 0 }
}
```

边可带 `nativeId`、`nativeDocId`、`nativeTarget`、`migrated`。原生连接被删除时，对应边会从有效索引移除；旧 thought 会进入 `legacyEdges` 归档。节点删除时只标记为不可用，节点以相同 ID 恢复后可以重新激活。

图谱、旧数据和偏好均保存在 `data/storage/petal/pairsentence/`。原始思源笔记只读；新联想写入日记，旧数据保留在 JSON 中供导出。

### 状态与端口契约

持久化对象（`src/domain/validation.js` 是最终校验器）：

| 字段 | 类型 | 约定 |
| --- | --- | --- |
| `version` | `1` | 当前只接受 `1` |
| `nodes` | `Record<string, Node>` | 键必须等于 `node.id`，ID 仅允许 `[\w-]{1,80}` |
| `edges` | `Edge[]` | 当前有效关联索引；新边 `thought` 必须为空字符串 |
| `legacyEdges` | `Edge[]?` | 旧联想归档，保留 `thought`，可引用已删除片段 |
| `history` | `Record<string, History>` | 键为两个 ID 排序后用 `\|` 连接 |
| `stats` | `{decisions:number}` | 判断次数 |
| `lastSync` | `number?` | 最近同步时间 |

```text
Node    = {id, content, type?, hpath?, updated?, seen?, failures?, quarantineUntil?, deleted?}
Edge    = {id, a, b, created, thought, nativeId?, nativeDocId?, nativeDividerId?, nativeTarget?, migrated?}
History = {action:'link'|'reject'|'skip', until:number, skips?:number}
```

应用端口（`src/usecases/application.js` 只依赖这些能力）：

| 端口 | 方法 | 契约 |
| --- | --- | --- |
| `repository` | `load()` / `save(state)` | `load` 返回 `GraphState \| null`；`save` 成功才算提交 |
| `fragments` | `random()` / `lookup(ids, nodes)` | 返回工作空间块快照；`lookup` 返回 `{blocks, checkedIds}` |
| `connections` | `status` / `create` / `list` / `remove` | 日记状态与原生连接块；`create` 成功后才保存边 |
| `validate` | `validate(state)` | 抛出 `Error` 表示拒绝；不负责修复 |
| `now` / `random` | `() => number` | 可注入，测试使用确定性值 |

适配器路由（`src/adapters/siyuan/adapter.js` 的 `request(url, options)`）：

| 路由 | 方法 | 请求 | 响应 |
| --- | --- | --- | --- |
| `/api/state` | GET / PUT | PUT body 为图谱 JSON | 图谱或 `null` / `{ok:true}` |
| `/api/blocks` | GET | — | `{blocks}` |
| `/api/sync` | POST | `{ids}` | `{blocks, checkedIds}` |
| `/api/notebooks` | GET | — | `{notebooks:[{id,name,closed,dailyNoteConfigured}]}` |
| `/api/review` | POST | `{date:"YYYYMMDD"}` | `{date, docs}` |
| `/api/diary` | POST | `{notebook, create?}` | 今日日记状态 |
| `/api/connections` | POST / DELETE | POST 连接载荷；DELETE `{id, dividerId}` | 原生连接块信息 |
| `/api/connections/list` | POST | `{}` | `{edges}` |

连接块属性：`custom-pairsentence`、`custom-pairsentence-a/b`、`custom-pairsentence-edge`、`custom-pairsentence-origin`、`custom-pairsentence-divider`。不要改属性名，否则同步索引无法识别旧连接。

### 测试覆盖与剩余边界

测试统一放在 `test/`，分工如下：

- `test/engine.test.js`：配对、冷却、桥接、隔离和同步规则。
- `test/application.test.js`：保存事务、串行队列、重复点击、ticket、撤销和离线快照。
- `test/validation.test.js`：备份格式、悬空引用和原型污染防护。
- `test/navigation.test.js`：思源块协议和 ID 编码。
- `test/plugin.test.js`：插件生命周期、适配器、工作空间存储、构建包和 SQL ID 校验。
- `test/review.test.js`：今日回顾的页面级查询、日期校验、跨月跨年范围和 SQL 过滤。
- `test/native-connection.test.js`：原生连接块 Markdown、日记确认流程、回滚、撤销、迁移、原生索引校准、适配器请求和随机查询排除。
- `test/mobile-input.test.js`：移动端输入焦点和键盘桥接。
- `test/ui-layout.test.js`：控制器引用的静态 DOM ID、必需设置入口和已移除视图的守卫。
- `test/ui-app.test.js`：happy-dom 启动真实页面控制器，覆盖配对渲染、联想写入和今日回顾。
- `test/architecture.test.js`：领域/用例层的宿主隔离、导入方向、esbuild 模块图完整性、运行时依赖、版本一致性与包内 README 映射。
- `test/version.test.js`：`package.json`、`plugin/plugin.json` 与发布标签的一致性。
- `test/docs.test.js`：README、AGENTS 与 docs 中相对链接的有效性。

`test/ui-app.test.js` 覆盖桌面 happy-dom 流程，但不覆盖真实思源桌面/手机、输入法、动画时序和两设备同步；这些仍需发布前实机验收。`npm run check` 是提交前的最低检查。

## 开发与发布

- `npm test`：运行测试。
- `npm run lint`：运行 ESLint。
- `npm run test:coverage`：运行测试并检查覆盖率门槛。
- `npm run version:check`：检查 `package.json` 与 `plugin/plugin.json` 版本一致。
- `npm run check`：运行 ESLint、覆盖率测试和构建，提交前最低检查。
- `npm run build`：生成插件目录和标准安装包 `dist/package.zip`。
- `npm run deploy -- --to "<插件目录>"`：构建并直接覆盖到指定插件目录。
- [插件说明](../README.md)
- [使用说明](for-user.md)
- [集市收录](#首次申请集市收录)

桌面、移动及浏览器前端均为支持目标。正式发布前仍需完成真实思源桌面、手机及两设备同步验收。

### 部署到思源

`tools/deploy.mjs` 使用项目已安装的开发工具，只接受一个明确的插件目录：

```powershell
npm run deploy -- --to "G:\TempTest\SiYuanCache\data\plugins\pairsentence"
npm run deploy -- --to "G:\TempTest\SiYuanCache\data\plugins\pairsentence" --dry-run
```

- `--to` 是最终插件目录本身，不会自动拼接其他路径。
- 部署会覆盖插件目录中的已知文件，不删除其他文件；如果目标非空且没有 `plugin.json`，脚本会拒绝覆盖。
- 如果目标已有其他名称的 `plugin.json`，脚本会拒绝覆盖；确需覆盖时加 `--force`。
- 部署后仍需在思源中重新加载插件或重启思源。

### 包内 README 与图片链接

包内说明由两份仓库源文件生成，仓库里不保存副本：

| 仓库源文件 | 包内文件 | `plugin.json` 映射 |
| --- | --- | --- |
| `README.md`（中文，GitHub 首页） | `README.zh-CN.md` | `readme.zh-CN` |
| `README.en.md`（英文） | `README.md` | `readme.default` |

日常主要编辑中文 `README.md`；需要更新英文时同步改 `README.en.md`。生成时 `docs/images/` 会改写为 `https://raw.githubusercontent.com/mnyon/pairsentence/main/docs/images/`。选择 `main` 而不是版本标签，是为了让集市页面始终显示最新截图，且开发构建时对应标签可能尚未创建；代价是将来若移动 `docs/images/` 或重命名 `main` 分支，旧安装包内的图片链接会失效，届时再考虑改为 `v<version>` 固定链接。`test/architecture.test.js` 会校验这份映射与绝对链接。

# 首次上架与后续更新

插件仓库：https://github.com/mnyon/pairsentence
官方集市：https://github.com/siyuan-note/bazaar

## 首次发布

1. 在真实桌面和手机端确认阅读、选择日记笔记本、今日日记创建确认、建立关联、输入法、旧数据迁移、旧数据导出和笔记跳转均正常。两设备按顺序同步，确认日记笔记本偏好与迁移进度保留。

2. `package.json` 与 `plugin/plugin.json` 的版本必须相同。当前版本为 `0.2.0`。

3. 运行 `npm run check`，提交并推送源文件。

4. 在项目目录创建并推送对应标签：

   ```powershell
   git tag v0.2.0
   git push origin v0.2.0
   ```

5. 打开 GitHub 的 Actions，等待 Release 工作流成功。它会生成安装包并创建 Release 草稿。

6. 打开 Releases，编辑对应草稿。确认版本标签正确、附件名为 `package.zip`，补充功能简介和更新说明。完成实机验收后点击 **Publish release**，不勾选预发布。

请使用工作流生成的草稿发布，避免另建同名 Release。正式版本是集市检查的前提；草稿和预发布不会作为正式上架包。构建包根目录直接包含 plugin.json、index.js、icon.png、README 和许可文件，不再嵌套一层目录；其中 README 由仓库根目录生成，图片为绝对链接。

## 首次申请集市收录

此操作在独立目录或 GitHub 网页中完成，不把集市仓库放进插件项目。

1. 确认插件仓库公开，并已有带 `package.zip` 的正式 Latest Release。
2. Fork `siyuan-note/bazaar`。本地操作时，单独克隆 Fork，例如放在 `G:\development\PairSentence-marketplace`。
3. 从官方最新 main 建立 add-plugin-pairsentence 分支，在 plugins.txt 末尾仅新增一行 `mnyon/pairsentence`，不要重复添加或修改无关条目。
4. 提交并推送该分支，向 `siyuan-note/bazaar` 的 main 创建 Pull Request。可用标题：**Add mnyon/pairsentence**。
5. 按官方最新 PR 模板确认：无侵权内容；作者同意集市展示说明、缓存与分发安装包；代码与图标许可允许再分发。本项目代码为 MIT，Twemoji 图标为 CC BY 4.0，安装包附带许可与署名。开源插件不适用闭源源码审核条款。
6. 等待自动检查和维护者审核。失败时在同一个 PR 中修正，不重复提交申请。合并且集市索引更新后，重启思源刷新集市列表。

后续官方要求可能调整，以 bazaar 的 README 和 PR 模板为准。

## 后续更新

每次更新同步提升两处版本，测试、构建、提交和推送。再创建新的匹配标签，等待新的 Release 草稿，确认附件后发布正式版本。不要覆盖已发布标签或安装包；发现错误时使用更高的新版本修复。

首次收录后，通常无需再向 bazaar 发 PR。集市会自动拉取新的正式版本。若长时间没有更新，检查 Release 附件、版本号及 bazaar 的 Stage 工作流或 stage-fail Issue。

## 常见问题

- **看不到 Release 草稿**：确认已推送标签，去 Actions 检查 Release 工作流；失败后修复或重跑。
- **草稿缺少 package.zip**：不要先发布，先修复构建或附件上传。
- **上架检查失败**：查看同一个 PR 下的检查说明，修正插件仓库的正式 Release，等待复检。
- **发布前撤回**：保留草稿即可，尚未正式发布。正式发布后用更高版本修复。
- **本地数据和生成文件**：不提交笔记、连接凭据、dist 或临时预览。只有 package.zip 作为 Release 附件分发。

## 只更新介绍图片时

仓库 README（中文与英文）和现有 Release 的介绍可独立更新，无需新标签或新版本。审核中的收录 PR 也可补充截图，不必重新申请。示例图片必须使用虚构笔记，不包含真实工作空间数据。

集市从正式 Release 的 package.zip 读取清单和说明。只改仓库或 Release 描述，不会替换已有安装包中的 README。下次正常更新时重新构建，新的包内说明才会带上图片链接；不要为补图而覆盖已发布安装包。
