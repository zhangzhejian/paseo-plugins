import {z} from 'zod';

/** Handoff card: what an agent hands back to a user who was not watching the session. */
const text=(max:number)=>z.string().trim().min(1).max(max);
export const handoffStatuses=['decide','act','progress','blocked','delivered','discussion'] as const;
export const handoffSchema=z.object({
 status:z.enum(handoffStatuses).describe('decide=要用户定；act=要用户亲手操作；progress=还在跑；blocked=卡住且无法自行恢复；delivered=约定范围已完成；discussion=讨论，没有待办'),
 headline:text(60).describe('一句话结果，不看会话也能懂，中文为主'),
 attention:z.object({
  impact:z.enum(['critical','normal']).describe('critical 仅用于正在发生且影响重大的事件，如生产中断、真实资金或数据损失'),
  reason:text(120).describe('当前影响谁、等待会造成什么后果'),
  dueBy:z.iso.datetime({offset:true}).optional().describe('已知最晚决策或操作时间，ISO 时间含时区。没有明确时限就省略'),
 }).optional().describe('有重大影响或明确决策时限才填写。用于排序，不授予权限'),
 request:text(200).describe('用户这一轮要的是什么，用用户自己的说法复述'),
 done:z.array(z.object({text:text(160),verified:z.boolean().describe('true=有命令、链接、文件等证据；false=只是自述或推测'),evidence:z.string().trim().max(200).optional().describe('verified=true 时必填')})).max(8),
 notDone:z.array(z.object({text:text(160),why:text(160)})).max(8).describe('没做的事和原因；没有就传 []'),
 decisions:z.array(z.object({
  question:text(80).describe('要用户定的问题，用白话'),
  context:text(400).describe('做这个决定需要知道的背景：会改什么、不改什么，术语要解释'),
  options:z.array(z.object({label:z.string().trim().regex(/^[A-D]$/),action:text(120),cost:text(120).describe('选它要付出什么'),risk:text(120).describe('选它或不选它的风险')})).min(2).max(4),
  recommend:z.string().trim().regex(/^[A-D]$/),
  reason:text(200),
  ifNoReply:text(120).describe('用户不回复时你会怎么做'),
 })).max(6),
 actions:z.array(z.object({step:text(200),whyYou:text(160).describe('为什么必须由用户本人做，Agent 自己为什么做不了')})).max(4),
 parked:z.array(z.object({item:text(160),condition:text(160).describe('满足什么条件后再处理'),reviewBy:z.string().trim().max(10).optional().describe('YYYY-MM-DD')})).max(6).default([]),
 terms:z.array(z.object({term:text(40),meaning:text(160)})).max(6).default([]).describe('卡片里出现、用户可能不懂的内部用语'),
 nextUpdateBy:z.string().trim().max(40).optional().describe('status=progress 时必填：最晚什么时候再汇报，ISO 时间；补写交接卡且会话里没有约定时间时填“未约定”'),
 carryOver:z.array(z.string().trim().max(20)).max(10).default([]),
});
export type Handoff=z.infer<typeof handoffSchema>;
export const handoffEntrySchema=z.object({agentId:z.string(),turnId:z.string().nullable(),at:z.string(),source:z.enum(['tool','fork']),provider:z.string(),card:handoffSchema});
export type HandoffEntry=z.infer<typeof handoffEntrySchema>;

const cjk=(s:string)=>(s.match(/[一-鿿]/g)??[]).length;
const latin=(s:string)=>(s.match(/[A-Za-z]+/g)??[]).length;
/** Business rules the schema cannot express. Each message tells the agent how to fix the card. */
export function handoffProblems(card:Handoff):string[]{
 const p:string[]=[];
 if(card.status==='delivered'&&card.decisions.length)p.push('有待决定事项时 status 不能是 delivered，请改为 decide。');
 if(card.status==='delivered'&&card.actions.length)p.push('有要用户操作的事时 status 不能是 delivered，请改为 act。');
 if(card.status==='decide'&&!card.decisions.length)p.push('status=decide 时 decisions 至少 1 条。');
 if(card.status==='act'&&!card.actions.length)p.push('status=act 时 actions 至少 1 条。');
 if(card.status==='progress'&&!card.nextUpdateBy)p.push('status=progress 时必须填 nextUpdateBy。');
 if(card.status==='blocked'&&!card.notDone.length&&!card.actions.length)p.push('status=blocked 时要在 notDone 写清卡在哪里，或在 actions 写清需要用户做什么。');
 card.done.forEach((d,i)=>{if(d.verified&&!d.evidence)p.push(`done[${i}] 标了 verified=true，但没有 evidence。没有证据就改成 false。`);});
 card.decisions.forEach((d,i)=>{
  const labels=d.options.map(o=>o.label);
  if(new Set(labels).size!==labels.length)p.push(`decisions[${i}] 的选项标签重复。`);
  if(!labels.includes(d.recommend))p.push(`decisions[${i}].recommend 必须是某个选项的标签（${labels.join('/')}）。`);
 });
 if(cjk(card.headline)<latin(card.headline))p.push('headline 要以中文为主，英文只用于代码标识符。');
 return p;
}
export function parseHandoff(input:unknown):{ok:true;card:Handoff}|{ok:false;problems:string[]}{
 const parsed=handoffSchema.safeParse(input);
 if(!parsed.success)return {ok:false,problems:parsed.error.issues.map(i=>`${i.path.join('.')||'(root)'}: ${i.message}`)};
 const problems=handoffProblems(parsed.data);
 return problems.length?{ok:false,problems}:{ok:true,card:parsed.data};
}

