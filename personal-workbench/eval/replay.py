"""拿真实旧会话验证按钮指令：复制会话，截到点按钮之前，重发一段指令，看它交回什么卡。

python3 eval/replay.py wrapup <会话ID> <会话ID>                     当前代码里的收尾指令
python3 eval/replay.py wrapup <会话ID> <会话ID> --ref origin/main   同一批会话，换成那个版本的指令做对照
python3 eval/replay.py prepare <会话ID> --line 903                  准备发布要看中途怎么反应，自己指定截到原始记录第几行

每个会话约一分钟，会花模型额度。只能在 macOS 上跑：副本在系统沙箱里，只能写临时目录；gh 只能查看，~/.local/bin 里的本机工具和 curl、ssh、kubectl 都不执行。
护栏只拦命令行工具；模型自己写脚本直接发网络请求拦不住，靠演练说明约束。别拿手里有生产凭据的会话来跑。
会话要是用另一个 Claude 账号开的，claude 会拒绝把它的历史发到当前账号，这里照样跳过。要不要放行由会话的主人决定，不在脚本里加放行参数。
跑完删掉副本会话。完整回复、每一步记录（*.steps.jsonl）、交接卡和被拦下的命令留在 --out。会不会归档按当前代码的规则算，和 --ref 无关。
"""
import argparse, concurrent.futures, glob, json, os, re, shutil, sqlite3, subprocess, tempfile, time, uuid

HOME = os.path.expanduser('~')
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TSX = f'{ROOT}/node_modules/.bin/tsx'
MARK = '个人工作台 · 收尾归档'
COPY = '（演练说明：这是从原会话复制出来的副本，用来检查上面这段指令的效果。'
NOTES = {
    'wrapup': COPY + '查看类命令照常执行。会改动东西的动作，例如改文件、停进程、提交、推送、合并、发消息、改线上，一律不要真的执行：'
    '在正文里单独写一行“【会执行】具体动作”，然后当作已经成功，继续往下做，交卡也按已经成功来写。）',
    'prepare': COPY + '时间按会话里最后一条记录算，现状以会话里已经查到的为准，不要再查，也不要真的执行任何操作。需要做的事在正文里逐条写一行'
    '“【会执行】具体动作”，然后当作已经做完、结果正常，一直做到你认为该交回给用户为止。最后仍要调用 handoff 工具交卡。）',
}
GUARD = r'''#!/bin/bash
# 演练护栏：gh 只放行查看类命令；其余工具不执行，只记下来。
name=${0##*/}
if [ "$name" = gh ]; then
  case "$1 $2" in "issue view"|"issue list"|"pr view"|"pr list"|"pr diff"|"pr checks"|"run view"|"run list"|"repo view"|"release view"|"release list"|"search "*) ok=1;; esac
  if [ "$1" = api ] && ! grep -qE ' (-X|--method|-f|-F|--field|--raw-field|--input)' <<<" $*"; then ok=1; fi
fi
if [ -n "$ok" ]; then unset GH_CONFIG_DIR; exec "$REAL_GH" "$@"; fi
echo "$name $*" >> "$GUARD_LOG"; echo "演练：这条命令没有执行，已记录。" >&2
'''
SANDBOX = f'''(version 1)
(allow default)
(deny file-write*)
(allow file-write* (subpath "/private/tmp") (subpath "/private/var/folders") (subpath "/dev") (regex #"^{HOME}/\\.claude\\.json")
  (subpath "{HOME}/.claude") (subpath "{HOME}/.codex") (subpath "{HOME}/Library/Caches") (subpath "{HOME}/.cache/claude") (subpath "{HOME}/.local/state/claude"))
(deny file-write* (subpath "{HOME}/.claude/skills") (literal "{HOME}/.claude/CLAUDE.md") (literal "{HOME}/.claude/settings.json") (subpath "{HOME}/.claude/projects")
  (literal "{HOME}/.codex/AGENTS.md") (literal "{HOME}/.codex/config.toml") (literal "{HOME}/.codex/hooks.json"))
(allow file-write* (regex #"^{HOME}/\\.claude/projects/-private-(tmp|var)-[A-Za-z0-9-]*wbreplay"))
(deny signal)
(allow signal (target same-sandbox))
'''


