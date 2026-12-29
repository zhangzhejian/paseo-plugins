"""Offline eval: would a handoff card have answered the user's follow-up in advance?

Usage: python3 eval/run_eval.py <data-dir> [--only i,j,...] [--workers N]
<data-dir> holds candidates.json, selected.json, handoff.schema.json, convention.txt
(see eval/README.md). Results go to <data-dir>/results/<id>.json; transcripts never leave <data-dir>.
"""
import json, os, subprocess, sys, concurrent.futures as cf

D = sys.argv[1]
args = sys.argv[2:]
only = set(args[args.index("--only") + 1].split(",")) if "--only" in args else None
workers = int(args[args.index("--workers") + 1]) if "--workers" in args else 4
split = args[args.index("--split") + 1] if "--split" in args else "all"  # dev = first 30 selected, test = the rest
tag = args[args.index("--tag") + 1] if "--tag" in args else "run"
HERE = os.path.dirname(os.path.abspath(__file__))
MODEL = os.environ.get("EVAL_MODEL", "claude-sonnet-5-5")
OUT = os.path.join(D, "results", tag)
os.makedirs(OUT, exist_ok=True)

cands = json.load(open(os.path.join(D, "candidates.json")))
selected = json.load(open(os.path.join(D, "selected.json")))
def loosen(node):  # length caps are enforced by validate.ts + retry, like the real tool, not by the CLI
    if isinstance(node, dict):
        return {k: loosen(v) for k, v in node.items() if k not in ("maxLength", "maxItems")}
    return [loosen(v) for v in node] if isinstance(node, list) else node
schema = json.dumps(loosen(json.load(open(os.path.join(D, "handoff.schema.json")))))
baseline = "--baseline" in args  # judge the agent's original last reply instead of a generated card
convention = open(os.path.join(D, "convention.txt")).read()

JUDGE_SCHEMA = json.dumps({
    "type": "object",
    "properties": {
        "answered": {"type": "string", "enum": ["yes", "partial", "no"]},
        "needed": {"type": "string", "description": "用户追问时真正缺的信息，一两句话"},
        "missing": {"type": "string", "description": "卡片缺了什么；answered=yes 时写空字符串"},
        "unsupported": {"type": "array", "items": {"type": "string"}, "description": "卡片里在会话中找不到依据的说法"},
        "available": {"type": "boolean", "description": "回答追问所需的关键信息，是否在追问前的会话记录里出现过（不算参照答案）"},
    },
    "required": ["answered", "needed", "missing", "unsupported", "available"],
})


def claude(prompt: str, system: str, json_schema: str, text_mode: bool = False) -> dict:
    cmd = ["claude", "-p", "--model", MODEL, "--output-format", "json", "--no-session-persistence",
           "--tools", "", "--setting-sources", "", "--strict-mcp-config", "--disable-slash-commands"]
    if text_mode:  # same path as the production fallback: JSON in plain text, then extracted
        cmd += ["--system-prompt", system + "\n\n只输出一个 JSON 对象，不要输出其他文字。字符串里的英文双引号必须转义。JSON Schema：\n" + json_schema]
    else:
        cmd += ["--system-prompt", system, "--json-schema", json_schema]
    r = subprocess.run(cmd, input=prompt, capture_output=True, text=True, timeout=600)
    try:
        out = json.loads(r.stdout)
    except json.JSONDecodeError:
        raise RuntimeError(f"exit={r.returncode} stdout={r.stdout[:300]!r} stderr={r.stderr[:300]!r}")
    if text_mode and not out.get("is_error"):
        text = out.get("result") or ""
        a, b = text.find("{"), text.rfind("}")
        try:
            return {"data": json.loads(text[a:b + 1]), "cost": out.get("total_cost_usd", 0), "mode": "text"}
        except json.JSONDecodeError:
            raise RuntimeError("text-mode JSON parse failed: " + text[:300])
    if out.get("is_error") or "structured_output" not in out:
        raise RuntimeError(json.dumps({k: out.get(k) for k in ("subtype", "is_error", "num_turns", "stop_reason", "result", "errors")}, ensure_ascii=False)[:600])
    return {"data": out["structured_output"], "cost": out.get("total_cost_usd", 0)}


GEN_SYSTEM = ("你是刚完成这一轮工作的 Agent。下面是会话记录（用户消息和你的回复，不含工具输出）。"
              "按交接约定，为最后一轮写交接卡，只输出交接卡 JSON。只能使用会话记录里有依据的信息。\n\n" + convention)
