/** 只给 eval/replay.py 用：一个最小的 MCP 服务，handoff 的参数和校验跟插件同一套，收到的卡写进 CARD_FILE。 */
import { appendFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { z } from 'zod';
import { canArchiveAfter, handoffSchema, parseHandoff } from '../shared/handoff';

const { $schema: _, ...inputSchema } = z.toJSONSchema(handoffSchema, { io: 'input' }) as Record<string, unknown>;
const text = (value: string, isError = false) => ({ isError, content: [{ type: 'text', text: value }] });

function answer(method: string, params: any) {
  if (method === 'initialize')
    return {
      protocolVersion: params?.protocolVersion ?? '2025-06-18',
      capabilities: { tools: {} },
      serverInfo: { name: 'paseo', version: '1' },
    };
  if (method === 'tools/list')
    return { tools: [{ name: 'handoff', description: '每一轮结束前调用一次，提交给用户看的结构化交接卡。', inputSchema }] };
  if (method !== 'tools/call') return {};
  const result = parseHandoff(params?.arguments);
  if (!result.ok) return text(`交接卡没有通过校验，请修改后重新调用：\n- ${result.problems.join('\n- ')}`, true);
  appendFileSync(
    process.env.CARD_FILE!,
    JSON.stringify({ archive: canArchiveAfter(result.card), card: result.card }) + '\n',
  );
  return text('交接卡已记录。');
}

createInterface({ input: process.stdin }).on('line', (line) => {
  const { id, method, params } = JSON.parse(line);
  if (id !== undefined) process.stdout.write(JSON.stringify({ jsonrpc: '2.0', id, result: answer(method, params) }) + '\n');
});