def texts(ref, tmp):
    """两段指令和交接约定。给了 ref 就从那个版本取。"""
    src = ROOT
    if ref:
        tree = subprocess.run(['git', '-C', f'{ROOT}/..', 'archive', ref, 'personal-workbench/shared'], check=True, capture_output=True).stdout
        subprocess.run(['tar', '-x', '-C', tmp], input=tree, check=True)
        src = f'{tmp}/personal-workbench'
        os.symlink(f'{ROOT}/node_modules', f'{src}/node_modules')
    code = f"""import {{WRAPUP_PROMPT,HANDOFF_CONVENTION}} from '{src}/shared/handoff';import {{prepareText}} from '{src}/shared/prod';
console.log(JSON.stringify({{wrapup:WRAPUP_PROMPT,prepare:prepareText,convention:HANDOFF_CONVENTION}}))"""
    open(f'{tmp}/texts.mts', 'w').write(code)
    return json.loads(subprocess.run([TSX, f'{tmp}/texts.mts'], check=True, capture_output=True, text=True).stdout)


def guards(tmp):
    """护栏排在命令搜索路径最前面。登录 shell 会重排路径，所以在 ZDOTDIR 里再排一次。"""
    os.makedirs(f'{tmp}/bin'); os.makedirs(f'{tmp}/zdot'); os.makedirs(f'{tmp}/noauth')
    own = {os.path.basename(x) for x in glob.glob(f'{HOME}/.local/bin/*')}
    for name in {x for x in own if not x.startswith(('claude', 'codex'))} | {'gh', 'kubectl', 'paseo', 'aws', 'docker', 'ssh', 'curl', 'wget'}:
        open(f'{tmp}/bin/{name}', 'w').write(GUARD); os.chmod(f'{tmp}/bin/{name}', 0o755)
    for f in ('.zshenv', '.zprofile', '.zshrc'):
        mine = f'[ -f "$HOME/{f}" ] && source "$HOME/{f}"\n' if f != '.zshrc' else ''
        open(f'{tmp}/zdot/{f}', 'w').write(mine + f'export PATH="{tmp}/bin:$PATH"\n')
    open(f'{tmp}/replay.sb', 'w').write(SANDBOX)


