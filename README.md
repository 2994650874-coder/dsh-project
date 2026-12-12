# DSH 项目

适用于 DeepSeek Harness 的项目插件。按会话工作目录提供独立的项目指令、记忆和知识库，并共享嵌入与重排设置。

- 项目指令在记忆页编辑，随当前项目接入 DSH 的 Agent-instructions。
- 记忆组件异步整理完整回合，支持按会话和来源回查。
- 知识组件在项目内保存原件、索引与结构化证据。

## 从源码安装

当前验收环境为 Windows 和 DSH 0.2.2-rc.5。需要 Node.js 22.13 或更新版本、pnpm 和内置 DSH CLI。克隆仓库后，在仓库根目录执行：

```powershell
pwsh -NoProfile -File ./prepare-install.ps1
$bundle = 'link:' + (Resolve-Path ./packages/dsh-project).ProviderPath
dsh plugin --profile desktop add $bundle
```

重启 DSH 后，插件列表应显示一项「项目」，其下有项目引擎、记忆和知识三个组件。需要更换同名旧安装时，先备份 DSH 数据目录，再移除旧包，把新 checkout 加到同一个 profile。

源码入口、运行架构与构建命令见 [实现指南](ARCHITECTURE.md)。

## 验证

```powershell
pwsh -NoProfile -File ./verify-project.ps1 -DshExecutable '<DeepSeek Harness.exe 完整路径>'
```

隔离验收使用 DSH 和临时项目，覆盖存储隔离、项目指令、分支、工作区移动及删除。独立的真实模型质量和服务端缓存测量不属于这条验收命令。

## 项目引擎与权限

项目引擎、会话归属和访问门禁由大肥鱼与 GPT 协作完成。

## 知识模块与致谢

知识模块基于 [Soren-ABT/dsh-knowledge](https://github.com/Soren-ABT/dsh-knowledge) 的 AGPL-3.0 源码适配。感谢 Soren-ABT 及该项目的贡献者提供文档解析、分块和检索基础。

整个仓库按 [GNU AGPL-3.0](LICENSE) 发布。
