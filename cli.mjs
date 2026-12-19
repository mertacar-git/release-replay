#!/usr/bin/env node
import { appendFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { compare } from './replay.mjs';

const usage = 'Usage: release-replay --baseline old.tgz --candidate new.tgz [--readme README.md] [--json] [--summary]';

try {
  const { values } = parseArgs({ options:{
    baseline:{ type:'string' }, candidate:{ type:'string' }, readme:{ type:'string',default:'README.md' },
    json:{ type:'boolean' }, summary:{ type:'boolean' }, help:{ type:'boolean',short:'h' },
  } });
  if (values.help) {
    console.log(usage);
  } else {
    if (!values.baseline?.endsWith('.tgz') || !values.candidate?.endsWith('.tgz')) throw Error(usage);
    const report = await compare({
      baseline:resolve(values.baseline),candidate:resolve(values.candidate),readme:resolve(values.readme),
    });
    const lines = [report.package + ' ' + report.baseline + ' → ' + report.candidate];
    let failed = false;
    for (const item of report.checks) {
      const status = item.baseline.length ? 'INVALID BASELINE' : item.candidate.length ? 'REGRESSION' : 'PASS';
      failed ||= status !== 'PASS';
      lines.push(status + '  ' + values.readme + ':' + item.line + '  ' + item.name);
      for (const side of ['baseline','candidate']) {
        for (const issue of item[side]) lines.push('  ' + side + ': ' + issue);
      }
    }
    const safeLines = safe(lines.join('\n')).split('\n');
    console.log(values.json ? JSON.stringify(report,null,2) : safeLines.join('\n'));
    if (values.summary && process.env.GITHUB_STEP_SUMMARY) {
      await appendFile(process.env.GITHUB_STEP_SUMMARY,'## Release Replay\n\n'+safeLines.map(line=>'    '+line).join('\n')+'\n');
    }
    process.exitCode = failed ? 1 : 0;
  }
} catch (error) {
  console.error('Release Replay: ' + safe(error.message));
  process.exitCode = 2;
}

function safe(value) {
  return value.replace(/[\x00-\x09\x0b-\x1f\x7f]/g,'?').replace(/^::/gm,' ::');
}
