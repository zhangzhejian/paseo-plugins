import {z} from 'zod';

/** Handoff card: what an agent hands back to a user who was not watching the session. */
const text=(max:number)=>z.string().trim().min(1).max(max);
export const handoffStatuses=['decide','act','progress','blocked','delivered','discussion'] as const;
export const handoffSchema=z.object({
 status:z.enum(handoffStatuses).describe('decide=要用户定；act=要用户亲手操作；progress=还在跑；blocked=卡住且无法自行恢复；delivered=约定范围已完成；discussion=讨论，没有待办'),
 headline:text(60).describe('一句话结果，不看会话也能懂，中文为主'),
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
写法：
1. headline 写结果，不写过程。用户这一轮问了问题（例如“有没有效”“结论是什么”“为什么”），headline 和 done 先直接回答这个问题，再写待决定的事。用户读完 headline 就该知道这件事成了没有、要不要他介入；没有要他做的事，就直接写“不需要你处理”。
2. request 复述用户这一轮要的是什么，让他对照“我当时要的是这个”。
3. done 写结果本身，不写“报告已生成”“已分析”这种只说做了动作的话。调研、走查、排查类任务，把最重要的发现直接写进 done（问题是什么、表现、影响谁、数字），用户不打开报告也能知道结论。有命令输出、链接、文件等证据的才标 verified=true，否则是自述，标 false。notDone 写约定范围里没做的事和原因。
4. 用户的白话优先。会话里自己起的名字（如“孤儿运行”“诊断用修复候选”）要么换成白话，要么写进 terms；解释时说清它在这里具体指什么（哪个文件、哪个版本、哪一步、是从头算还是从后算），不要只给抽象定义。
5. 只要还有需要用户拍板的事，就写成 decisions，status 用 decide；不能藏在 delivered 里，也不能只在正文写“要的话说一声”。把会话里所有还没被用户回答的待定事项都列出来，包括更早轮次提出的。每条决定写清：背景（问题本身是什么、会改什么、不改什么）、2–4 个选项及各自代价和风险、唯一推荐及理由、用户不回复时你会怎么做。
6. actions 只放必须由用户本人做的事，并在 whyYou 写清你为什么做不了、这件事为什么重要、做完怎么判断结果。你自己能做的，直接做，不要交给用户。
7. 结论或请求依赖推断时，写明“这是推断”和依据，并给出另一种可能。例如“登录失败两次，推断密码在这个环境不可用；也可能是登录方式不对”。
8. 等外部条件的后续事项放 parked，写清条件和复查日期。
9. 任务还在后台跑、这一轮先停下时，status 用 progress，并在 nextUpdateBy 写最晚什么时候再汇报。
10. 不编造会话里没有的数字、时长、日期和版本号。需要估算时写明“估算”和依据；不知道就写“未知”或不写。
11. 用中文写，代码标识符、命令、路径保持原样。
文字回复照常写给用户；交接卡是给工作台和回来的用户看的结构化摘要，两者内容一致。`;

/** Extra rules when a model writes the card after the fact: it may only restate, never design. */
export const FALLBACK_RULES=`【补写规则】你不是做这件事的 Agent，只能整理会话里已有的内容：
- 决定、选项、推荐和“不回复时怎么办”只能来自会话原文。原回复没写的代价、风险或默认处理，填“原回复未说明”，不要自己设计方案或补选项；原回复只给了一个方案时，第二个选项写“不采用这个方案”，代价和风险填“原回复未说明”。
- 原回复没有提出任何待定事项时，不要创造决定。
- 会话里没有约定下次汇报时间时，nextUpdateBy 填“未约定”。
- 结论类任务（调研、走查、排查），把会话里已经写出的主要发现逐条放进 done。`;

export const WRAPUP_MARK='（个人工作台 · 收尾归档）';
/** Sent to a session when the user chooses 收尾归档. The session is archived only if the resulting card leaves nothing for the user. */
export const WRAPUP_PROMPT=`${WRAPUP_MARK}用户要结束这个会话并归档。请只做收尾，不要开始新工作：
1. 停掉你在本会话里启动、仍在运行的后台进程、开发服务器、终端和定时任务；释放浏览器租约等占用的资源。
2. 删除本任务自己创建、已经没有用途的临时文件、临时目录和临时分支。有未提交或未合并成果的 worktree、分支或文件先保留，不要删。
3. 不要删除用户数据或别人的内容，不要推送、发布或对外发送任何东西。
4. 完成后提交交接卡：done 写清回收了什么；保留下来的东西写进 notDone 或 parked，并说明原因。全部收尾完成、没有要用户处理的事，status 用 delivered；需要用户决定或操作时用 decide 或 act，会话会留在队列里，不会归档。`;
/** A wrap-up may archive the session only when the card asks nothing of the user. */
export const canArchiveAfter=(card:Handoff)=>['delivered','discussion'].includes(card.status)&&!card.decisions.length&&!card.actions.length;
