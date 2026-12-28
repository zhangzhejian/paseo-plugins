import { mkdir, readFile, writeFile, rename, unlink } from 'node:fs/promises';
import { dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { plan, plansWrite, type Plan } from '../shared/inbox-desk';
import type { z } from 'zod';
export class Plans {
  private queue: Promise<unknown> = Promise.resolve();
  constructor(private file: string) {}
  async read() {
    let data: string;
    try {
      data = await readFile(this.file, 'utf8');
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
    return plan
      .array()
      .parse(JSON.parse(data))
      .filter((p) => p.until > Date.now());
  }
  update(input: z.infer<typeof plansWrite.input>) {
    const work = this.queue.then(async () => {
      const entries = new Map<string, Plan>((await this.read()).map((p) => [p.id, p]));
      for (const id of input.ids) {
        if (input.kind === '恢复') entries.delete(id);
        else entries.set(id, { id, kind: input.kind, until: input.until });
      }
      await mkdir(dirname(this.file), { recursive: true, mode: 0o700 });
      const tmp = this.file + '.' + randomUUID();
      try {
        await writeFile(tmp, JSON.stringify([...entries.values()]), { flag: 'wx', mode: 0o600 });
        await rename(tmp, this.file);
      } finally {
        await unlink(tmp).catch(() => {});
      }
      return true;
    });
    this.queue = work.catch(() => {});
    return work;
  }
}
