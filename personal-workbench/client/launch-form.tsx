import { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { Icon } from './icons';
import { LaunchError, type Host, type Job, type LaunchApi, type Made, type Site } from './launch';
import { type, type Palette } from './theme';
import { Button, Chip } from './ui';
const row = { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 } as const;
type Props = {
  p: Palette;
  launch: LaunchApi;
  project: string;
  job: Job;
  pending: boolean;
  /** 页面统一的防重复点击和报错。 */
  act: (fn: () => Promise<void>) => Promise<void>;
  /** 给这次派发换一个 key，重试时不再落到已经失败的那次新建上。 */
  renew: () => void;
  done: (made: Made, text: string) => void;
  open: (made: Made) => void;
};
/** 在项目里新建工作区和会话，把任务作为第一条消息。点确认之前不新建任何东西。 */
export function LaunchForm({ p, launch, project, job, pending, act, renew, done, open }: Props) {
  const [sites, add] = useState<Site[]>([]),
    [reading, read] = useState(true),
    [problem, warn] = useState(''),
    [hostId, onHost] = useState(''),
    [presetId, onPreset] = useState(''),
    [phase, step] = useState(''),
    [halfway, keep] = useState<Made>();
  const muted = { ...type.meta, color: p.muted };
  useEffect(() => {
    let stop = false;
    async function load(host: Host) {
      try {
        const site = await launch.site(host);
        if (!stop && site) add((list) => [...list, site]);
        return !!site;
      } catch (e) {
        if (!stop) warn(host.label + '：' + (e instanceof Error ? e.message : String(e)));
      }
    }
    void (async () => {
      const [first, ...rest] = launch.hosts();
      // 先等当前设备，默认设备不会在点确认前换掉。
      if (first && (await load(first)) && !stop) read(false);
      await Promise.all(rest.map(load));
      if (!stop) read(false);
    })();
    return () => {
      stop = true;
    };
  }, [launch]);
  const site = sites.find((s) => s.host.id === hostId) ?? sites[0],
    preset = site?.presets.find((x) => x.id === presetId) ?? site?.presets[0];
  if (reading) return <Text style={muted}>正在读取项目和 Agent 配置…</Text>;
  if (!site)
    return (
      <Text style={muted}>
        {problem
          ? `读取失败 · ${problem}`
          : `在线设备上没有 ${project} 项目，请先在 Paseo 里添加，或改用已有会话。`}
      </Text>
    );
  const start = () =>
    act(async () => {
      if (!preset) return;
      keep(undefined);
      try {
        done(await launch.start(site, preset, job, step), '已派发到新会话，请在会话里查看结果');
      } catch (e) {
        if (!(e instanceof LaunchError)) throw e;
        if (e.spent) renew();
        if (e.made?.agentId) return done(e.made, e.message);
        keep(e.made);
        throw e;
      } finally {
        step('');
      }
    });
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ height: 21, justifyContent: 'center' }}>
          <Icon name="folder" color={p.muted} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={{ ...type.row, color: p.ink }}>{job.title}</Text>
          <Text style={{ ...type.code, color: p.muted }}>
            {site.host.label} · {project} · 从最新 main 新建工作区
          </Text>
        </View>
      </View>
      {sites.length > 1 && (
        <View style={row}>
          <Text style={muted}>设备</Text>
          {sites.map(({ host }) => (
            <Chip
              key={host.id}
              text={host.label}
              active={host.id === site.host.id}
              disabled={pending}
              onPress={() => onHost(host.id)}
              p={p}
            />
          ))}
        </View>
      )}
      {preset ? (
        <View style={row}>
          <Text style={muted}>Agent 配置</Text>
          {site.presets.map((x) => (
            <Chip
              key={x.id}
              text={x.name}
              active={x.id === preset.id}
              disabled={pending}
              onPress={() => onPreset(x.id)}
              p={p}
            />
          ))}
          <Text style={{ ...type.code, color: p.muted }}>
            {[preset.provider, preset.model, preset.modeId, preset.thinkingOptionId]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      ) : (
        <Text style={muted}>
          这台设备没有可用的 Agent 配置，请在 Paseo 设置里添加一套并选好模型，或改用已有会话。
        </Text>
      )}
      <View style={row}>
        <Button
          label={halfway ? '重试' : '新建会话并派发'}
          kind="primary"
          onPress={start}
          disabled={pending || !preset}
          p={p}
        />
        {halfway && (
          <Button label="打开工作区" trailing="open" onPress={() => open(halfway)} disabled={pending} p={p} />
        )}
        {!!phase && (
          <Text accessibilityLiveRegion="polite" style={{ ...type.body, color: p.sub }}>
            {phase}
          </Text>
        )}
      </View>
    </View>
  );
}
