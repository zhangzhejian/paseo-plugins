import {useCallback, useEffect, useMemo, useRef, useState} from "react";
import {Text, View} from "react-native";
import {useRpc, useSubscription, type PluginScreenProps} from "@getpaseo/plugin/client";
import {answerRpc, archiveRpc, changesRpc, shoutRpc, snapshotRpc} from "../shared/rpc";
import {reworksOf, type FactorySession, type LineState, type Snapshot} from "../shared/model";
import {createFactoryScene, type FactoryScene} from "./scene";

const STATE_LABEL: Record<LineState, string> = {running: "干活中", decision: "等你决定", blocked: "卡住了", delivered: "待验收", archived: "已入库"};
const STATE_ORDER: LineState[] = ["decision", "blocked", "delivered", "running", "archived"];
const KIND_LABEL: Record<FactorySession["kind"], string> = {fix: "齿轮 · 修 bug", feat: "家电 · 做功能", research: "望远镜 · 调研", docs: "书 · 写文档", deploy: "火箭 · 部署", refactor: "管道 · 重构"};

const fmtTokens = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}k` : String(n));
function since(iso: string | null, now: number) {
  if (!iso) return "";
  const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000));
  return m < 60 ? `${m} 分钟` : `${Math.floor(m / 60)} 小时 ${m % 60} 分`;
}

export function FactoryScreen(props: PluginScreenProps) {
  if (props.layout.platform !== "web") {
    return <View style={{padding: 24}}><Text>会话工厂需要桌面端或网页端（用到 WebGL）。</Text></View>;
  }
  return <Factory {...props} />;
}

function Factory(props: PluginScreenProps) {
  const fetchSnapshot = useRpc(snapshotRpc), answer = useRpc(answerRpc), shout = useRpc(shoutRpc), archive = useRpc(archiveRpc);
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [error, setError] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<FactoryScene | null>(null);

  // 拉快照：同一时间只发一个请求，期间来的变更合并成下一次。
  const inflight = useRef(false), again = useRef(false);
  const refresh = useCallback(async () => {
    if (inflight.current) { again.current = true; return; }
    inflight.current = true;
    try {
      const next = await fetchSnapshot({});
      setSnap(next); setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      inflight.current = false;
      if (again.current) { again.current = false; void refresh(); }
    }
  }, [fetchSnapshot]);

  const sub = useSubscription(changesRpc, {enabled: true}, () => void refresh());
  useEffect(() => { void refresh(); }, [refresh]);
  // 订阅断开时退回 15 秒轮询。
  useEffect(() => {
    if (sub.status === "live") return;
    const t = setInterval(() => void refresh(), 15000);
    return () => clearInterval(t);
  }, [sub.status, refresh]);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 30000); return () => clearInterval(t); }, []);

  useEffect(() => {
    if (!host.current) return;
    const s = createFactoryScene(host.current, {onSelect: id => setSelected(id)});
    scene.current = s;
    return () => { s.dispose(); scene.current = null; };
  }, []);
  useEffect(() => { if (snap) scene.current?.update(snap); }, [snap]);

  const sessions = snap?.sessions ?? [];
  const current = sessions.find(s => s.id === selected) ?? null;
  const counts = useMemo(() => Object.fromEntries(STATE_ORDER.map(k => [k, sessions.filter(s => s.state === k).length])) as Record<LineState, number>, [sessions]);
  const groups = useMemo(() => {
    const open = sessions.filter(s => s.state !== "archived");
    return (snap?.projects ?? [])
      .map(p => ({...p, items: open.filter(s => s.project === p.key).sort((a, b) => STATE_ORDER.indexOf(a.state) - STATE_ORDER.indexOf(b.state) || b.updatedAt.localeCompare(a.updatedAt))}))
      .filter(g => g.items.length)
      .sort((a, b) => b.items.length - a.items.length);
  }, [snap, sessions]);

  const select = (id: string) => { setSelected(id); scene.current?.focus(id); };

  return (
    <div className="sf-root">
      <style>{CSS}</style>
      <div ref={host} className="sf-stage" />
      <div className="sf-top">
        <div className="sf-title">会话工厂</div>
        <div className="sf-sub">每个会话一条流水线；子 agent 是工人；停线亮红灯 = 等你决定。</div>
        <div className="sf-counts">
          <b className="c-run">{counts.running}</b> 条在开工 · <b className="c-dec">{counts.decision}</b> 条等你决定 · <b className="c-blk">{counts.blocked}</b> 条卡住 · <b className="c-del">{counts.delivered}</b> 件待验收 · 今天入库 <b>{counts.archived}</b> 件
        </div>
        {error ? <div className="sf-warn">读取失败：{error}（显示上一次数据）</div> : snap?.warning ? <div className="sf-warn">{snap.warning}</div> : null}
        {!snap && !error ? <div className="sf-sub">正在读取本机会话…</div> : null}
      </div>
      <div className="sf-panel">
        {groups.length === 0 && snap ? <div className="sf-empty">现在没有开着的会话。</div> : null}
        {groups.map(g => (
          <div key={g.key} className="sf-group">
            <div className="sf-group-h">{g.label}<span>{g.items.length}</span></div>
            {g.items.map(s => (
              <button key={s.id} className={`sf-row ${s.id === selected ? "on" : ""}`} onClick={() => select(s.id)}>
                <i className={`dot s-${s.state}`} />
                <span className="t">{s.title}</span>
                <span className="st">{s.state === "running" ? s.activity || "干活中" : STATE_LABEL[s.state]}</span>
              </button>
            ))}
          </div>
        ))}
      </div>
      {current ? <Card key={current.id} s={current} now={now} onClose={() => setSelected(null)}
        open={props.navigation ? () => props.navigation!.openAgent({agentId: current.id, serverId: props.host.id}) : undefined}
        answer={async (permissionId, behavior, actionId) => { await answer({id: current.id, permissionId, behavior, actionId}); void refresh(); }}
        shout={async text => { await shout({id: current.id, text}); void refresh(); }}
        archive={async () => { await archive({id: current.id}); void refresh(); }} /> : null}
    </div>
  );
}

function Card(p: {s: FactorySession; now: number; onClose(): void; open?: () => void; answer(permissionId: string, behavior: "allow" | "deny", actionId?: string): Promise<void>; shout(text: string): Promise<void>; archive(): Promise<void>}) {
  const {s} = p;
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [confirmArchive, setConfirmArchive] = useState(false);
  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(label); setErr("");
    try { await fn(); } catch (e) { setErr(e instanceof Error ? e.message : String(e)); } finally { setBusy(""); }
  };
  const waited = since(s.waitingSince, p.now);
  return (
    <div className="sf-card">
      <button className="sf-x" onClick={p.onClose} aria-label="关闭">×</button>
      <div className="sf-card-k"><i className={`dot s-${s.state}`} />{STATE_LABEL[s.state]} · {s.projectLabel}</div>
      <div className="sf-card-t">{s.title}</div>
      <div className="sf-card-r">{s.reason}{waited && s.state !== "running" ? `（已等 ${waited}）` : ""}</div>
      {s.state === "running" && s.activity ? <div className="sf-live">▶ {s.activity}</div> : null}
      <div className="sf-stats">
        <span>产品：{KIND_LABEL[s.kind]}</span>
        <span>工人：{s.state === "running" ? `${s.workers} 人在线上` : "已下线"}</span>
        <span>子 agent：{s.subagents}</span>
        <span>返工：{reworksOf(s)} 次</span>
        <span>上下文：{fmtTokens(s.tokens)} token{s.costUsd != null ? ` · $${s.costUsd.toFixed(2)}` : ""}</span>
        <span>{s.provider}{s.model ? ` · ${s.model}` : ""}</span>
      </div>
      {s.permission ? (
        <div className="sf-perm">
          <div className="sf-perm-t">它在等你批准：{s.permission.title}</div>
          <div className="sf-btns">
            {s.permission.actions.map((a, i) => (
              <button key={i} disabled={!!busy} className={a.behavior === "allow" ? "primary" : ""} onClick={() => run(a.label, () => p.answer(s.permission!.id, a.behavior, a.id || undefined))}>{busy === a.label ? "提交中…" : a.label}</button>
            ))}
          </div>
        </div>
      ) : null}
      {s.state !== "archived" ? (
        <div className="sf-shout">
          <textarea placeholder={s.state === "decision" ? "直接回复它的问题，比如：选 A" : "场边喊话：给它补一句提示"} value={text} onChange={e => setText(e.target.value)} rows={2} />
          <button disabled={!text.trim() || !!busy} onClick={() => run("send", async () => { await p.shout(text.trim()); setText(""); })}>{busy === "send" ? "发送中…" : "发送"}</button>
        </div>
      ) : null}
      <div className="sf-btns">
        {p.open ? <button onClick={p.open}>打开会话</button> : null}
        {s.state === "delivered" ? (
          confirmArchive
            ? <button className="danger" disabled={!!busy} onClick={() => run("archive", p.archive)}>{busy === "archive" ? "归档中…" : "确认签收并归档"}</button>
            : <button onClick={() => setConfirmArchive(true)}>签收入库</button>
        ) : null}
      </div>
      {confirmArchive && s.state === "delivered" ? <div className="sf-note">签收会把这个会话在 Paseo 里归档，之后可在归档列表里找回。</div> : null}
      {err ? <div className="sf-warn">{err}</div> : null}
    </div>
  );
}

const CSS = `
.sf-root{position:relative;width:100%;height:100%;min-height:480px;overflow:hidden;background:linear-gradient(#efe6d8,#e3d6c2);font:13px/1.45 -apple-system,BlinkMacSystemFont,"PingFang SC",sans-serif;color:#2b2520}
.sf-stage{position:absolute;inset:0}
.sf-stage canvas{display:block}
.sf-top{position:absolute;left:16px;top:14px;max-width:560px;padding:12px 16px;border-radius:14px;background:rgba(255,250,242,.92);box-shadow:0 6px 24px rgba(60,40,20,.12)}
.sf-title{font-size:18px;font-weight:700}
.sf-sub{color:#7a6a58;margin-top:2px}
.sf-counts{margin-top:6px}
.sf-counts b{font-size:15px}
.c-run{color:#3b8c4a}.c-dec{color:#d64545}.c-blk{color:#c98a12}.c-del{color:#2f7ad1}
.sf-warn{margin-top:6px;color:#b5462b}
.sf-panel{position:absolute;right:14px;top:14px;bottom:14px;width:280px;overflow:auto;padding:10px;border-radius:14px;background:rgba(255,250,242,.92);box-shadow:0 6px 24px rgba(60,40,20,.12)}
.sf-empty{color:#7a6a58;padding:8px}
.sf-group{margin-bottom:10px}
.sf-group-h{display:flex;justify-content:space-between;font-weight:700;padding:4px 6px}
.sf-group-h span{color:#9a8a76;font-weight:400}
.sf-row{display:grid;grid-template-columns:12px 1fr;grid-template-rows:auto auto;column-gap:6px;width:100%;text-align:left;border:0;background:none;padding:6px;border-radius:8px;cursor:pointer;color:inherit;font:inherit}
.sf-row:hover,.sf-row.on{background:rgba(120,90,50,.1)}
.sf-row .dot{grid-row:1/3;margin-top:5px}
.sf-row .t{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sf-row .st{grid-column:2;color:#8a7a66;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dot{display:inline-block;width:9px;height:9px;border-radius:50%;margin-right:6px;background:#999}
.s-running{background:#3b8c4a}.s-decision{background:#d64545}.s-blocked{background:#e0a020}.s-delivered{background:#2f7ad1}.s-archived{background:#9a8a76}
.sf-card{position:absolute;left:16px;bottom:16px;width:400px;max-height:70%;overflow:auto;padding:14px 16px;border-radius:14px;background:#fffaf2;box-shadow:0 10px 32px rgba(60,40,20,.22)}
.sf-x{position:absolute;right:8px;top:6px;border:0;background:none;font-size:20px;cursor:pointer;color:#8a7a66}
.sf-card-k{color:#7a6a58;font-size:12px}
.sf-card-t{font-size:16px;font-weight:700;margin:4px 24px 4px 0;word-break:break-word}
.sf-card-r{color:#4a3f35}
.sf-live{margin-top:6px;padding:6px 8px;border-radius:8px;background:#eef6ee;color:#2f6b3a;font-family:ui-monospace,Menlo,monospace;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sf-stats{display:flex;flex-wrap:wrap;gap:4px 12px;margin-top:8px;color:#6a5a48;font-size:12px}
.sf-perm{margin-top:10px;padding:8px;border-radius:10px;background:#fdecea}
.sf-perm-t{font-weight:600;margin-bottom:6px;word-break:break-word}
.sf-shout{display:flex;gap:6px;margin-top:10px}
.sf-shout textarea{flex:1;resize:vertical;border:1px solid #d9cbb6;border-radius:8px;padding:6px 8px;font:inherit;background:#fff}
.sf-btns{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}
.sf-root button:not(.sf-row):not(.sf-x){border:1px solid #cdbca4;background:#fff;border-radius:8px;padding:5px 12px;cursor:pointer;font:inherit;color:inherit}
.sf-root button.primary{background:#2f7ad1;border-color:#2f7ad1;color:#fff}
.sf-root button.danger{background:#c0392b;border-color:#c0392b;color:#fff}
.sf-root button:disabled{opacity:.5;cursor:default}
.sf-note{margin-top:6px;color:#7a6a58;font-size:12px}
`;