/** Appended to interactive sessions; also the instruction for model-written fallback cards. */
export const HANDOFF_CONVENTION=`【交接约定】每一轮结束前，调用一次 handoff 工具，提交给用户看的交接卡。工具校验不通过会退回，按提示改好后重交。
读卡的人：用户同时推进多个项目，派完任务就去忙别的，几小时后才回来，没看过你中间的过程，也不记得你在会话里起的名字。卡片要让他不追问就能判断下一步。
执行任务时，提问前先核对用户最新限制、同一任务的已有批准和适用的长期授权。已覆盖的测试专用账号选择、预算内正常复测等自行处理。先尝试授权内可恢复的办法，核实结果，继续不受影响的工作。不要重放结果不明的写入或扣费。只合并询问同一授权缺口，不捆绑独立决定。不得自行扩权、突破硬上限或代用户批准，生产回退必须等用户明确同意本次方案。补写交接卡时只整理已有内容，不执行这些操作。
写法：
1. headline 写结果，不写过程。用户这一轮问了问题（例如“有没有效”“结论是什么”“为什么”），headline 和 done 先直接回答这个问题，再写待决定的事。用户读完 headline 就该知道这件事成了没有、要不要他介入；没有要他做的事，就直接写“不需要你处理”。
2. request 复述用户这一轮要的是什么，让他对照“我当时要的是这个”。
3. done 写结果本身，不写“报告已生成”“已分析”这种只说做了动作的话。调研、走查、排查类任务，把最重要的发现直接写进 done（问题是什么、表现、影响谁、数字），用户不打开报告也能知道结论。有命令输出、链接、文件等证据的才标 verified=true，否则是自述，标 false。notDone 写约定范围里没做的事和原因。
4. 用户的白话优先。会话里自己起的名字（如“孤儿运行”“诊断用修复候选”）要么换成白话，要么写进 terms；解释时说清它在这里具体指什么（哪个文件、哪个版本、哪一步、是从头算还是从后算），不要只给抽象定义。
5. 只要还有需要用户拍板的事，就写成 decisions，status 用 decide；不能藏在 delivered 里，也不能只在正文写“要的话说一声”。把会话里所有还没被用户回答的待定事项都列出来，包括更早轮次提出的。每条决定写清：背景（问题本身是什么、会改什么、不改什么）、2–4 个选项及各自代价和风险、唯一推荐及理由、用户不回复时你会怎么做。
6. actions 只放必须由用户本人做的事，并在 whyYou 写清你为什么做不了、这件事为什么重要、做完怎么判断结果。你自己能做的，直接做，不要交给用户。
7. 结论或请求依赖推断时，写明“这是推断”和依据，并给出另一种可能。例如“登录失败两次，推断密码在这个环境不可用；也可能是登录方式不对”。
8. 等外部条件的后续事项放 parked，写清条件、谁跟进和复查日期。没有实际触发机制时，不能承诺自动跟进。
9. 任务还在后台跑、这一轮先停下时，status 用 progress，并在 nextUpdateBy 写最晚什么时候再汇报。
10. 不编造会话里没有的数字、时长、日期和版本号。需要估算时写明“估算”和依据；不知道就写“未知”或不写。
11. 用中文写，代码标识符、命令、路径保持原样。
12. 重大事故或有明确决策时限时，填 attention。当前重大影响用 critical，其余用 normal。reason 说明影响和等待代价，有确切截止时间才写 dueBy。过期的选项先重新核实，沉默和超时不能代替同意。
13. 按用户目标核对交付和验收证据。只做了局部验证时说明未验证范围，约定的验收未完成不能标为已交付。仅讨论方案用 discussion。
文字回复照常写给用户；交接卡是给工作台和回来的用户看的结构化摘要，两者内容一致。`;

