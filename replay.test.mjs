import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { check, parseContracts } from './replay.mjs';

const entry = { name:'show inventory',bin:'inventory',args:['a; b','$(example)'],expect:{ json:{items:['lamp']} } };
const block = value => '```release-replay\n'+JSON.stringify(value)+'\n```';

test('Markdown contracts preserve literal args and visible line numbers',()=>{
  assert.deepEqual(parseContracts('# Usage\r\n'+block(entry)),[{...entry,line:2}]);
  assert.throws(()=>parseContracts(block(entry)+'\n'+block(entry)),/Duplicate contract/);
  assert.throws(()=>parseContracts(block({...entry,expect:{exitCode:256}})),/exitCode/);
  assert.throws(()=>parseContracts('````markdown\n'+block(entry)+'\n````'),/No release-replay contracts/);
});

test('exit expectations and documented JSON are checked independently',()=>{
  assert.deepEqual(check(entry.expect,{code:0,stdout:'{"items":["lamp"],"version":1}'}),[]);
  assert.deepEqual(check(entry.expect,{code:0,stdout:'{"results":["lamp"]}'}),['missing JSON field "items"']);
  assert.deepEqual(check({exitCode:3,stdoutIncludes:'missing'},{code:3,stdout:'missing'}),[]);
  assert.deepEqual(check({},{code:3,stdout:''}),['expected exit 0, got 3']);
});

test('published-style archives reproduce the documented regression', { timeout:60000 },()=>{
  const output=execFileSync(process.execPath,['demo/demo.mjs'],{encoding:'utf8',windowsHide:true});
  assert.match(output,/PASS  baseline 1\.0\.0/);
  assert.match(output,/REGRESSION  candidate 1\.1\.0 missing JSON field "items"/);
});