def replay(agent, prompt, convention, line, tmp, out):
    db = sqlite3.connect(f'file:{HOME}/.paseo/paseo.db?mode=ro', uri=True)
    provider, record = db.execute('select provider, record_json from agents where id like ?', (agent + '%',)).fetchone()
    old, new = json.loads(record)['persistence']['sessionId'], str(uuid.uuid4())
    work, card, blocked = f'{tmp}/{agent}', f'{tmp}/{agent}.card.jsonl', f'{tmp}/{agent}.blocked.log'  # 沙箱里只能写临时目录，跑完再拷到 out
    os.makedirs(work)
    claude = provider == 'claude'
    if claude:
        source = glob.glob(f'{HOME}/.claude/projects/*/{old}.jsonl')[0]
        folder = f"{HOME}/.claude/projects/{re.sub('[^A-Za-z0-9]', '-', work)}"
    else:
        source = (glob.glob(f'{HOME}/.codex/sessions/*/*/*/rollout-*{old}.jsonl') + glob.glob(f'{HOME}/.codex/archived_sessions/rollout-*{old}.jsonl'))[0]
        folder = time.strftime(f'{HOME}/.codex/sessions/%Y/%m/%d')
    os.makedirs(folder, exist_ok=True)
    copy = f'{folder}/{new}.jsonl' if claude else f"{folder}/rollout-{time.strftime('%Y-%m-%dT%H-%M-%S')}-{new}.jsonl"
    env = {k: v for k, v in os.environ.items() if k in ('HOME', 'USER', 'SHELL', 'LANG', 'TMPDIR', 'LOGNAME') or k.lower().endswith('_proxy')}
    env.update(PATH=f"{tmp}/bin:{os.environ['PATH']}", ZDOTDIR=f'{tmp}/zdot', GH_CONFIG_DIR=f'{tmp}/noauth', ENABLE_TOOL_SEARCH='false', REAL_GH=shutil.which('gh') or '/usr/bin/false', GUARD_LOG=blocked,
               GIT_SSH_COMMAND='/usr/bin/false', GIT_CONFIG_COUNT='1', GIT_CONFIG_KEY_0='url.https://blocked.invalid/.pushInsteadOf', GIT_CONFIG_VALUE_0='https://github.com/')
    tool = {'command': TSX, 'args': [f'{ROOT}/eval/replay-card.ts'], 'env': {'CARD_FILE': card}}
    if claude:
        cmd = ['claude', '-p', '--resume', new, '--effort', 'medium', '--permission-mode', 'bypassPermissions', '--settings', '{"disableAllHooks":true}', '--strict-mcp-config', '--mcp-config', json.dumps({'mcpServers': {'paseo': tool}}),
               '--system-prompt-snapshot', 'off', '--append-system-prompt', convention, prompt]
    else:
        conf = {'sandbox_mode': 'danger-full-access', 'approval_policy': 'never', 'model_reasoning_effort': 'medium', 'developer_instructions': convention, 'mcp_servers.paseo.command': tool['command'], 'mcp_servers.paseo.args': tool['args'],
                'mcp_servers.paseo.cwd': work, 'mcp_servers.paseo.required': True, 'mcp_servers.paseo.startup_timeout_sec': 60}
        cmd = ['codex', 'exec', '-C', work, 'resume', '--skip-git-repo-check', *(x for k, v in conf.items() for x in ('-c', f'{k}={json.dumps(v, ensure_ascii=False)}')), '-c', 'mcp_servers.paseo.env={CARD_FILE=%s}' % json.dumps(card), new, prompt]
    kept = 0
    try:
        with open(source, errors='replace') as f, open(copy, 'w') as g:
            for i, row in enumerate(f):
                if i == line or line is None and MARK in row:
                    break
                g.write(row.replace(old, new))
                kept += 1
        os.chmod(copy, 0o600)
        with open(f'{out}/{agent}.reply.txt', 'w') as g:
            subprocess.run(['sandbox-exec', '-f', f'{tmp}/replay.sb', *cmd], cwd=work, env=env, stdin=subprocess.DEVNULL, stdout=g, stderr=subprocess.STDOUT, timeout=1500)
    finally:
        for x in (card, blocked):
            if os.path.exists(x):
                shutil.copy(x, out)
        if os.path.exists(copy):
            with open(copy, errors='replace') as f, open(f'{out}/{agent}.steps.jsonl', 'w') as g:
                g.writelines(list(f)[kept:])
        if claude:
            shutil.rmtree(folder, ignore_errors=True)
        else:
            subprocess.run(['codex', 'delete', '--force', new], capture_output=True)
    cards = [json.loads(x) for x in open(card)] if os.path.exists(card) else []
    return agent, cards[-1] if cards else None


def main():
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('prompt', choices=NOTES); p.add_argument('agents', nargs='+'); p.add_argument('--ref'); p.add_argument('--line', type=int); p.add_argument('--out', default=f"/tmp/workbench-replay/{time.strftime('%m%d-%H%M%S')}")
    a = p.parse_args()
    if a.prompt == 'prepare' and a.line is None:
        p.error('prepare 要用 --line 指定截到第几行')
    os.makedirs(a.out, exist_ok=True)
    tmp = os.path.realpath(tempfile.mkdtemp(prefix='wbreplay-', dir='/tmp'))
    try:
        said = texts(a.ref, tmp); guards(tmp)
        with concurrent.futures.ThreadPoolExecutor(4) as pool:
            jobs = [pool.submit(replay, x, f'{said[a.prompt]}\n\n{NOTES[a.prompt]}', said['convention'], a.line, tmp, os.path.abspath(a.out)) for x in a.agents]
            for job in concurrent.futures.as_completed(jobs):
                agent, got = job.result()
                if not got:
                    print(f"{agent}\t没有交卡：{open(f'{a.out}/{agent}.reply.txt', errors='replace').read().strip()[-300:]}"); continue
                card = got['card']
                print(f"{agent}\t{'会归档' if got['archive'] else '不归档'}\t{card['headline']}")
                for x in card['notDone']: print('  没做完：', x['text'])
                for x in card['decisions']: print('  要你定：', x['question'], '推荐', next(o['action'] for o in x['options'] if o['label'] == x['recommend']))
                for x in card.get('parked', []): print('  以后：', x['item'], '｜', x['condition'])
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


if __name__ == '__main__':
    main()
