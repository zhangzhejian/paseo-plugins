# 交接卡离线评测

检验一个问题：如果用户回来时看到的是交接卡，而不是 Agent 的原始回复，他还需要追问吗？

数据来自用户本人的历史会话，包含对话原文，只放在本地数据目录（例如 `/tmp/pw-chat-analysis/eval`），不提交。

| 文件 | 来源 |
|---|---|
| `candidates.json` | 按关键词筛出的追问，每条含追问前的会话、追问、Agent 的补充回答 |
| `selected.json` | 人工确认为“对上一条回复的追问”的样本下标 |
| `handoff.schema.json`、`convention.txt` | `tsx eval/export-schema.ts <data-dir>` 从 `shared/handoff.ts` 导出 |

运行：

```sh
python3 eval/run_eval.py <data-dir> --workers 5   # 生成交接卡，再由另一次调用评审
python3 eval/summarize.py <data-dir>
```

生成和评审都用 `claude -p`（默认 `claude-sonnet-5-5`，可用 `EVAL_MODEL` 覆盖），不带工具、设置和 MCP。生成时只给用户消息和 Agent 回复，不含工具输出，所以结果偏保守。

通过线：评审判定 `yes` 的比例 ≥ 80%，人工抽查后确认的事实错误为 0。
