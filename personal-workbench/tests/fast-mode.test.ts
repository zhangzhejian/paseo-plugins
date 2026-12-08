import {test} from 'node:test';
import assert from 'node:assert/strict';
import {isFast} from '../shared/fast-mode';
test('⚡ fast mode is detected from either provider option',()=>{
  assert.equal(isFast({fast_mode:true}),true);
  assert.equal(isFast({service_tier:'fast'}),true);
  assert.equal(isFast({service_tier:'priority'}),true);
  assert.equal(isFast({fast_mode:false,service_tier:'default'}),false);
  assert.equal(isFast({}),false);
});
