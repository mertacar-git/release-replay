import { mkdir, mkdtemp, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { npm, compare } from '../replay.mjs';

const nodeDirectory = resolve(tmpdir());
const requested = process.argv[2];
const output = requested ? resolve(requested) : await mkdtemp(join(nodeDirectory,'release-replay-demo-'));
const readme = fileURLToPath(new URL('contracts.md',import.meta.url));

try {
  await mkdir(output,{ recursive:true });
  for (const [label,version,field] of [['baseline','1.0.0','items'],['candidate','1.1.0','results']]) {
    const cwd = join(output,label);
    await mkdir(cwd);
    await writeFile(join(cwd,'package.json'),JSON.stringify({
      name:'release-replay-inventory-fixture',version,bin:{ inventory:'inventory.cjs' },files:['inventory.cjs'],
    }));
    await writeFile(join(cwd,'inventory.cjs'),'#!/usr/bin/env node\nconsole.log(JSON.stringify({ '+field+': ["lamp"] }));\n',{ mode:0o755 });
    const { stdout } = await npm(['pack','--json','--ignore-scripts'],cwd);
    const [{ filename }] = JSON.parse(stdout);
    await rename(join(cwd,filename),join(output,label+'.tgz'));
  }
  if (requested) console.log('Demo archives: '+output);
  else {
    const report = await compare({ baseline:join(output,'baseline.tgz'),candidate:join(output,'candidate.tgz'),readme });
    const [contract] = report.checks;
    if (contract.baseline.length || contract.candidate[0] !== 'missing JSON field "items"') throw Error('Unexpected demo outcome.');
    console.log('PASS  baseline '+report.baseline+' satisfies the documented JSON contract');
    console.log('REGRESSION  candidate '+report.candidate+' '+contract.candidate[0]);
  }
} finally {
  if (!requested && resolve(output,'..') === nodeDirectory && basename(output).startsWith('release-replay-demo-')) {
    await rm(output,{ recursive:true,force:true });
  }
}
