// Reads a card JSON on stdin; prints [] when valid, otherwise the problems the handoff tool would return.
import {parseHandoff} from '../shared/handoff';
let raw='';process.stdin.on('data',d=>raw+=d).on('end',()=>{const r=parseHandoff(JSON.parse(raw));process.stdout.write(JSON.stringify(r.ok?[]:r.problems));});
