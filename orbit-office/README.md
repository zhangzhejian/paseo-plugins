# 3D 办公室

在 Paseo 左侧栏点「3D 办公室」，把当前主机的会话放到六人办公室里。场景和三维渲染库内置，无需另起网页服务。

## 使用

- **全景**。拖动旋转，滚轮缩放。点工位或按数字 1 到 6 查看最近回复，点「查看原对话」进入 Paseo 自带的对话界面。
- **漫游**。用 W A S D 移动，拖动转头。靠近工位后按 E 查看，按 F 准备输入。表扬和玩具锤只触发动画。
- **会议**。在同一房间逐个邀请成员，再点「会议」或按 M 入座。没有单独邀请时默认全员参会。「查看汇报」并列显示已有回复，不会向成员派发任务或共享会话内容。
- **目录**。按 G 搜索会话或筛选项目。按 Esc 返回。右上角可切换虚构数据演示。
- **发送**。快捷问题只填写输入框。确认接收人和内容后才发送，运行中的任务会排队，空闲会话可能立即执行。沿用原权限并可能产生模型费用。投递结果未知时先核对原对话，避免重复执行。

办公室只列出当前主机可见、未归档的前台会话，可包含已关闭的会话。工位和会议预览截取最近一条助手回复的前 800 个字符，可能含私人内容。投屏请切换演示。移动客户端提供会话列表，完整三维场景需要支持 WebGL 2 的桌面端或网页端。

## 安装与开发

需要 Paseo 0.22.4 或更高版本。开发使用 Node.js 22.23.4。插件受主机信任，请先检查源码。

在仓库根目录执行以下命令。

```sh
cd orbit-office
npm ci
npm run build:plugin
npm test
paseo plugin install "$PWD"
paseo plugin ls orbit-office
```

已经从当前目录安装时，重新构建后用 `paseo plugin reload orbit-office` 更新。若安装来源指向其他目录，先核对 `paseo plugin ls orbit-office` 的来源。

- `index.client.tsx` 注册侧栏和页面。
- `client/office.tsx`、`client/agents.ts` 和 `client/web.ts` 负责宿主界面、会话读取和隔离的场景通信。
- `scene/` 包含可编辑的场景、角色、界面与交互源码。修改后运行 `npm run build:plugin`，同步更新 `client/scene.ts`。这个文件是打包产物，无需手改。
- `npm test` 使用模拟会话，不会给真实智能体发指令。
- 渲染库 Three.js 的许可见 [THREE-LICENSE.txt](THREE-LICENSE.txt)。
