// The remote reader only returns aggregate fields and navigation identifiers. Never copy transcripts or raw ledger lines.
export const reader = String.raw`
import sys,json,re,datetime as dt,pathlib,sqlite3
today=dt.date.fromisoformat(sys.argv[2])
home=pathlib.Path.home()
days=[str(today-dt.timedelta(days=i)) for i in range(7)]
paseo=home/'.paseo'
agents=paseo/'agents'
db_path=paseo/'paseo.db'
db=None
if db_path.is_file():
    try:db=sqlite3.connect(db_path.as_uri()+'?mode=ro',uri=True,timeout=1)
    except sqlite3.Error:pass
def owner_exists(aid):
    if db is not None:
        try:return db.execute('SELECT 1 FROM agents WHERE id=?',(aid,)).fetchone() is not None
        except sqlite3.Error:pass
    return any(agents.glob('*/'+aid+'.json'))
try:server=(paseo/'server-id').read_text().strip()
except OSError:server=''
def link(row,aid,source):
    if re.fullmatch(r'srv_[A-Za-z0-9_-]{1,80}',server) and re.fullmatch(r'[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}',aid or ''):
        row['session']=dict(agentId=aid,serverId=server,source=source)
def moment(value):
    return dt.datetime.fromisoformat(value.replace('Z','+00:00')).timestamp()
def patrol_records(cwd):
    if db is not None:
        try:
            return db.execute("""SELECT id,created_at,last_activity_at FROM agents
                WHERE cwd=? AND internal=0 AND archived_at IS NULL""",(str(cwd),)).fetchall()
        except sqlite3.Error:pass
    return legacy_records(cwd)
def legacy_records(cwd):
    folder=agents/str(cwd).strip('/').replace('/','-')
    for path in folder.glob('*.json'):
        try:
            d=json.loads(path.read_text())
            if d.get('cwd')!=str(cwd) or path.stem!=d.get('id') or d.get('internal') or d.get('archivedAt'):continue
            yield path.stem,d['createdAt'],d['lastActivityAt']
        except (ValueError,KeyError,OSError,TypeError,AttributeError):continue
def patrol_sessions():
    for aid,created,active in patrol_records(home/'botlearn-course-patrol'):
        try:
            start=moment(created)
            day=str(dt.datetime.fromtimestamp(start,dt.timezone(dt.timedelta(hours=8))).date())
            if day in days:yield day,start,moment(active),aid
        except (ValueError,KeyError,OSError,TypeError,AttributeError):continue
def match_patrol(row,sessions):
    day=row['day']
    root=home/'botlearn-patrol'/day
    for name in ('summary.json','progress.json'):
        path=root/name
        if not path.is_file():continue
        written=path.stat().st_mtime
        matches=[aid for date,start,end,aid in sessions if date==day and start<=written<=end]
        if len(matches)==1:link(row,matches[0],'matched')
        break
def patrol(day):
    root=home/'botlearn-patrol'/day
    path=root/'summary.json'
    if not path.exists():
        if not root.exists():return
        return dict(day=day,state='pending',detail='已有目录，未见最终汇总')
    d=json.loads(path.read_text())
    if d.get('date',day)!=day:raise ValueError()
    tasks=d['tasks']
    passed=sum(t.get('passed') is True for t in tasks)
    stage=(d.get('blocked') or {}).get('stage')
    judge=d.get('judge_complete') is True
    ok=d.get('status')=='completed' and not d.get('blocked') and judge and passed==len(tasks) and passed>0
    reason='虚拟学员停止尝试' if stage=='persona_gave_up' else '巡检受阻' if d.get('blocked') or d.get('status')=='blocked' else '流程未完成' if d.get('status')!='completed' else ''
    if stage=='persona_gave_up' and '真实外部执行证据' in str(d['blocked'].get('detail','')):
        reason='需真实外部操作证据，虚拟学员无法完成'
    failed=next((str(t.get('lesson_title') or t.get('lesson_id') or '')[:42] for t in tasks if t.get('passed') is False),'')
    detail=' · '.join(x for x in [f'{passed}/{len(tasks)} 项通过','评审完成' if judge else '评审未完成',reason,failed] if x)
    return dict(day=day,state='ok' if ok else 'attention',detail=detail)
def reviews():
    root=home/'.paseo'/'maintenance'
    files=list(root.glob('adversarial-review-*/ledger.jsonl'))
    if len(files)!=1:raise ValueError()
    runs={}
    with files[0].open() as f:
        for line in f:
            if not line.strip():continue
            d=json.loads(line)
            rid=d.get('run_id','')
            if not re.fullmatch(r'\d{8}T\d{6}Z',rid):continue
            day=str((dt.datetime.strptime(rid,'%Y%m%dT%H%M%SZ')+dt.timedelta(hours=8)).date())
            if day not in days:continue
            if d['event'] not in ('run_started','run_finished'):continue
            aid=d.get('owner_session')
            session={}
            if isinstance(aid,str) and re.fullmatch('[a-f0-9-]{36}',aid) and owner_exists(aid):
                link(session,aid,'owner')
            if d['event']=='run_started':
                runs[rid]=dict(day=day,state='pending',detail='已有开始记录，未见结束记录',**session)
                continue
            stages=d.get('stages',{})
            detail=' · '.join('无需'+label if stages.get(k)=='not_applicable' else label+{'complete':'完成','partial':'部分完成','blocked':'受阻','failed':'失败','skipped':'跳过'}.get(stages.get(k),'待确认') for k,label in [('review','审查'),('repair','修复'),('acceptance','验收')])
            ok=d.get('status')=='completed' and stages.get('review')=='complete' and all(stages.get(k) in ('complete','not_applicable') for k in ['repair','acceptance'])
            row=dict(day=day,state='ok' if ok else 'attention',detail=detail)
            row.update(session)
            url=d.get('report_url') or ''
            if re.fullmatch(r'https://[a-z0-9-]+\.feishu\.cn/(docx|wiki)/[a-zA-Z0-9]+',url):row['url']=url
            runs[rid]=row
    return [runs[k] for k in sorted(runs,reverse=True)][:14]
if sys.argv[1]=='review':rows=reviews()
else:
    rows=[]
    sessions=list(patrol_sessions())
    for day in days:
        try:row=patrol(day)
        except Exception:row=dict(day=day,state='pending',detail='巡检汇总无法解析')
        if row:
            try:match_patrol(row,sessions)
            except OSError:pass
            rows.append(row)
print(json.dumps(rows))
`;