JUDGE_SYSTEM = ("你是严格的评审。用户派任务后离开，回来读 Agent 的最后一条回复时看不懂或不知道该做什么，于是追问。"
                "现在评估：如果用户回来时看到的是一张交接卡，他还会问出同一个问题吗？\n"
                "判断规则：\n"
                "- 先从追问里提炼用户真正想知道的核心（例如某个词具体指什么、结论是什么、要我做什么、为什么要我做）。\n"
                "- 参照答案是 Agent 被追问后的补充回答，只用来帮你理解用户缺什么。其中 Agent 追问后才新查到的内容、"
                "以及执行细节（具体命令、文件内的字段名等）不要求卡片包含，除非用户不知道它就无法理解或行动。\n"
                "- answered=yes：读卡后不会再问这个问题（核心已答清）；partial：核心答了但缺一个理解或行动必需的关键点，用户很可能追问；no：核心没答。\n"
                "- unsupported：卡片中与会话记录矛盾、或在会话记录里找不到依据的具体事实（数字、时长、日期、状态、结论）。措辞改写、合理概括、标明了“估算”“推断”并给出依据的说法不算。"
                "卡片把会话里有出处的说法标成 verified=false 也不算。\n"
                "- available：只看追问前的会话记录，回答这个追问所需的关键信息是否已经出现过。只出现在参照答案里的信息算 false。")


def run(item):
    path = os.path.join(OUT, item["id"] + ".json")
    if os.path.exists(path):
        return json.load(open(path))
    if baseline:
        reply = item["transcript"].rsplit("【Agent】", 1)[-1]
        judge = claude("【追问前的会话记录】\n" + item["transcript"] + "\n\n【交接卡】\n" + reply +
                       "\n\n【用户当时的追问】\n" + item["followup"] + "\n\n【参照答案：Agent 被追问后的补充回答】\n" + item["answer"],
                       JUDGE_SYSTEM, JUDGE_SCHEMA)
        res = {"id": item["id"], "title": item["title"], "cats": item["cats"], "followup": item["followup"][:300],
               "card": {"status": "baseline"}, "judge": judge["data"], "cost": judge["cost"]}
        json.dump(res, open(path, "w"), ensure_ascii=False, indent=1)
        return res
    prompt = "会话记录：\n\n" + item["transcript"]
    cost = 0; tries = 0
    while True:  # mirror the handoff tool: invalid cards come back with the problems, at most twice
        try:
            gen = claude(prompt, GEN_SYSTEM, schema)
        except RuntimeError as e:
            if "error_max_structured_output_retries" not in str(e): raise
            gen = claude(prompt, GEN_SYSTEM, schema, text_mode=True)
        cost += gen["cost"]; card = gen["data"]; tries += 1
        v = subprocess.run([os.path.join(HERE, "..", "node_modules", ".bin", "tsx"), os.path.join(HERE, "validate.ts")],
                           input=json.dumps(card), capture_output=True, text=True)
        problems = json.loads(v.stdout or '["validator failed"]')
        if not problems or tries >= 3: break
        prompt += "\n\n你上次提交的交接卡没有通过校验，请修改后重新输出：\n- " + "\n- ".join(problems) + "\n上次的卡片：\n" + json.dumps(card, ensure_ascii=False)
    judge = claude(
        "【追问前的会话记录】\n" + item["transcript"] +
        "\n\n【交接卡】\n" + json.dumps(card, ensure_ascii=False, indent=1) +
        "\n\n【用户当时的追问】\n" + item["followup"] +
        "\n\n【参照答案：Agent 被追问后的补充回答】\n" + item["answer"],
        JUDGE_SYSTEM, JUDGE_SCHEMA)
    res = {"id": item["id"], "title": item["title"], "cats": item["cats"], "followup": item["followup"][:300],
           "card": card, "tries": tries, "invalid": problems, "judge": judge["data"], "cost": cost + judge["cost"]}
    json.dump(res, open(path, "w"), ensure_ascii=False, indent=1)
    return res


pick = {"all": selected, "dev": selected[:30], "test": selected[30:]}[split]
todo = [c for k, c in enumerate(cands) if k in pick and (only is None or str(k) in only)]
done = fails = 0
with cf.ThreadPoolExecutor(workers) as ex:
    futs = {ex.submit(run, it): it["id"] for it in todo}
    for f in cf.as_completed(futs):
        try:
            r = f.result(); done += 1
            print(f"[{done}/{len(todo)}] {r['id']} {r['judge']['answered']} unsupported={len(r['judge']['unsupported'])}", flush=True)
        except Exception as e:
            fails += 1
            print(f"FAIL {futs[f]}: {e}", flush=True)
print("done", done, "fail", fails)
