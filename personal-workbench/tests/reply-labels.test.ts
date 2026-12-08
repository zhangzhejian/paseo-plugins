import test from 'node:test';
import assert from 'node:assert/strict';
import {footer,classify} from '../shared/model';
import {buildDecisionContext} from '../shared/decision-context';
import {replyChoices,choiceDraft} from '../shared/reply-choice';

const state={status:'idle',permission:false,error:false,background:false,accepted:false};
test('new labels preserve historical routing and do not imply user acceptance',()=>{
  for(const [label,bucket] of [['待你决定','decision'],['待你操作','action'],['未完成','blocked'],['已交付','review'],['需要你决定','decision'],['需要你操作','action'],['受阻','blocked'],['已完成','review'],['调研报告','review']]){
    assert.equal(classify({...state,reply:`【${label}】任务：结果。`}).bucket,bucket);
  }
  assert.equal(classify({...state,reply:'【进行中】任务：继续。'}).bucket,'unknown');
  assert.equal(classify({...state,background:true,reply:'【已交付】任务：结果。'}).bucket,'running');
  assert.equal(classify({...state,permission:true,reply:'【已交付】任务：结果。'}).bucket,'decision');
  assert.equal(footer('> 【已交付】引用'),null);
  assert.equal(footer('```\n【已交付】示例\n```'),null);
});

test('new decision label retains actionable choices and interruption scope',()=>{
  const reply='【待你决定】修复发布：Test 通过，尚未发布生产。\nA：现在发布生产，接受约 30 秒写入中断。（推荐）\nB：暂缓发布，生产保持原版本。\n不回复时：不发布。';
  const choices=replyChoices({reply,bucket:'decision',source:'fixture',reason:'latest reply',warning:'',stale:false} as any);
  assert.equal(choices.choices.length,2);
  const recommended=choices.choices.filter(x=>x.recommended);
  assert.equal(recommended.length,1);
  assert.match(choiceDraft(recommended[0]),/30 秒写入中断/);
  const rows=[{seqStart:1,timestamp:'2026-12-03T10:00:00Z',item:{type:'user_message',text:'修好登录'}},{seqStart:2,timestamp:'2026-12-03T10:01:00Z',item:{type:'assistant_message',text:reply}}];
  const context=buildDecisionContext({rows,head:rows,headComplete:true,latestSeq:2,lastUserMessageAt:rows[0].timestamp,running:false});
  assert.equal(context.kind,'decision');
  assert.equal(context.options.length,2);
  assert.match(context.question!.text,/待你决定/);
});

test('new action label extracts user steps rather than decision options',()=>{
  const rows=[{seqStart:1,timestamp:'2026-12-03T10:00:00Z',item:{type:'user_message',text:'连接日历'}},{seqStart:2,timestamp:'2026-12-03T10:01:00Z',item:{type:'assistant_message',text:'【待你操作】日历接入：尚未授权。\n- 请在授权页登录并确认。\n不回复时：不读取日历。'}}];
  const context=buildDecisionContext({rows,head:rows,headComplete:true,latestSeq:2,lastUserMessageAt:rows[0].timestamp,running:false});
  assert.equal(context.kind,'action');
  assert.equal(context.steps.length,1);
  assert.equal(context.options.length,0);
});
