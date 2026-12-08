#!/usr/bin/env python3
"""Stop hook for Claude Code and Codex: hold the end of a turn until the agent submitted a valid handoff card.

Acts only in sessions where the personal-workbench plugin injected PASEO_HANDOFF_AGENT and
PASEO_HANDOFF_GATE_DIR; every other session passes untouched. The plugin writes
<gate dir>/<agent id>.ok when a card passes validation and removes it when the next turn starts.
Blocks at most once per turn (stop_hook_active), so a stubborn agent can never loop."""
import json, os, re, sys

agent = os.environ.get("PASEO_HANDOFF_AGENT")
gate_dir = os.environ.get("PASEO_HANDOFF_GATE_DIR")
if not agent or not gate_dir:
    sys.exit(0)
try:
    payload = json.load(sys.stdin)
except Exception:
    payload = {}
if os.path.exists(os.path.join(gate_dir, re.sub(r"[^\w.-]", "_", agent) + ".ok")) or payload.get("stop_hook_active"):
    sys.exit(0)
print(json.dumps({"decision": "block", "reason": "本轮还没有提交交接卡。请现在调用 handoff 工具提交本轮交接卡，不要重复正文，也不要开始新的工作；提交成功后直接结束。"}, ensure_ascii=False))
