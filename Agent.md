# Agent.md

这是给 AI / 自动化代理的**当前状态交接单**：记录最近发生了什么、怎么验证、哪些边界还没覆盖。稳定规则看 [AGENTS.md](AGENTS.md)，设计取舍看 [docs/decisions.md](docs/decisions.md)。

## 当前快照

- 日期：2026-12-06
- 版本：0.2.0
- 运行时：Node.js 22+，SiYuan 3.8.5+
- 运行时依赖：无；开发工具在 `devDependencies`
- 测试：60 个；覆盖率约 78% statements / 75% branches

## 最近完成的变更

### 1. 构建从字符串拼接迁移到 esbuild

- `plugin/build.mjs` 现在用 esbuild 打包真实模块图，入口是 `src/plugin/shell.cjs`。
- `src/plugin/shell.cjs` 直接 `require` 应用、适配器和移动输入模块，不再有 `/* PAIRSENTENCE_VIEW */` 占位符。
- CSS、HTML 和图标通过虚拟模块 `virtual:pairsentence-assets` 注入，不再手工拼接。
- `siyuan` 保持 external；构建产物只应保留这一个外部 `require`。
- `test/architecture.test.js` 用 esbuild metafile 检查所有 `src/**/*.js|cjs` 都进入模块图。

### 2. 静态检查

- `eslint.config.js` 使用 ESLint flat config + `@eslint/js` + `globals`。
- `npm run lint` 检查全部源码、测试、构建与部署脚本。
- `npm run lint:fix` 可自动修复安全项。
- 当前规则聚焦真实问题：未使用变量、不可达代码、重复键、未定义全局等。

### 3. UI 测试与覆盖率

- `test/ui-app.test.js` 使用 happy-dom 启动真实 `startPairSentence()`。
- 覆盖两条桌面 UI 流程：渲染一组片段并完成联想写入；渲染今日回顾。
- `npm run test:coverage` 使用 c8，并在 statements/lines 75%、branches/functions 70% 处失败。
- `npm run check` 现在依次执行 lint、覆盖率测试和构建。

### 4. 文档与代理入口

- `AGENTS.md`：稳定约束、命令、修改路径、陷阱。
- `docs/decisions.md`：不要随意推翻的设计决策。
- `docs/README.md`：文档索引。
- 本文 `Agent.md`：最近变更与交接状态。

### 5. 发布版本检查

- 新增 `tools/check-version.mjs` 和 `npm run version:check`。
- Release workflow 用同一脚本检查 `package.json`、`plugin/plugin.json` 和标签。

### 6. 今日回顾改为页面视图

- 顶栏「今日回顾」现在是普通视图切换，不再打开弹窗。
- 回顾只查询 `blocks.type = 'd'` 的文档，按页面 `updated` 排序，每篇只出现一次。
- 界面支持「最新在前 / 最早在前」切换，不再展示块级时间线和「定位片段」。
- `/api/review` 返回 `{date, docs}`，不再返回 `blocks`。

## 当前架构速览

```text
src/plugin/shell.cjs         SiYuan 生命周期、页签、移动全屏、组合根
  -> src/ui/app.js           页面控制器、对话框、回顾、动效装配
    -> src/usecases/application.js  串行事务、保存/发布边界
      -> src/domain/engine.js       配对、边、分量、冷却
      -> src/domain/validation.js   持久化图谱校验
  -> src/adapters/siyuan/*   工作空间存储、SQL、日记、原生连接块
  -> src/adapters/host/*     手机输入与键盘桥接
```

不可破坏的规则（详见 `AGENTS.md`）：

- 新思考只写入今日日记；JSON `edges` 不保存新 `thought`。
- 所有图谱写入经过应用层私有草稿 -> 校验 -> 保存 -> 发布。
- 日记不存在时必须由用户确认，不能静默创建。
- `domain/` 与 `usecases/` 不接触 DOM、网络或 SiYuan API。

## 怎么验证

```powershell
npm ci
npm run check
npm run test:coverage
npm run build
npm run deploy -- --to "<思源插件目录>" --dry-run
```

`npm run check` 是提交前最低要求。真实思源、手机输入法和两设备同步按 [发布前验收清单](docs/release-checklist.md) 执行。构建产物在 `dist/`，不要直接编辑。

## 已知边界

- happy-dom 只能验证桌面 DOM 流程；真实思源桌面、手机、输入法和两设备同步仍需实机验收。
- 移动端输入桥接 `bindMobileInputs()` 仍只有单元测试，没有真实 Android/Harmony 输入法验证。
- 覆盖率约 78%，`src/plugin/shell.cjs` 主要通过构建与 VM 生命周期测试覆盖，没有真实宿主环境测试。
- 没有 TypeScript 类型检查；当前用 ESLint + 架构测试 + 运行时测试补足。

## 建议的下一步

1. 把约 500 行的 `src/ui/app.js` 拆成配对、设置、回顾、对话框等模块；esbuild 已支持标准 import，不再受拼接顺序限制。
2. 视需要引入 JSDoc + TypeScript `checkJs`，先把领域和用例层类型化。
3. 增加真实思源或浏览器端端到端冒烟测试，覆盖页签挂载、日记写入和手机视图。

## 更新这份文件

在改变构建方式、测试工具、架构边界或发布流程后，更新“最近完成的变更”“已知边界”和“建议的下一步”。不要在这里复制稳定规则；稳定规则放 `AGENTS.md`。