/** Extra rules when a model writes the card after the fact: it may only restate, never design. */
export const FALLBACK_RULES=`【补写规则】你不是做这件事的 Agent，只能整理会话里已有的内容：
- 决定、选项、推荐和“不回复时怎么办”只能来自会话原文。原回复没写的代价、风险或默认处理，填“原回复未说明”，不要自己设计方案或补选项；原回复只给了一个方案时，第二个选项写“不采用这个方案”，代价和风险填“原回复未说明”。
- 原回复没有提出任何待定事项时，不要创造决定。
- 会话里没有约定下次汇报时间时，nextUpdateBy 填“未约定”。
- 结论类任务（调研、走查、排查），把会话里已经写出的主要发现逐条放进 done。`;

export const WRAPUP_MARK='（个人工作台 · 收尾归档）';
/**
 * Sent to a session when the user chooses 收尾归档. It settles what the user asked for before cleaning up;
 * the session is archived only if the resulting card leaves nothing undone and nothing for the user.
 */
export const WRAPUP_PROMPT=`${WRAPUP_MARK}用户想结束这个会话。先对账，再清理，都没问题才归档。回复和交接卡都用中文。
1. 对账：重读用户在本会话提过的每个要求，逐条判断做成没有。按现在的实际情况判断，不按会话里的旧结论：代码看远端主线（本地目录可能是旧的），PR 和单子看最新状态，别人可能已经做完了；找不到的写明没核对，不要当成没做。只算用户自己提的要求；你提过、用户没接的可选建议，一律按“不做”处理，不再问。
2. 没做成的按下面处理，不能只写一句“已保留”。没人认领的就写没人认领，不要编出“某某负责人”或“办理它的会话”：
   - 不需要用户同意、现在就能做完的，做完。发现的小问题（显示、措辞，不影响使用）有单子就不用再问，没有就在项目的问题单里补一张，写进 done；内容或数据错了、用户做不下去的，不算小问题。
   - 需要用户点头的（用户说过“等我看过再说”的，改好了还没提交、推送或合并的，要上生产或改线上内容的，发现了问题但没人改的，原因没查清又没人在跟的），合成最多 2 个决定，用 decide 交卡；能由你接着做的，推荐项写“我现在做完再归档”。要动生产的，问之前自己去线上看用户现在实际看到的是什么，单子和对话里的旧记录不算数：已经有了的写进 done，不再建议；这次看不到的，推荐项只写“我先去看线上，看完再给方案”，不要写成查完就改。
   - 等外部条件的，写进 parked：单号、条件、到时候由什么来触发。触发只写真有的：生产验收单还开着（会一直列在工作台里）、定时任务、已定的下次发布、单子上的指派人。会随下次发布自动生效的不用问；没有东西会触发的，算需要用户点头。只是“等对方回复”，没有单号也没定复查时间的，就是没有东西会触发。
   - 约好的复查还没到时间的，保留定时任务，用 progress 交卡，写明几点复查。到时候没问题会自动归档，有问题再找用户。
   - 已经被别的工作取代的，说明被什么取代；用户说过不做的，照他的意思。这两种都写进 done，不用再问。
3. 清理：停掉本会话启动的临时进程和开发服务器，释放浏览器租约，删掉自己建的、没用了的临时文件和已合并的分支。已经交付、正在使用的服务不要停。
4. 不删用户数据、别人的内容和调研资料；用户没点头，不推送、不发布、不对外发送。
5. 交卡：headline 先写最初要的事做成没有，再写能不能归档，不写清理过程。done 只写做完的、被取代的和用户说过不做的，留下的文件一句话带过；还没合并、没推送、没上生产的不能写进 done，回到第 2 步处理。notDone 只写用户要的、但没做成的事。notDone 为空、也没有要用户定的事，才用 delivered，工作台随后自动归档。
用户回复决定以后，把选中的做完，再按第 5 条交一次卡。`;
/** A wrap-up may archive the session only when the card asks nothing of the user and leaves nothing undone. */
export const canArchiveAfter=(card:Handoff)=>['delivered','discussion'].includes(card.status)&&!card.decisions.length&&!card.actions.length&&!card.notDone.length;
