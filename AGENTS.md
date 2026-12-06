# AGENTS.md

本文件是 AI 与自动化代理在本仓库工作的入口。最近变更与交接状态见 [Agent.md](Agent.md)；人类开发说明见 [docs/for-developer.md](docs/for-developer.md)，设计取舍见 [docs/decisions.md](docs/decisions.md)。

## 项目是什么

PairSentence 是思源笔记插件：随机取两个笔记块，用户写一句思考并选择「添加联想」或「换一组」。联想写入今日日记中的原生连接块；插件 JSON 只保存索引、探索状态与旧数据归档。

## 不可破坏的约束

1. **零运行时依赖**：需要 Node.js 22+。运行时不要引入 npm 包；构建、lint 和测试工具放在 `devDependencies`，用 `npm ci` 安装并提交 `package-lock.json`。
2. **不要编辑 `dist/`**：它是 `npm run build` 的生成物。只改 `src/`、`plugin/` 元数据、`tools/`、`test/`、`docs/` 以及根目录 README/配置与 `Agent.md`。
3. **日记是联想正文的唯一来源**：新思考只写入今日日记的连接块；`edges` 中新边的 `thought` 必须为空。旧 JSON 思考只保留在 `legacyEdges` 供迁移/导出。
4. **所有图谱写入经过应用层**：`src/usecases/application.js` 的私有草稿 -> `validate` -> `repository.save` -> 发布。UI 只消费 detached snapshot，不能直接改图。
5. **命令串行、可幂等**：判断、同步、迁移和撤销都排队执行；`pairId` ticket 防止重复点击和过期操作。不要绕过这个边界。
6. **构建使用 esbuild 模块图**：`plugin/build.mjs` 从 `src/plugin/shell.cjs` 打包真实 import/require 关系，`siyuan` 保持 external。新模块只要被引用就会进入产物；不要恢复手工拼接或占位符。
7. **日记创建必须显式确认**：今日日记不存在时返回 `needs-daily-note`，由 UI 询问；不要静默创建。
8. **不要重排无关代码**：仓库使用紧凑的 2 空格风格；只改必要行，保持现有命名、中文文案和错误信息。

## 快速检查

```powershell
npm ci            # 安装开发工具，锁定 package-lock.json
npm run check     # lint + 覆盖率测试 + build，提交前必须通过
npm run lint      # ESLint flat config
npm test          # node --test
npm run test:coverage
npm run build     # 生成 dist/pairsentence 与 dist/package.zip
npm run version:check
npm run deploy -- --to "<思源插件目录>" --dry-run
```

CI 使用 Node 22。当前有 lint 和覆盖率门槛，没有 typecheck。

## 先看哪里

