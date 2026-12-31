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

# 按钮指令的验证

「收尾归档」「执行验收」「准备下一次发布」发出的是写死的指令，改几个字就可能改变 Agent 的做法。改完先和旧指令比一遍，再发布。

| 指令 | 在哪验证 | 怎么跑 |
|---|---|---|
| 收尾归档 | 真实旧会话的副本，截到点按钮之前 | `python3 eval/replay.py wrapup <会话ID…>`，加 `--ref origin/main` 就是旧指令 |
| 准备发布 | 真实发布会话里，用户不得不开口的那几处 | `python3 eval/replay.py prepare <会话ID> --line <行号>` |
| 执行验收 | Test 环境。同一批验收单先后交给新旧指令真跑，生产入口全部拦掉 | 没有脚本，每次约 20 分钟 |
| 自动归档 | 隔离的 Paseo 里走真实插件：做完的、要决定的、回复里多说一句的 | 规则在 `tests/wrapup-archive.test.ts`，改了 `server/handoff.ts` 再走一遍 |
| 上线以后 | 本机 Paseo 的记录 | `python3 eval/followups.py --list` |

- 会话要挑两种：确实做完的，和还有事没做的。前一种不该多问，后一种应该停下来问。再留几个没用来改措辞的。
- 它说“还有事没做”，要到仓库或线上核实，不能只看卡片写得像不像。
- 副本里的动作都是演练。能看出它停在哪、问什么、怎么交代，看不出真做的时候会不会出错。
- 比验收时，新旧指令要用同一批账号。后跑的那次如果账号正被别的任务占着，因此没测的标准两边都剔除。
- 在 Test 上新建的测试课，开过班就删不掉，只能关班并保持不公开。先用已有的测试课。
- 会话是用另一个 Claude 账号开的，`claude` 会拒绝续接。跳过它，不要替用户加放行参数。
