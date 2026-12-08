# Paseo 插件

个人开发的 Paseo 插件。每个插件一个目录，各自有 `package.json` 和说明文档。

| 插件 | 用途 |
| --- | --- |
| [personal-workbench](personal-workbench/README.md) | 个人工作台：汇总多台设备的会话、决策上下文、今日 token 与费用、输入框光效 |

## Demo

| Demo | 说明 |
| --- | --- |
| [agent-office-2.5d](demos/agent-office-2.5d/index.html) | Three.js 等距办公室：agent 在工位、会议区、茶水间、休息区之间寻路走动，显示工具调用和待确认气泡；8 个 Q 版代表角色，可在“角色图鉴”里查看。单文件，用任意静态服务器打开即可（依赖 jsDelivr 上的 three@0.170.0） |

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
