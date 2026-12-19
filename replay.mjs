import { execFile } from 'node:child_process';
import { mkdtemp, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';

const exec = promisify(execFile);
const maxBuffer = 1024 * 1024;
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);

export function parseContracts(markdown) {
  const items = [];
  const names = new Set();
  const lines = markdown.split(/\r?\n/);
  let fence;
  for (const [index,line] of lines.entries()) {
    const opening = /^ {0,3}(`{3,}|~{3,})\s*(.*?)\s*$/.exec(line);
    if (!fence) {
      if (opening) fence = { marker:opening[1], tag:opening[2], start:index };
      continue;
    }
    if (!opening || opening[2] || opening[1][0] !== fence.marker[0] || opening[1].length < fence.marker.length) continue;
    if (fence.tag === 'release-replay') {
      try {
        const value = JSON.parse(lines.slice(fence.start+1,index).join('\n'));
        validate(value);
        if (names.has(value.name)) throw Error('Duplicate contract name ' + value.name);
        names.add(value.name);
        items.push({ ...value,line:fence.start+1 });
      } catch (error) {
        throw Error('README line ' + (fence.start+1) + ': ' + error.message);
      }
    }
    fence = undefined;
  }
  if (fence?.tag === 'release-replay') throw Error('Unclosed release-replay fence at line ' + (fence.start+1));
  if (!items.length) throw Error('No release-replay contracts found in the README.');
  return items;
}

function validate(contract) {
  if (!record(contract) || typeof contract.name !== 'string' || !contract.name.trim() ||
      typeof contract.bin !== 'string' || !/^[\w@][\w@.-]*$/.test(contract.bin) ||
      !Array.isArray(contract.args) || contract.args.some(arg => typeof arg !== 'string' || arg.includes('\0')) ||
      !record(contract.expect)) throw Error('Expected name, bin, args and expect.');
  const { expect } = contract;
  if (Object.keys(expect).some(key => !['exitCode','stdoutIncludes','json'].includes(key))) throw Error('Unknown expectation.');
  if (Object.hasOwn(expect,'exitCode') && (!Number.isInteger(expect.exitCode) || expect.exitCode < 0 || expect.exitCode > 255)) {
    throw Error('exitCode must be an integer from 0 to 255.');
  }
  if (Object.hasOwn(expect,'stdoutIncludes') && typeof expect.stdoutIncludes !== 'string') throw Error('stdoutIncludes must be a string.');
  if (Object.hasOwn(expect,'json') && !record(expect.json)) throw Error('json must be an object.');
}

export function check(expect, output) {
  const issues = [];
  if (output.error) return [output.error];
  const code = expect.exitCode ?? 0;
  if (output.code !== code) issues.push('expected exit ' + code + ', got ' + output.code);
  if (expect.stdoutIncludes !== undefined && !output.stdout.includes(expect.stdoutIncludes)) {
    issues.push('stdout missing ' + JSON.stringify(expect.stdoutIncludes));
  }
  if (expect.json) {
    let actual;
    try { actual = JSON.parse(output.stdout); } catch { return [...issues,'stdout is not JSON']; }
    if (!record(actual)) return [...issues,'stdout JSON is not an object'];
    for (const [key,expected] of Object.entries(expect.json)) {
      if (!Object.hasOwn(actual,key)) issues.push('missing JSON field ' + JSON.stringify(key));
      else if (!isDeepStrictEqual(actual[key],expected)) issues.push('JSON field ' + JSON.stringify(key) +
        ' expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual[key]));
    }
  }
  return issues;
}

export async function npm(args, cwd) {
  const npmPath = process.env.npm_execpath;
  if (npmPath && /npm-cli\.js$/i.test(npmPath)) {
    return exec(process.execPath,[npmPath,...args],{ cwd,timeout:120000,maxBuffer,windowsHide:true });
  }
  if (process.platform === 'win32') {
    const located = await exec('where.exe',['npm.cmd'],{ windowsHide:true });
    const wrapper = located.stdout.split(/\r?\n/).find(Boolean);
    return exec(process.execPath,[join(dirname(wrapper),'node_modules','npm','bin','npm-cli.js'),...args],
      { cwd,timeout:120000,maxBuffer,windowsHide:true });
  }
  return exec('npm',args,{ cwd,timeout:120000,maxBuffer });
}

async function runContract(contract,pkg,root,cwd) {
  const bins = typeof pkg.bin === 'string' ? { [pkg.name.split('/').at(-1)]:pkg.bin } : pkg.bin ?? {};
  if (!Object.hasOwn(bins,contract.bin) || typeof bins[contract.bin] !== 'string') {
    return ['package has no bin named ' + JSON.stringify(contract.bin)];
  }
  let target;
  try { target = await realpath(resolve(root,bins[contract.bin])); }
  catch { return ['bin target is missing']; }
  const path = relative(root,target);
  if (!path || path === '..' || path.startsWith('..'+sep) || isAbsolute(path)) return ['bin target is outside the package'];
  let output;
  try {
    const { stdout } = await exec(process.execPath,[target,...contract.args],
      { cwd,encoding:'utf8',timeout:10000,maxBuffer,windowsHide:true });
    output = { code:0,stdout };
  } catch (error) {
    output = Number.isInteger(error.code) ? { code:error.code,stdout:error.stdout ?? '' }
      : { error:error.killed ? 'command exceeded the execution limit' : 'execution failed (' + (error.code ?? error.signal ?? 'unknown') + ')' };
  }
  return check(contract.expect,output);
}

async function replay(archive,contracts) {
  const directory = resolve(tmpdir());
  const cwd = await mkdtemp(join(directory,'release-replay-'));
  try {
    const manifest = join(cwd,'package.json');
    await writeFile(manifest,'{"name":"release-replay-consumer","version":"0.0.0","private":true}\n');
    await npm(['install','--ignore-scripts','--no-audit','--no-fund','--package-lock=false','--save-exact',archive],cwd);
    const installed = JSON.parse(await readFile(manifest,'utf8'));
    const [name] = Object.keys(installed.dependencies ?? {});
    if (!name) throw Error('No direct package installed from ' + archive);
    const root = await realpath(join(cwd,'node_modules',name));
    const pkg = JSON.parse(await readFile(join(root,'package.json'),'utf8'));
    const results = [];
    for (const contract of contracts) results.push(await runContract(contract,pkg,root,cwd));
    return { name:pkg.name,version:pkg.version,results };
  } finally {
    if (dirname(cwd) === directory && basename(cwd).startsWith('release-replay-')) {
      await rm(cwd,{ recursive:true,force:true,maxRetries:3 });
    }
  }
}

export async function compare({ baseline,candidate,readme }) {
  const contracts = parseContracts(await readFile(readme,'utf8'));
  const [before,after] = await Promise.all([replay(baseline,contracts),replay(candidate,contracts)]);
  if (before.name !== after.name) throw Error('The archives belong to different packages.');
  const checks = contracts.map(({name,line},index) => ({
    name,line,baseline:before.results[index],candidate:after.results[index],
  }));
  return { package:before.name,baseline:before.version,candidate:after.version,checks };
}
