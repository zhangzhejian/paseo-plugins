import type {Handoff} from './handoff';
import type {Task} from './model';

export const priorities=['critical','urgent','normal','routine'] as const;
export type Priority=typeof priorities[number];
const HOUR=60*60*1000;

// 宿主自己要求审批或报告错误时，前一轮卡片不代表本次请求。
function currentCard(task:Task){
 return task.handoffFresh&&!/^(Paseo|宿主)/.test(task.reason)?task.handoff?.card:undefined;
}

/** 只用卡片给出的时间，不把更新时间、挂起事项复查日或“今晚”当作决策期限。 */
export function deadlineOf(task:Task):number{
 const card=currentCard(task);
 const due=Date.parse((card?.status==='progress'?card.nextUpdateBy:card?.attention?.dueBy)??'');
 return Number.isFinite(due)?due:Infinity;
}

// 旧卡和无卡会话没有结构化影响标记。只看当前问题，不扫描旧对话、证据或备选方案。
const incident=/(?:生产|线上|prod\b|全站|全量用户|真实用户).{0,18}(?:故障|事故|中断|宕机|瘫痪|不可用|无法(?:访问|支付|登录)|大面积失败|支付失败|数据(?:泄露|丢失)|回退|回滚)|(?:真实资金损失|重复扣款|用户数据泄露|支付中断|\bsev[ -]?0\b)/i;
const hypothetical=/演练|模拟|假设|预案|复盘|已(?:经)?恢复|已解决|未发生|未影响|无影响|没有影响|测试环境|不涉及生产/;
const repeatTest=/测试.{0,8}(?:token|额度|预算).{0,5}(?:多少|几元)|测试(?:专用)?(?:账|帐)号|测试号|(?:复测|重跑|再次).{0,8}(?:测试|验证)|(?:预算内|原预算|已授权).{0,10}复测/i;
const sensitive=/生产|线上|真实|真人|充值|超出|超额|提额|提权|增额|新增费用|硬上限|安全|泄露|付款|权限|超管|管理员/;

/** 提交前只提示核对一次，任何文字匹配都不是授权。已有具体缺口、时限或敏感操作直接交给用户。 */
export function reviewRoutine(card:Handoff){
 if(card.status!=='decide'||card.attention||card.decisions.length!==1||card.actions.length)return false;
 const d=card.decisions[0];
 return repeatTest.test(d.question)&&![card.headline,d.question,d.context,...d.options.map(o=>o.action)].some(s=>
  sensitive.test(s)||incident.test(s)||/未授权|无权|授权不足|未覆盖|超限|缺少|失效|已核对|已查|无法使用/.test(s));
}

/** 只决定显示顺序，不过滤请求，也不改变审批、执行或归档权限。 */
export function priorityOf(task:Task,now:number):Priority{
 const card=currentCard(task);
 const questions=card?[...card.decisions.map(d=>d.question),...card.actions.map(a=>a.step)]:[];
 const current=card?[card.headline,...questions,...card.decisions.map(d=>d.context),...card.actions.map(a=>a.whyYou)]:[task.summary||task.title];
 if(card?.attention?.impact==='critical'||(!card?.attention&&current.some(s=>incident.test(s)&&!hypothetical.test(s))))return 'critical';
 if(deadlineOf(task)<=now+(card?.status==='progress'?0:HOUR))return 'urgent';
 // 仅单个低风险测试问题后排。混合决定、宿主审批、权限和资金边界照常保留。
 if(card&&reviewRoutine(card))return 'routine';
 if(!card&&task.bucket==='decision'&&!/^(Paseo|宿主)/.test(task.reason)
    &&repeatTest.test(current[0])&&!current.some(s=>sensitive.test(s)))return 'routine';
 return 'normal';
}

/** A relative date only made sense on the day the agent wrote it. Do not offer a one-click draft later. */
export function recheckTime(card:Handoff,at:string,now:number){
 if(!card.decisions.length)return false;
 if(card.attention?.dueBy&&Date.parse(card.attention.dueBy)<=now)return true;
 if(new Date(at).toDateString()===new Date(now).toDateString())return false;
 return card.decisions.some(d=>[d.question,...d.options.map(o=>o.action)].some(text=>/今晚|今天|今日|今早|明天|明晚|明早|明日|本周/.test(text)));
}
