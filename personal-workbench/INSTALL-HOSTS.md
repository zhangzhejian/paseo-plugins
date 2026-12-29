# 接入 Paseo 已连接 host 的 Token 采集

个人工作台 0.5 在每台设备上独立读取本地日志。仅连接 Paseo 不会自动安装插件；没有采集器的设备会在指挥舱的 Token 区写明「未接入」。不需要安装 Agent 观测台。

在每台来源设备上从 GitHub 安装，不需要先装 npm 依赖：

```sh
paseo plugin install git:zhangzhejian/paseo-plugins:personal-workbench
```

以后更新运行 `paseo plugin update personal-workbench`。如果原来是从本地目录安装的，先运行 `paseo plugin remove personal-workbench`，再执行上面的安装命令。不要删除其 `plugin-data` 数据目录。macOS 桌面版没有 PATH 命令时，使用 `/Applications/Paseo.app/Contents/Resources/bin/paseo`。

在同一个 Paseo 客户端连接这些 host，重新打开「个人工作台 → 工作收件箱 → 指挥舱」。客户端读取 `useHosts()` 的设备列表；各设备的插件实例通过自身官方 RPC 提供摘要，在客户端按主机 ID 汇总。不复制连接凭据、不额外建立远程连接。未接入、离线、读取失败和历史导入中均单独提示。

当前验证：本机真实采集；三台模拟 Paseo host 中两台参与汇总，一台未接入。尚未完成第二台物理设备上的安装和真实跨设备联调。

计数范围：设备上的受支持 Agent 日志，含非 Paseo 发起的会话。单设备日志去重；同一日志复制到不同设备后仍会分别计数。账本保存于该设备 `$PASEO_HOME/plugin-data/personal-workbench/tokens/tokens.json`（默认 `~/.paseo/...`）。汇总页面的离线快照只保留在当前页面内存。
