# DSH 项目插件实现指南

面向安装者和贡献者。安装、许可和上游致谢见 [README](README.md)。本文的验证入口适用于 Windows、Node.js 22.13+ 和 DSH Desktop 0.2.2-rc.5。

## 架构图

```mermaid
flowchart LR
  Host[DSH 会话与宿主事件] --> Core[项目引擎]
  Bundle[项目主包] --> Core
  Bundle --> Memory[项目记忆]
  Bundle --> Knowledge[项目知识]
  Core -->|工作区归属和共享模型| Memory
  Core -->|工作区归属和共享模型| Knowledge
  Core -->|当前项目及三栏指令| Host
  Memory -->|后台整理、主动记忆和批次索引| MemoryDB[(项目记忆 SQLite)]
  Knowledge -->|原件、分块和索引| KnowledgeDB[(项目知识存储)]
  Memory -->|符合当前项目的召回证据| Core
  Knowledge -->|符合当前项目的检索证据| Core
```

## 源码入口

| 要了解或改动 | 从这里开始 |
| --- | --- |
| 安装、组件装载 | [主包挂载声明](packages/dsh-project/cordis.patch.yml)、[依赖准备脚本](prepare-install.ps1) |
| 项目归属、会话移动及项目操作 | [项目引擎入口](packages/dsh-project-core/index.js)、[项目登记](packages/dsh-project-core/src/registry.js)、[管理接口](packages/dsh-project-ui/index.js) |
| 当前项目提示、核心指令及召回调度 | [项目指令组装](packages/dsh-project-core/src/project-instructions.js)、[上下文调度](packages/dsh-project-core/src/context.js)、[引擎工具](packages/dsh-project-core/src/tools.js) |
| 嵌入、重排及两库接口 | [共享模型](packages/dsh-project-core/src/models/service.js)、[公共契约](packages/dsh-project-core/contracts.d.ts) |
| 记忆整理与来源 | [记忆入口](packages/dsh-project-memory/index.js)、[整理请求](packages/dsh-project-memory/src/extractor.js)、[来源回查](packages/dsh-project-memory/src/batch-sources.js)、[存储事务](packages/dsh-project-memory/src/store.js) |
| 分支、迁移与原始回合 | [原生分支](packages/dsh-project-memory/src/session-fork.js)、[分支索引](packages/dsh-project-memory/src/storage/session-lineage.js)、[跨项目迁移](packages/dsh-project-memory/src/storage/session-transfer.js)、[回合定位](packages/dsh-project-memory/src/session-turns.js) |
| 记忆页面和工具 | [核心记忆卡片](packages/dsh-project-memory/src/client/core-memory.js)、[共用编辑弹窗](packages/dsh-project-memory/src/client/dialogs.js)、[记忆工具](packages/dsh-project-memory/src/tools.js)、[管理接口](packages/dsh-project-memory/src/http.js) |
| 知识导入、检索与证据 | [知识引擎](packages/dsh-project-knowledge/src/knowledge/index.ts)、[分块存储](packages/dsh-project-knowledge/src/knowledge/chunkdb.ts)、[工具注册](packages/dsh-project-knowledge/src/tool-knowledge/index.ts)、[浏览器入口](packages/dsh-project-knowledge/src/ui/client/index.tsx) |

## 会话、记忆和知识

- **归属与指令。** 项目引擎以宿主确认的会话归属控制项目工具和自动召回。当前归属走 Runtime-context。非空的协作偏好、项目方向和禁止行为补充到当次 Agent-instructions。会话移动后的更新随新请求追加，DSH 已提交的聊天历史由宿主管理。
- **回合整理。** 记忆组件从已提交的会话事件收集正常结束的问答，按设置封批并异步请求模型。批次摘要、会话概览、候选结论及来源由组件分别处理。缓存统计来自模型返回的用量明细。旧批次缺明细时显示「—」。主动记忆由项目持有，回复收藏供界面浏览。
- **分支与迁移。** DSH 原生分支继续承载聊天。项目记忆登记分支切点，并在子分支首次提交消息后引用上游。跨项目移动携带会话级记录和必要的分支快照，项目共有知识和指令按项目保管。项目外新回合不进入待整理队列。
- **查阅工具。** `projectMemory_recall` 支持相关性查询、按记忆 ID 读取、展开指定会话的批次目录及按回合回查。原话由 DSH 按会话和事件编号定位，受宿主权限约束。知识工具的入口为 `projectKnowledge_search`，可用命中位置读取完整段落、原文或表格和图片等结构化证据。原件字节数与解析字符数各有用途，文件大小显示原件字节数。
- **本地数据。** 项目容器位于 `DSH_HOME/project-container`。删除项目走项目管理链路，涉及插件存储和项目登记。升级只需重新登记软件包，保留原项目容器。更换源码安装前应备份数据，并确认同名组件的旧平级链接已移除。

## 构建与验证

| 改动 | 命令或入口 |
| --- | --- |
| 项目引擎 | 在 `packages/dsh-project-core` 运行 `pnpm run build` |
| 记忆前端 | 在 `packages/dsh-project-memory` 运行 `node build-client.mjs`，再用 `node build-client.mjs --check` 核对 |
| 知识宿主或前端 | 在 `packages/dsh-project-knowledge` 运行 `node build.mjs` |
| 离线回归 | 在仓库根目录运行 `pwsh -NoProfile -File ./verify-project.ps1` |
| 隔离宿主 | 为同一脚本加 `-DshExecutable '<DeepSeek Harness.exe 完整路径>'`，覆盖指令、分支、跨项目移动、存储和删除 |
| 实际桌面 | 为同一脚本提供 `-Port <端口> -DshHome '<数据目录>'`，检查重启后的真实项目和两库。页面改动还应核对桌面已加载对应的前端版本 |

隔离验收使用合成输入与本地模拟响应。实际模型的召回质量、延迟和缓存费用需要使用真实用量单独测量。
