import { Business } from './business';
import { acceptanceIssue, inboxPrompt, scopeNotice } from './acceptance';
import { project } from '../shared/prod';
import { LaunchForm } from './launch-form';
import { newKey, type LaunchApi } from './launch';
import { useDispatches, type Dispatches } from './dispatch';
import { DispatchStatus } from './dispatch-status';
import type { Made } from './launch';
import { InboxDesk } from './inbox-desk';
import { useRemembered, useRememberedRef } from './page-memory';
import { useEffect, useRef, useState, useMemo } from 'react';
import { View, Text, Pressable, TextInput, AppState } from 'react-native';
import { useRpc, openExternalUrl } from '@getpaseo/plugin/client';
import {
  dueLabel,
  groupItems,
  inboxFinish,
  inboxHistory,
  inboxRead,
  inboxReview,
  sessionItem,
  verdict,
  type Item,
  type Review,
} from '../shared/inbox';
import type { Task } from '../shared/model';
import { sameRequest } from '../shared/names';
import { age } from '../shared/time';
import { HandoffCardView } from './handoff-card';
import type { Source } from './page-status';
import type { PreparedReply, ReplyApi } from './reply-api';
import { ask, headline, plain, projectName } from './task-text';
import { tone, type, type Palette } from './theme';
import { Button, Chip, Notice, Section, type Press } from './ui';
import type { IconName } from './icons';

type Props = {
  p: Palette;
  tasks: Task[];
  /** 来自上次的缓存，正在重新核对，暂时仍按上次的状态显示。 */
  checking: (t: Task) => boolean;
  launch: LaunchApi;
  dispatches: Dispatches;
  openMade: (made: Made) => void;
  reply: ReplyApi;
  open: (t: Task) => void;
  visible: boolean;
  host: string;
  /** 去工作收件箱处理这个会话；不带会话时只打开「在等你」。 */
  inbox: (t?: Task) => void;
};
const row = { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7 } as const;
const date = (value: string | number) => new Date(value).toLocaleString();
const day = (value: string) =>
  new Date(value).toLocaleDateString('zh-CN', { month: 'numeric', day: 'numeric' });
