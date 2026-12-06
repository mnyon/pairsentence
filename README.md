# PairSentence

随机得到两个笔记块。

> 一个用法是这样的：阅读两个笔记块，它们讨论的有相关性吗？为什么？是什么？记下来。或者换一组。建立联想后，它会写进你选定的今日日记，成为可以继续阅读、搜索和查看反链的原生连接。

你的数据在哪里？新联想写在思源今日日记中；旧版 JSON 数据保留在 `data/storage/petal/pairsentence/`，可在设置中导出归档。当前版本不提供导入。安装后如果检测到旧版联想，启动时会提示是否迁移到今天日记。

晚上的「今日回顾」会把当前工作空间里今天修改过的笔记按时间排在一起。它读取的是笔记同步后的块时间，所以白天在手机、桌面等设备上的修改，在同步到本机后会一起出现；尚未同步的设备不会被包含。

## 图例

![桌面发现关联：两段关于阅读和植物的虚构笔记](docs/images/discover.png)

在手机上也能用。

<p>
  <img src="docs/images/mobile-reading.png" width="300" alt="手机窄屏布局：上下阅读两个演示片段">
  <img src="docs/images/mobile-thought.png" width="300" alt="手机窄屏布局：回看原文并在页内填写思考">
</p>

## 开发

需要 Node.js 22+，运行时无第三方依赖；开发工具通过 `npm ci` 安装。

```powershell
npm ci
npm run check   # 运行全部测试并构建
npm run build
```

架构、数据契约、测试地图和发布流程见 [开发说明](docs/for-developer.md)，设计取舍见 [决策记录](docs/decisions.md)，最近变更见 [Agent.md](Agent.md)。AI 与自动化代理请先读 [AGENTS.md](AGENTS.md)。
