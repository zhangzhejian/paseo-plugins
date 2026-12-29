// Registers bin/handoff-gate.py as a Stop hook for Claude Code (~/.claude/settings.json) and Codex (~/.codex/hooks.json).
// Idempotent; keeps existing hooks; writes a .bak-handoff copy before the first change.
// Codex additionally asks you to trust the new hook once: run `codex`, choose "Review hooks", press t.
import {existsSync,readFileSync,writeFileSync,copyFileSync,renameSync} from 'node:fs';
import {homedir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const gate=join(dirname(fileURLToPath(import.meta.url)),'..','bin','handoff-gate.py');
const entry={hooks:[{type:'command',command:gate,timeout:10}]};
function patch(file,init){
 const data=existsSync(file)?JSON.parse(readFileSync(file,'utf8')):init;
 const stop=((data.hooks??={}).Stop??=[]);
 if(stop.some(group=>group.hooks?.some(h=>h.command===gate))){console.log(`already installed: ${file}`);return;}
 if(existsSync(file)&&!existsSync(`${file}.bak-handoff`))copyFileSync(file,`${file}.bak-handoff`);
 stop.push(entry);writeFileSync(`${file}.tmp`,JSON.stringify(data,null,2)+'\n');renameSync(`${file}.tmp`,file);
 console.log(`installed: ${file}`);
}
patch(join(homedir(),'.claude','settings.json'),{});
patch(join(homedir(),'.codex','hooks.json'),{hooks:{}});