/** 飞书的全天任务以 UTC 零点为截止时间，这种只写日期。 */
const dueText = (value: string) => {
  const d = new Date(value);
  return (
    d.toLocaleDateString('zh-CN', {
      ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }),
      month: 'long',
      day: 'numeric',
    }) +
    (d.getTime() % 86400000
      ? ' ' + d.toLocaleTimeString('zh-CN', { hour12: false, hour: '2-digit', minute: '2-digit' })
      : '')
  );
};
export function InboxView({
  launch,
  dispatches,
  openMade,
  p,
  tasks,
  checking,
  reply,
  open,
  visible,
  host,
  inbox,
}: Props) {
  const read = useRpc(inboxRead),
    finish = useRpc(inboxFinish),
    review = useRpc(inboxReview),
    history = useRpc(inboxHistory);
  type Data = Awaited<ReturnType<typeof read>>;
  const [data, setData] = useRemembered<Data | undefined>('inbox.data', undefined),
    [error, setError] = useRemembered('inbox.error', ''),
    [message, setMessage] = useRemembered('inbox.message', '');
  // 重新打开时先显示上次的清单，核对过一遍之前不能写入。
  const [synced, setSynced] = useState(false);
  const [tick, reload] = useState(0),
    [now, setNow] = useState(new Date()),
    [active, setActive] = useState(AppState.currentState !== 'background');
  const [create, setCreate] = useRemembered('inbox.create', false);
  const [picked, pick] = useRemembered('inbox.picked', { host: '', preset: '' });
  const [batchItems, setBatchItems] = useRemembered<Item[]>('inbox.batchItems', []);
  const [selected, select] = useRemembered<Item | undefined>('inbox.selected', undefined),
    [mode, setMode] = useRemembered('inbox.mode', ''),
    [note, setNote] = useRemembered('inbox.note', ''),
    [result, setResult] = useRemembered<Review['result']>('inbox.result', '待复查');
  const [agentQuery, searchAgent] = useRemembered('inbox.agentQuery', ''),
    [prepared, prepare] = useRemembered<PreparedReply | undefined>('inbox.prepared', undefined),
    [busy, setBusy] = useRemembered('inbox.busy', false);
  const [logs, setLogs] = useRemembered<Review[]>('inbox.logs', []),
    [end, setEnd] = useRemembered('inbox.end', false);
  const loaded = useRef<Data | undefined>(undefined);
  const lock = useRememberedRef('inbox.lock', false),
    force = useRef(false);
  function refresh() {
    force.current = true;
    reload((n) => n + 1);
  }
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);
  // 看过的提示不带到下次打开；切走之后才出的结果留到回来时显示。
  useEffect(() => () => setMessage(''), [setMessage]);
  useEffect(() => {
    if (!visible || !active) return;
    let stopped = false,
      timer: ReturnType<typeof setTimeout>;
    async function sync() {
      let wait = 30000;
      try {
        const requested = force.current;
        force.current = false;
        const page = await read({ offset: 0, force: requested });
        // Poll the first page only while the two source snapshots are unchanged.
        const previous = loaded.current;
        const reuse =
          previous &&
          previous.generation === page.generation &&
          previous.github.at === page.github.at &&
          previous.lark.at === page.lark.at;
        const items = reuse ? previous.items : [...page.items];
        let more = !reuse && page.more;
        while (more && !stopped) {
          const next = await read({ offset: items.length, force: false });
          if (page.generation !== next.generation) {
            wait = 100;
            return;
          }
          items.push(...next.items);
          more = next.more;
        }
        if (!stopped) {
          loaded.current = { ...page, items };
          setData(loaded.current);
          setSynced(true);
          setError('');
          setNow(new Date());
        }
        if (page.github.busy || page.lark.busy) wait = 1800;
      } catch {
        if (!stopped) setError('统一待办连接失败，暂时禁止写入。请刷新重试。');
      } finally {
        if (!stopped) timer = setTimeout(sync, wait);
      }
    }
    void sync();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [read, tick, visible, active]);
  const statusFor = useDispatches(dispatches, tasks);
  const sessions = new Map(tasks.map((t) => [sessionItem(t).id, t]));
  const groups = useMemo(
    () => groupItems([...(data?.items ?? []), ...tasks.map(sessionItem)]),
    [data, tasks],
  );
  const small = { ...type.meta, color: p.muted },
    body = { ...type.body, color: p.ink };
  function chip(label: string, press: () => void, on = false, disabled = false, icon?: IconName) {
    return (
      <Button
        key={label}
        label={label}
        icon={icon}
        kind={on ? 'primary' : 'outline'}
        onPress={press}
        disabled={disabled}
        p={p}
      />
    );
  }
  const quiet = (label: string, press: () => void, disabled = false, trailing?: IconName) => (
    <Button
      key={label}
      label={label}
      trailing={trailing}
      kind="ghost"
      onPress={press}
      disabled={disabled}
      p={p}
    />
  );
  function input(value: string, change: (v: string) => void, placeholder: string, multiline = false) {
    return (
      <TextInput
        value={value}
        onChangeText={change}
        placeholder={placeholder}
        accessibilityLabel={placeholder}
        placeholderTextColor={p.muted}
        multiline={multiline}
        editable={!busy}
        maxLength={placeholder === '派发内容' ? 12000 : multiline ? 1500 : 150}
        style={{
          ...body,
          paddingHorizontal: 11,
          paddingVertical: multiline ? 9 : 5,
          borderRadius: 7,
          borderWidth: 1,
          borderColor: p.strong,
          minHeight: multiline ? 128 : 32,
          textAlignVertical: 'top',
        }}
      />
    );
  }
  function reset() {
    setCreate(false);
    pick({ host: '', preset: '' });
    setBatchItems([]);
    select(undefined);
    setMode('');
    setNote('');
    prepare(undefined);
    searchAgent('');
    setResult('待复查');
    setMessage('');
  }
  async function act(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : '操作失败，请核查原文');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  const [token, setToken] = useRemembered('inbox.token', '');
  function begin(i: Item, m: string, batch: Item[] = []) {
    reset();
    select(i);
    setMode(m);
    if (m === '派发') {
      const id = newKey();
      setToken(id);
      setBatchItems(batch);
      setNote(inboxPrompt(batch.length ? batch : [i], id));
    }
  }
  const revisions = useMemo(() => new Map(data?.items.map((item) => [item.id, item.revision])), [data]);
  function disabled(i: Item) {
    const state = i.source === '飞书' ? data?.lark : data?.github;
    return (
      busy ||
      !synced ||
      !!error ||
      !state ||
      state.busy ||
      !!state.error ||
      revisions.get(i.id) !== i.revision
    );
  }
  function getHistory(offset: number) {
    void act(async () => {
      const entries = await history({ offset });
      setLogs((prev) => (offset ? [...prev, ...entries] : entries));
      setEnd(entries.length < 3);
      setMode('记录');
    });
  }
  function link(url: string) {
    void act(() => openExternalUrl(url));
  }
  /** shown 为空时会话独占整个详情，交接卡直接显示；否则它只是多条来源中的一条。 */
  function sessionCard(t: Task, shown?: string) {
    const title = plain(headline(t)),
      asked = plain(ask(t) || (t.summary === t.reason ? t.reason : ''));
    const from = [
      shown === undefined ? '' : 'Paseo',
      sameRequest(t.title, title) ? '' : t.title,
      t.hostLabel,
      t.stale && !checking(t) ? '旧数据' : age(t.updatedAt),
    ];
    const meta = <Text style={{ ...type.code, color: p.muted }}>{from.filter(Boolean).join(' · ')}</Text>;
    if (shown === undefined)
      return t.handoffFresh && t.handoff ? (
        <>
          <HandoffCardView bare entry={t.handoff} p={p} />
          {meta}
        </>
      ) : (
        <View style={{ gap: 8 }}>
          <Text accessibilityRole="header" selectable style={{ ...type.title, color: p.ink }}>
            {title}
          </Text>
          {!!asked && <Text style={{ ...type.body, color: p.muted }}>{asked}</Text>}
          {meta}
        </View>
      );
    return (
      <View style={{ gap: 7 }}>
        {meta}
        <Text selectable style={{ ...type.row, color: p.ink }}>
          {title}
        </Text>
        {!!asked && <Text style={small}>{asked}</Text>}
        <View style={row}>
          <Button label="在收件箱处理" onPress={() => inbox(t)} disabled={!!t.stale} p={p} small />
          <Button label="打开会话" trailing="open" onPress={() => open(t)} p={p} small />
        </View>
      </View>
    );
  }
  function card(i: Item, shown?: string, project?: string) {
    const session = sessions.get(i.id),
      due = dueLabel(i, now);
    if (session) return sessionCard(session, shown);
    const dispatch = statusFor(i.url);
    const changed = i.source === 'GitHub' ? i.revision : i.created;
    return (
      <View key={i.id} style={{ gap: 7 }}>
        <Text style={{ ...type.code, color: p.muted }}>
          {[
            i.source + (i.source === 'GitHub' ? ' #' + i.id.split('#').pop() : ''),
            i.project.split('/').pop() === project ? '' : i.project,
            ...i.tags,
            changed && Number.isFinite(Date.parse(changed))
              ? (i.source === 'GitHub' ? '更新 ' : '创建 ') + day(changed)
              : '',
          ]
            .filter(Boolean)
            .join(' · ')}
        </Text>
        {/* 界面标题只是去掉了前缀时，不再写一遍原标题。 */}
        {!(shown && i.title.endsWith(shown)) && (
          <Text selectable style={{ ...type.row, color: p.ink }}>
            {i.title}
          </Text>
        )}
        {!!i.due && (
          <Text style={{ ...small, color: due ? tone('blocked', p).text : p.muted }}>
            {due || '截止'} {dueText(i.due)}
          </Text>
        )}
        <DispatchStatus status={dispatch} p={p} open={openMade} />
        <View style={row}>
          <Button label="查看原文" trailing="open" onPress={() => link(i.url)} p={p} small />
          {!selected && (
            <>
              <Button label="记录验收" onPress={() => begin(i, '验收')} disabled={disabled(i)} p={p} small />
              <Button
                label={acceptanceIssue(i) ? '派发执行验收' : '派发给 Agent'}
                onPress={() => begin(i, '派发')}
                disabled={disabled(i) || dispatch?.busy}
                p={p}
                small
              />
              <Button
                label={i.source === '飞书' ? '完成飞书任务' : '关闭 Issue'}
                kind="ghost"
                onPress={() => begin(i, '完成')}
                disabled={disabled(i)}
                p={p}
                small
              />
            </>
          )}
        </View>
      </View>
    );
  }
  const targets = batchItems.length ? batchItems : selected ? [selected] : [];
  const job = { title: '统一待办核查 · ' + targets.length + ' 项', prompt: note, key: token };
  const testUrls = targets.filter(acceptanceIssue).map((item) => item.url);
  const i = selected,
    cancel = quiet('取消', reset, busy);
  const candidates = tasks.filter(
    (t) =>
      (!t.stale || checking(t)) &&
      ['decision', 'action', 'blocked', 'unknown', 'review'].includes(t.bucket) &&
      [t.hostLabel, t.title, t.project].join(' ').toLowerCase().includes(agentQuery.toLowerCase()),
  );
  const syncError = error || data?.lark.error || data?.github.error;
  const sources: Source[] = (['GitHub', '飞书'] as const).map((name) => {
    const state = name === '飞书' ? data?.lark : data?.github,
      waiting = !state || state.busy;
    return {
      key: name,
      label: name,
      level: state?.error ? 'error' : waiting ? 'busy' : 'ok',
      word: state?.error
        ? '不可用'
        : waiting
          ? '同步中'
          : data!.items.filter((x) => x.source === name).length + ' 条',
      note: state?.error || undefined,
    };
  });
  const notice = (!!syncError || !!message) && (
    <View style={{ gap: 6, paddingHorizontal: 12, paddingVertical: 9 }}>
      {!!syncError && (
        <Notice kind="blocked" p={p} alert>
          {syncError}
        </Notice>
      )}
      {!!message && (
        <Notice kind="running" p={p} alert>
          {message}
        </Notice>
      )}
    </View>
  );
  const form =
    mode === '记录' ? (
      <>
        {chip('返回列表', reset, false, busy, 'left')}
        <Section title="验收记录" p={p} gap={0}>
          {!logs.length && <Text style={small}>暂无本机验收记录</Text>}
          {logs.map((r, n) => (
            <View key={n} style={{ gap: 3, paddingVertical: 12, borderTopWidth: 1, borderTopColor: p.line }}>
              <Text style={{ ...type.code, color: p.muted }}>
                {date(r.at)} ·{' '}
                <Text
                  style={{
                    color: tone(
                      r.result === '通过' ? 'accepted' : r.result === '未通过' ? 'blocked' : 'unknown',
                      p,
                    ).text,
                  }}
                >
                  {r.result}
                </Text>
              </Text>
              <Text style={{ ...type.row, color: p.ink }}>{r.title}</Text>
              <Text selectable style={{ ...type.body, color: p.sub }}>
                {r.note}
              </Text>
              <View style={{ marginLeft: -12 }}>{quiet('查看原文', () => link(r.url), false, 'open')}</View>
            </View>
          ))}
          {!end && chip('更多记录', () => getHistory(logs.length), false, busy)}
        </Section>
      </>
    ) : i ? (
      <View style={{ gap: 14 }}>
        <Text accessibilityRole="header" style={{ ...type.title, color: p.ink }}>
          {batchItems.length
            ? (testUrls.length ? '批量派发 · ' : '批量核查 · ') + batchItems.length + ' 条来源记录'
            : {
                验收: '记录验收结论',
                派发: testUrls.length ? '派发执行验收' : '派发只读核查',
                完成: '确认完成',
              }[mode]}
        </Text>
        {!batchItems.length && (
          <View style={{ borderWidth: 1, borderColor: p.line, borderRadius: 8, padding: 12 }}>{card(i)}</View>
        )}
        {synced && disabled(i) && !busy && (
          <Text style={small}>正在同步或原事项已变化，请返回列表核对。</Text>
        )}
        {mode === '完成' ? (
          <>
            <Text style={body}>
              将使用 {host} 上的登录账号
              {i.source === '飞书' ? '完成这条飞书任务' : '以已完成为由关闭这条 GitHub Issue'}
              。其他成员可见，关联事项保持原样。
            </Text>
            <Text selectable style={small}>
              {i.url}
            </Text>
            <View style={row}>
              {chip(
                i.source === '飞书' ? '确认完成飞书任务' : '确认关闭 Issue',
                () =>
                  act(async () => {
                    try {
                      await finish({ id: i.id, revision: i.revision, confirm: true });
                      loaded.current = undefined;
                      setData((prev) => prev && { ...prev, items: prev.items.filter((x) => x.id !== i.id) });
                      reset();
                      setMessage('已完成 · ' + i.title);
                    } finally {
                      reload((n) => n + 1);
                    }
                  }),
                true,
                disabled(i),
              )}
              {cancel}
            </View>
          </>
        ) : mode === '验收' ? (
          <>
            <Text style={small}>仅保存在插件主机，不更改来源状态。</Text>
            <View style={row}>
              {verdict.options.map((v) => (
                <Chip
                  key={v}
                  text={v}
                  active={v === result}
                  disabled={busy}
                  onPress={() => setResult(v)}
                  p={p}
                />
              ))}
            </View>
            {input(note, setNote, '填写验收证据或复查条件', true)}
            <View style={row}>
              {chip(
                '保存验收记录',
                () =>
                  act(async () => {
                    await review({ id: i.id, revision: i.revision, result, note });
                    reset();
                    setMessage('已保存至验收记录');
                  }),
                true,
                disabled(i) || batchItems.some(disabled) || !note.trim() || note.length > 12000,
              )}
              {cancel}
            </View>
          </>
        ) : (
          <>
            <Text style={small}>发送后将使用该 Agent 的权限和额度，请确认目标设备及以下全文。</Text>
            {!!testUrls.length && (
              <Notice kind="decision" p={p}>
                {scopeNotice}
              </Notice>
            )}
            {!!batchItems.length && (
              <View style={row}>
                {chip(
                  '新建会话',
                  () => {
                    prepare(undefined);
                    setCreate(true);
                  },
                  create,
                  busy,
                )}
                {chip('已有会话', () => setCreate(false), !create, busy)}
              </View>
            )}
            {create ? (
              <Text selectable style={body}>
                {note}
              </Text>
            ) : (
              input(note, setNote, '派发内容', true)
            )}
            {!create && note.length > 12000 && (
              <Text style={small}>超过 12000 字，请新建会话或缩小范围。</Text>
            )}
            {create ? (
              <LaunchForm
                p={p}
                launch={launch}
                project={project}
                job={job}
                picked={picked}
                onPick={(change) => pick((old) => ({ ...old, ...change }))}
                pending={!note.trim() || targets.some((item) => disabled(item) || statusFor(item.url)?.busy)}
                start={(site, preset) => {
                  if (
                    dispatches.launch(
                      targets.map((item) => item.url),
                      launch,
                      site,
                      preset,
                      job,
                      testUrls,
                    )
                  )
                    reset();
                }}
              />
            ) : !prepared ? (
              <>
                {input(agentQuery, searchAgent, '搜索会话或设备')}
                {!candidates.length && (
                  <Text style={small}>没有匹配的空闲会话，请清除搜索或先在 Paseo 建立会话。</Text>
                )}
                <View>
                  {candidates.map((t) => (
                    <Pressable
                      key={sessionItem(t).id}
                      accessibilityRole="button"
                      accessibilityLabel={(t.hostLabel || host) + ' · ' + t.title + ' · ' + t.id}
                      disabled={disabled(i)}
                      onPress={() =>
                        act(async () => {
                          const v = await reply.prepare(t);
                          if (v.receipt) throw Error('此轮已有发送记录，请先核对原会话');
                          prepare(v);
                        })
                      }
                      style={({ pressed, hovered }: Press) => ({
                        gap: 1,
                        paddingVertical: 9,
                        paddingHorizontal: 10,
                        borderTopWidth: 1,
                        borderTopColor: p.line,
                        backgroundColor: pressed || hovered ? p.panel : 'transparent',
                        opacity: disabled(i) ? 0.45 : 1,
                      })}
                    >
                      <Text numberOfLines={1} style={{ ...type.row, color: p.ink }}>
                        {t.title}
                      </Text>
                      <Text numberOfLines={1} style={{ ...type.code, color: p.muted }}>
                        {(t.hostLabel || host) + ' · ' + t.id}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </>
            ) : (
              <>
                <Text style={body}>
                  发送至 {prepared.task.hostLabel} · {prepared.task.title} · {prepared.task.id}
                </Text>
                <View style={row}>
                  {chip(
                    '确认发送给 Agent',
                    () => {
                      const keys = targets.map((item) => item.url);
                      if (
                        dispatches.send(
                          keys,
                          reply,
                          prepared,
                          note,
                          testUrls.length ? { token, urls: testUrls } : undefined,
                        )
                      )
                        reset();
                    },
                    true,
                    disabled(i) ||
                      !!statusFor(i.url)?.busy ||
                      batchItems.some((item) => disabled(item) || statusFor(item.url)?.busy) ||
                      !note.trim() ||
                      note.length > 12000,
                  )}
                  {cancel}
                </View>
              </>
            )}
          </>
        )}
        {mode === '派发' && !prepared && chip('取消', reset, false, busy)}
      </View>
    ) : null;
  return (
    <InboxDesk
      p={p}
      business={visible && active ? <Business p={p} tick={tick} /> : null}
      groups={groups}
      now={now}
      busy={busy}
      form={form}
      place={mode === '记录' ? '验收记录' : undefined}
      notice={notice}
      sources={sources}
      syncing={!synced || !data || data.lark.busy || data.github.busy}
      at={data && Math.min(data.lark.at, data.github.at)}
      history={() => getHistory(0)}
      refresh={refresh}
      card={card}
      dispatch={(items, all) => {
        begin(items[0], '派发', items);
        setCreate(!!all);
      }}
      progress={(items) =>
        [...new Set(items.map((item) => item.url))].map((url) => (
          <DispatchStatus key={url} status={statusFor(url)} p={p} />
        ))
      }
      disabled={(item) => {
        const status = statusFor(item.url);
        return disabled(item) || !!status?.busy || !!status?.awaitingSync || status?.state === 'uncertain';
      }}
      session={(i) => sessions.get(i.id)}
      checking={checking}
      open={open}
      inbox={inbox}
    />
  );
}
