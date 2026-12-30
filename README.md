# Paseo 插件

个人开发的 Paseo 插件。每个插件一个目录，各自有 `package.json` 和说明文档。

| 插件 | 用途 |
| --- | --- |
| [personal-workbench](personal-workbench/README.md) | 个人工作台：汇总多台设备的会话、决策上下文、今日 token 与费用、输入框光效 |
| [session-factory](session-factory/README.md) | 会话工厂：把本机会话画成 3D 流水线，子 agent 是工人；可在场景里批准权限、给会话发话、签收归档 |
| [orbit-office](orbit-office/README.md) | 3D 办公室，把当前主机的会话放到工位上，支持漫游、查看原对话和召集会议 |

## Demo

| Demo | 说明 |
| --- | --- |
| [agent-office-2.5d](demos/agent-office-2.5d/index.html) | Three.js 等距办公室：agent 在工位、会议区、茶水间、休息区之间寻路走动，显示工具调用和待确认气泡；8 个 Q 版代表角色，可在“角色图鉴”里查看。单文件，用任意静态服务器打开即可（依赖 jsDelivr 上的 three@0.170.0） |
| [session-cafe](demos/session-cafe/index.html) | 慢节奏咖啡店原型（模拟数据）：开会话 = 顾客点单，交付 = 出杯，杯子外观由会话经历决定，打烊出账本 |
| [session-factory](demos/session-factory/index.html) | 工厂流水线原型（模拟数据），已做成真实插件 [session-factory](session-factory/README.md) |

## 开发

```bash
cd personal-workbench
npm ci
npm run typecheck && npm test
npm run build:plugin
paseo plugin reload personal-workbench
```

安装到其他主机的步骤见 [personal-workbench/INSTALL-HOSTS.md](personal-workbench/INSTALL-HOSTS.md)。

历史：本仓库从 `rsi-yourself` 的 `plugins/personal-workbench` 拆出，保留了原提交记录。
