import test from 'node:test';
import assert from 'node:assert/strict';
import {mergeDraft,pickedDraft} from '../shared/reply-choice';

const option=(label:string,action:string)=>({label,action,cost:'无',risk:'无'});
const decision=(question:string)=>({question,context:'背景',options:[option('A','今晚上线'),option('B','明早上线')],recommend:'A',reason:'理由',ifNoReply:'等待'});
test('只有一个决定时草稿直接写选择，未选不生成草稿',()=>{
 const card={decisions:[decision('怎么上线？')]};
 assert.equal(pickedDraft(card,{}),'');
 assert.equal(pickedDraft(card,{0:'B'}),'我的决定：\n怎么上线？\n选 B：明早上线\n\n其他未明确选择的事项保持待确认。');
});
test('多个决定逐条编号，没选的那条不替用户决定',()=>{
 const draft=pickedDraft({decisions:[decision('怎么上线？'),decision('要不要通知？'),decision('谁来验收？')]},{0:'A',2:'B'});
 assert.match(draft,/^我的决定：\n1\. 怎么上线？\n   选 A：今晚上线\n3\. 谁来验收？\n   选 B：明早上线/);
 assert.doesNotMatch(draft,/要不要通知/);
});
test('换选项只替换生成的部分，用户手写内容保留',()=>{
 assert.equal(mergeDraft('','','选 A'),'选 A');
 assert.equal(mergeDraft('选 A','选 A','选 B'),'选 B');
 assert.equal(mergeDraft('先备份 $& 再做。\n\n选 A\n谢谢','选 A','选 $1'),'先备份 $& 再做。\n\n选 $1\n谢谢');
 assert.equal(mergeDraft('我改过的内容','选 A','选 B'),'我改过的内容\n\n选 B');
});
