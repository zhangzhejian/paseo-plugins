"""点了工作台的按钮以后，用户又说了几句。只读本机 Paseo 数据库，不联网、不调用模型。

python3 eval/followups.py                      汇总：旧指令和新指令各点了几次、平均又说几句
python3 eval/followups.py --since 2027-01-01   只看这天以后的点击（北京时间）
python3 eval/followups.py --list               逐次列出，带上用户后来说的话
"""
import argparse, datetime, json, os, re, sqlite3

CST = datetime.timezone(datetime.timedelta(hours=8))
# 每个按钮：指令的开头（改过措辞的都列上），以及 0.15.0 起的新指令才有的文字。只读核查没改过。
PRESETS = {
    '收尾归档': (('（个人工作台 · 收尾归档）',), '先对账，再清理'),
    '执行验收': (('请只读核查 botlearn-course 生产验收事项', '请执行 botlearn-course 生产验收', '请完成下面这些 botlearn-course 生产验收单'), '能验的全部验完'),
    '准备发布': (('请在 botlearn-ai/botlearn-course 按 main 最新 prod-release 技能准备中国生产发布',), '做到决定单为止'),
    '只读核查': (('以下事项仅做只读核查',), None),
}
# 只回选项：A、1A 2A、1. A 2. B。和 shared/reply-choice.ts 的 onlyPicks 同一个意思。
PICK = re.compile(r'\s*(?:\d\s*[.、:：)]?\s*)?[A-Da-d](?:[\s,，、;；]*(?:\d\s*[.、:：)]?\s*)?[A-Da-d])*\s*[。.]?\s*')


def messages(db):
    """每个会话里用户说的话，按先后排好。系统自动发的以 < 开头，不算。"""
    names = {r['id']: (r['title'] or '', r['archived_at']) for r in db.execute('select id,title,archived_at from agents')}
    talks = {}
    for r in db.execute("""select s.agent_id, r.scope_id, r.seq_start, r.row from timeline_rows r join timeline_scopes s on s.id=r.scope_id
                           where r.item_type='user_message' and r.retired_by is null and s.subagent_id is null order by r.scope_id, r.seq_start"""):
        row = json.loads(r['row'])
        text = row['item'].get('text') or ''.join(
            json.loads(t['text_json']) for t in db.execute('select text_json from timeline_text where scope_id=? and seq_start=? order by seq', (r['scope_id'], r['seq_start'])))
        at = datetime.datetime.fromisoformat(row['timestamp'].replace('Z', '+00:00')).astimezone(CST)
        if not text.lstrip().startswith('<'):
            talks.setdefault(r['agent_id'], []).append((at, text.strip()))
    return names, talks


def button(text):
    """用户引用或转述指令时不算点击，所以只认开头。"""
    return next((name for name, (heads, _) in PRESETS.items() if text.startswith(heads)), None)


def clicks(names, talks):
    for agent, said in talks.items():
        for i, (at, text) in enumerate(said):
            preset = button(text)
            if not preset:
                continue
            after = []
            for _, t in said[i + 1:]:
                if button(t):
                    break
                after.append(t)
            title, archived = names.get(agent, ('', None))
            yield dict(at=at, agent=agent[:8], title=title, preset=preset, new=(PRESETS[preset][1] or '\0') in text, picks=sum(bool(PICK.fullmatch(t)) for t in after),
                       words=[t for t in after if not PICK.fullmatch(t)], archived=bool(archived))


def main():
    p = argparse.ArgumentParser()
    p.add_argument('--db', default='~/.paseo/paseo.db'); p.add_argument('--since'); p.add_argument('--list', action='store_true')
    a = p.parse_args()
    db = sqlite3.connect(f'file:{os.path.expanduser(a.db)}?mode=ro', uri=True); db.row_factory = sqlite3.Row
    found = sorted(clicks(*messages(db)), key=lambda c: c['at'])
    if a.since:
        found = [c for c in found if c['at'].date().isoformat() >= a.since]
    print('按钮\t指令\t点击\t只回选项\t另外说的话\t平均每次又说几句\t最后归档')
    for preset in PRESETS:
        for new in (False, True):
            rows = [c for c in found if c['preset'] == preset and c['new'] == new]
            if rows:
                picks, words = sum(c['picks'] for c in rows), sum(len(c['words']) for c in rows)
                print(preset, '新' if new else '旧', len(rows), picks, words, f'{words / len(rows):.1f}', sum(c['archived'] for c in rows), sep='\t')
    if a.list:
        for c in found:
            print(f"\n{c['at']:%m-%d %H:%M} {c['agent']} {c['preset']} {'新' if c['new'] else '旧'}指令 · {c['title'][:40]} · 只回选项 {c['picks']} 次" + (' · 已归档' if c['archived'] else ''))
            for t in c['words']:
                print('  ·', t.replace('\n', ' ')[:160])


if __name__ == '__main__':
    main()