| 要改什么 | 先读 | 通常还要改 |
| --- | --- | --- |
| 配对、冷却、连通分量、边规则 | `src/domain/engine.js` | `test/engine.test.js` |
| 保存、同步、撤销、迁移、日记写入事务 | `src/usecases/application.js` | `test/application.test.js`、`test/native-connection.test.js` |
| 页面、按钮、对话框、今日回顾渲染 | `src/ui/app.js`、`src/ui/view.html` | `test/ui-app.test.js`（happy-dom）、`test/ui-layout.test.js` |
| 思源 API、存储、SQL、日记与连接块 | `src/adapters/siyuan/adapter.js` | `test/plugin.test.js`、`test/native-connection.test.js` |
| 连接块 Markdown 与属性 | `src/adapters/siyuan/connection.js` | `test/native-connection.test.js` |
| 插件生命周期、页签、移动端视图 | `src/plugin/shell.cjs` | `test/plugin.test.js` |
| 构建、打包、部署 | `plugin/build.mjs`、`tools/deploy.mjs` | `test/architecture.test.js`、`test/deploy.test.js` |
| 状态形状、备份校验 | `src/domain/validation.js`、[数据契约](docs/for-developer.md#状态与端口契约) | `test/validation.test.js` |
| 样式与手机布局 | `src/ui/*.css` | `test/ui-layout.test.js`，并做真实思源检查 |

## 架构边界

```text
domain <- usecases <- ui / adapters
                 ^
          plugin/shell.cjs（组合根，装配适配器与页面）
```

- `src/domain/`：纯规则与校验，不引用 DOM、浏览器存储、网络或 `siyuan`。
- `src/usecases/`：事务边界、串行队列、持久化顺序；不得引用宿主 API。
- `src/adapters/`：唯一直接接触思源 HTTP/SQL/宿主 API 的目录。
- `src/ui/`：视图投影与交互装配；通过注入的 `request` 调用适配器。
- `src/plugin/shell.cjs`：生命周期、页签、移动全屏、同步通知，不承载业务规则。
- `test/architecture.test.js` 会检查分层、导入方向、esbuild 模块图完整性、运行时依赖和版本一致性；`test/ui-app.test.js` 用 happy-dom 跑桌面 UI 流程。

## 数据与术语

| 术语 | 代码 | 含义 |
| --- | --- | --- |
| 片段 | `node`、`fragment`、思源 block | 参与配对的笔记块快照 |
| 联想 / 关联 | `edge` | JSON 中的关联索引；不保存新思考正文 |
| 原生连接 | `connections`、`nativeId` | 今日日记中的 Markdown 连接块 |
| 旧联想 | `legacyEdges` | 迁移/导出的旧思考归档，可能引用已删除片段 |
| 相遇 | `pair` | 当前展示的两个片段 |
| 分量 | `components()` | 由有效边连通的片段集合 |
| 判断 | judgment | `link`、`reject`、`skip` |
| 今日日记 | diary / daily note | 用户选择的日记笔记本中的当天文档 |

状态字段、端口方法和适配器路由见 [docs/for-developer.md](docs/for-developer.md#状态与端口契约)。

## 常见陷阱

- Shadow DOM 会把输入框点击重定向到宿主；手机输入必须走 `src/adapters/host/mobile-input.js` 的桥接，不要删除。
- `state.edges` 可能包含已删除片段的边；判断有效性时用 `activeEdges()`，不要只看数组长度。
- 日记中的连接块被删除或移出工作空间时，旧思考要归档到 `legacyEdges`，不能静默丢弃。
- SQL 只能拼接已校验的块 ID 和真实日期；不要直接拼接用户输入。
- 新模块必须被 `src/plugin/shell.cjs` 或它的依赖 import/require，否则不会进入 esbuild 产物；不要恢复手工拼接。
- `shell.cjs` 只应 require `siyuan`、`virtual:pairsentence-assets` 和本地模块；其他外部包会让构建产物依赖缺失。
- 测试文件只能放在 `test/`，文件名以 `.test.js` 结尾。
- `package.json` 与 `plugin/plugin.json` 的版本必须一致；发布流程见开发说明。
- 单元测试不能替代真实思源桌面/手机、输入法和两设备同步验收；涉及这些区域时，在结果中说明未验证项。
- `dist/` 是 esbuild 和打包脚本的生成物；不要直接改，也不要提交。

## 完成标准

- `npm run check` 通过（lint + 覆盖率 + build）。
- 新增或修改的行为有对应测试；修 bug 时优先先写能复现的测试。
- 没有新依赖，没有直接修改 `dist/`，没有无关格式化。
- 行为或架构变化更新 `docs/for-developer.md`；用户可见变化更新 `docs/for-user.md` 与两份 README。
- 发布时同时更新 `package.json` 和 `plugin/plugin.json`，再按 [发布流程](docs/for-developer.md#开发与发布)打标签。

## 文档地图

- [docs/README.md](docs/README.md)：文档索引。
- [Agent.md](Agent.md)：最近变更、当前状态、已知边界与下一步。
- [docs/for-developer.md](docs/for-developer.md)：结构、调用链、状态/端口契约、测试地图、发布。
- [docs/decisions.md](docs/decisions.md)：不要随意推翻的设计决策。
- [docs/release-checklist.md](docs/release-checklist.md)：桌面、手机、同步与发布前实机验收。
- [docs/for-user.md](docs/for-user.md)：安装与使用。
- [README.md](README.md) / [README.en.md](README.en.md)：仓库首页与集市说明源文件。
