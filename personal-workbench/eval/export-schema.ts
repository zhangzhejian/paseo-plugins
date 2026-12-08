import {z} from 'zod';
import {writeFileSync} from 'node:fs';
import {handoffSchema,HANDOFF_CONVENTION,FALLBACK_RULES} from '../shared/handoff';
writeFileSync(process.argv[2]+'/handoff.schema.json',JSON.stringify((({$schema,...rest})=>rest)(z.toJSONSchema(handoffSchema,{io:'input'}) as Record<string,unknown>)));
writeFileSync(process.argv[2]+'/convention.txt',HANDOFF_CONVENTION+'\n\n'+FALLBACK_RULES);
