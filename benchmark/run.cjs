// Compares this fork with the upstream Playwright CLI that it is based on.
//   node benchmark/run.cjs snapshots          size and time of page snapshots
//   node benchmark/run.cjs scripted           text to read while doing the tasks
//   node benchmark/run.cjs agent [options]    the tasks done by Claude Code
// See benchmark/README.md.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const { startApp, paths } = require('./app.cjs');
const tasks = require('./tasks.cjs');

const root = path.resolve(__dirname, '..');
const session = 'bench';

// The upstream CLI comes from this repository's history. It runs on the
// published playwright-core of node_modules, which is never patched.
const upstreamCommit = 'b85c7a736bb473bf55b584e54a09ffa698d6d871'; // v0.1.22
function upstreamCli() {
  const directory = path.join(root, '.build', 'benchmark', `upstream-${upstreamCommit.slice(0, 12)}`);
  for (const file of ['playwright-cli.js', 'skillCheck.js', 'package.json']) {
    const target = path.join(directory, file);
    if (fs.existsSync(target)) continue;
    const result = spawnSync('git', ['show', `${upstreamCommit}:${file}`], { cwd: root, encoding: 'utf8' });
    if (result.status !== 0) throw new Error('The upstream CLI is not in this clone. Run: git fetch --unshallow');
    fs.mkdirSync(directory, { recursive: true });
    fs.writeFileSync(target, result.stdout);
  }
  return path.join(directory, 'playwright-cli.js');
}

const clis = {
  upstream: { command: 'playwright-cli', entry: upstreamCli(), format: 'yaml', extension: 'yml', args: args => args },
  browser: { command: 'browser', entry: path.join(root, 'browser.js'), format: 'atml', extension: 'atml', args: ([command, ...rest]) => [command, session, ...rest] },
};

function execute(command, args, { input = '', ...options } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true, ...options });
    let output = '', error = '';
    child.stdout.on('data', data => output += data);
    child.stderr.on('data', data => error += data);
    child.on('error', reject);
    child.on('close', code => resolve({ output, error, code }));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

// An isolated workspace: own sessions, headless Chromium, only the local app.
function workspace(cli, origin) {
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'browser-benchmark-'));
  const config = JSON.stringify({ browser: { browserName: 'chromium', launchOptions: { channel: 'chromium', headless: true } } });
  for (const directory of ['.config/browser-cli', '.playwright']) {
    fs.mkdirSync(path.join(cwd, directory), { recursive: true });
    fs.writeFileSync(path.join(cwd, directory, 'cli.config.json'), config);
  }
  fs.writeFileSync(path.join(cwd, '.config/browser-cli/config.toml'), `[navigation]\nallowed_urls = ["${origin}/**"]\n`);
  const env = { ...process.env, NO_UPDATE_NOTIFIER: '1', PWTEST_DAEMON_SESSION_DIR: path.join(cwd, 'sessions') };
  const run = async args => {
    const result = await execute(process.execPath, [cli.entry, ...cli.args(args)], { cwd, env });
    if (result.code !== 0) throw new Error(`${cli.command} ${args.join(' ')}\n${result.output}${result.error}`);
    return result.output;
  };
  const dispose = async () => {
    // An agent chooses its own session names, so close all of this workspace.
    await execute(process.execPath, [cli.entry, 'close-all'], { cwd, env });
    // A browser that is still exiting can lock its files on Windows. That must
    // not discard the results of the other runs.
    try {
      fs.rmSync(cwd, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    } catch (error) {
      console.error(`Could not remove ${cwd}: ${error.message}`);
    }
  };
  return { cwd, env, run, dispose };
}

const snapshotFile = output => output.match(/([^\s()]+\.(?:atml|yml))\)?\s*$/m)?.[1];
// Keeps what was read, to count tokens with benchmark/tokens.py.
function saveText(name, text) {
  const directory = path.join(root, '.logs', 'benchmark', 'text');
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, `${name}.txt`), text);
}
const median = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
const percent = (value, reference) => `${value > reference ? '+' : ''}${Math.round((value / reference - 1) * 100)} %`;

function table(header, rows) {
  const lines = [header, header.map((_, i) => i ? '---:' : '---'), ...rows];
  console.log(lines.map(line => `| ${line.join(' | ')} |`).join('\n') + '\n');
}

async function snapshots() {
  const measures = {};
  const app = await startApp();
  try {
    for (const [name, cli] of Object.entries(clis)) {
      const { cwd, run, dispose } = workspace(cli, app.origin);
      try {
        await run(['open']);
        for (const page of paths) {
          await run(['goto', app.origin + page]);
          const file = `page.${cli.extension}`;
          const times = [];
          for (let i = 0; i < 5; i++) {
            const start = performance.now();
            await run(['snapshot', `--filename=${file}`]);
            times.push(performance.now() - start);
          }
          const text = fs.readFileSync(path.join(cwd, file), 'utf8');
          saveText(`snapshots.${page.slice(1)}.${name}`, text);
          (measures[page] ??= {})[name] = { size: text.length, withoutUrls: text.replace(/^\s*- \/url:.*\n/gm, '').length, time: median(times) };
        }
      } finally { await dispose(); }
    }
  } finally { await app.stop(); }
  console.log('### Snapshots\n\nCharacters per page, and median time of the command.\n');
  table(['Page', 'Upstream', 'Upstream without link URLs', 'browser', 'Difference', 'Without URLs', 'Upstream time', 'browser time'],
      Object.entries(measures).map(([page, { upstream, browser }]) => [
        page, upstream.size, upstream.withoutUrls, browser.size, percent(browser.size, upstream.size), percent(browser.size, upstream.withoutUrls),
        `${upstream.time.toFixed(0)} ms`, `${browser.time.toFixed(0)} ms`,
      ]));
  return measures;
}

async function waitForSuccess(app, task) {
  // The page reports its state asynchronously.
  for (let i = 0; i < 40 && !task.check(app.state); i++) await new Promise(resolve => setTimeout(resolve, 50));
  return !!task.check(app.state);
}

// Counts what has to be read to follow the page: the output of each command,
// plus the snapshot after opening and after each action, except when --diff
// has already printed the changes.
async function scriptedTask(cli, task, diff) {
  // A new application per run: its state must come from this run only.
  const app = await startApp();
  const { cwd, run, dispose } = workspace(cli, app.origin);
  let read = '', commands = 0, snapshot = '';
  const step = async args => {
    const output = await run(args);
    commands++;
    read += output;
    const file = snapshotFile(output);
    if (!file) return;
    // The script searches the complete snapshot for its targets. Someone who
    // has read the page and every change since then does not need to.
    snapshot = fs.readFileSync(path.resolve(cwd, file), 'utf8');
    const [, changes] = output.split('### Changes\n');
    if (changes === undefined || !/^(?:  |[+-] )/.test(changes)) read += snapshot;
  };
  try {
    await step(['open', app.origin + task.path]);
    for (const [action, target, ...values] of task.steps) {
      const ref = snapshot.match(target[cli.format])?.[1];
      if (!ref) throw new Error(`${cli.command}: no target ${target[cli.format]} in\n${snapshot.slice(0, 3000)}`);
      // By default neither CLI takes a snapshot after fill, so ask for none.
      await step([action, ref, ...values, ...(diff && action !== 'fill' ? ['--diff'] : [])]);
    }
    if (!await waitForSuccess(app, task)) throw new Error(`${cli.command}: task ${task.name} failed: ${JSON.stringify(app.state)}`);
    saveText(`scripted.${task.name}.${cli === clis.upstream ? 'upstream' : diff ? 'diff' : 'browser'}`, read);
    return { read: read.length, commands };
  } finally {
    await dispose();
    await app.stop();
  }
}

async function scripted() {
  const rows = [], results = {};
  const total = { upstream: 0, browser: 0, diff: 0 };
  for (const task of tasks) {
    const [upstream, browser, diff] = await Promise.all([
      scriptedTask(clis.upstream, task, false), scriptedTask(clis.browser, task, false), scriptedTask(clis.browser, task, true),
    ]);
    results[task.name] = { upstream, browser, diff };
    for (const name of Object.keys(total)) total[name] += results[task.name][name].read;
    rows.push([task.name, upstream.commands, upstream.read, browser.read, diff.read, percent(browser.read, upstream.read), percent(diff.read, upstream.read)]);
  }
  rows.push(['**Total**', '', total.upstream, total.browser, total.diff, percent(total.browser, total.upstream), percent(total.diff, total.upstream)]);
  console.log('### Scripted tasks\n\nCharacters to read to complete each task with the same commands.\n');
  table(['Task', 'Commands', 'Upstream', 'browser', 'browser --diff', 'browser vs upstream', '--diff vs upstream'], rows);
  return results;
}

async function agentRun(name, task, options) {
  const cli = clis[name];
  const app = await startApp();
  const { cwd, env, dispose } = workspace(cli, app.origin);
  try {
    // Both agents get the skill of their CLI and nothing else.
    const bin = path.join(cwd, 'bin');
    const slashes = file => file.replace(/\\/g, '/');
    fs.mkdirSync(bin);
    fs.writeFileSync(path.join(bin, cli.command), `#!/bin/sh\nexec "${slashes(process.execPath)}" "${slashes(cli.entry)}" "$@"\n`, { mode: 0o755 });
    fs.writeFileSync(path.join(bin, `${cli.command}.cmd`), `@"${process.execPath}" "${cli.entry}" %*\r\n`);
    const install = await execute(process.execPath, [cli.entry, 'install', '--skills'], { cwd, env });
    if (install.code !== 0) throw new Error(`Skill installation failed: ${install.output}${install.error}`);
    const pathKey = Object.keys(env).find(key => key.toUpperCase() === 'PATH');
    const agentEnv = { ...env, [pathKey]: bin + path.delimiter + env[pathKey] };
    const prompt = `Use the ${cli.command} command and its skill to do this in the web application at ${app.origin}${task.path}. ` +
      `The site is already allowed.\n\n${task.prompt}\n\nUse only ${cli.command} commands to act on the page. Answer "done" when finished.`;
    const args = ['--print', '--output-format', 'json', '--model', options.model, '--setting-sources', 'project', '--strict-mcp-config',
      '--no-session-persistence', '--allowedTools', `"Bash(${cli.command}:*)"`, 'Read', 'Grep', 'Glob', 'Skill'];
    // A shell resolves claude.cmd on Windows. The prompt goes through stdin.
    const result = await execute(['claude', ...args].join(' '), [], { cwd, env: agentEnv, input: prompt, shell: true });
    let report;
    try {
      report = JSON.parse(result.output);
    } catch {
      throw new Error(`Claude Code did not return JSON:\n${result.output}${result.error}`);
    }
    const usage = report.usage ?? {};
    // Otherwise, an unavailable API would count as a failed task.
    if (report.is_error && !usage.output_tokens) throw new Error(`Claude Code could not run: ${report.result}`);
    return {
      cli: name, task: task.name, success: await waitForSuccess(app, task), turns: report.num_turns,
      inputTokens: (usage.input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
      outputTokens: usage.output_tokens ?? 0, cost: report.total_cost_usd ?? 0, seconds: (report.duration_ms ?? 0) / 1000,
    };
  } finally {
    await dispose();
    await app.stop();
  }
}

async function agent(options) {
  const results = [];
  for (let i = 0; i < options.repeat; i++) {
    for (const task of tasks.filter(task => !options.task || task.name === options.task)) {
      for (const name of Object.keys(clis)) {
        const result = await agentRun(name, task, options);
        results.push(result);
        console.error(`${name} ${task.name}: ${result.success ? 'ok' : 'FAILED'}, ${result.turns} turns, $${result.cost.toFixed(3)}`);
      }
    }
  }
  console.log(`### Agent tasks\n\nModel ${options.model}, ${options.repeat} run(s) per task. Means per run.\n`);
  table(['CLI', 'Success', 'Turns', 'Input tokens', 'Output tokens', 'Cost', 'Time'], Object.keys(clis).map(name => {
    const list = results.filter(result => result.cli === name);
    const mean = key => list.reduce((sum, result) => sum + result[key], 0) / list.length;
    return [name, `${list.filter(result => result.success).length}/${list.length}`, mean('turns').toFixed(1),
      Math.round(mean('inputTokens')), Math.round(mean('outputTokens')), `$${mean('cost').toFixed(3)}`, `${mean('seconds').toFixed(0)} s`];
  }));
  return results;
}

async function main() {
  const [mode, ...rest] = process.argv.slice(2);
  const modes = { snapshots, scripted, agent };
  if (!Object.hasOwn(modes, mode ?? '')) throw new Error('Usage: node benchmark/run.cjs snapshots|scripted|agent');
  const options = { model: 'sonnet', repeat: 3 };
  for (const arg of rest) {
    const [, key, value] = arg.match(/^--(model|repeat|task)=([\w.-]+)$/) ?? [];
    if (!key || mode !== 'agent') throw new Error('Options of agent: --model=<name> --repeat=<n> --task=<name>');
    options[key] = key === 'repeat' ? Number(value) : value;
  }
  if (!(options.repeat >= 1)) throw new Error('--repeat must be at least 1');
  if (options.task && !tasks.some(task => task.name === options.task)) throw new Error(`Tasks: ${tasks.map(task => task.name).join(', ')}`);
  const results = await modes[mode](options);
  const file = path.join(root, '.logs', 'benchmark', `${mode}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(results, null, 2) + '\n');
  console.log(`Details: ${path.relative(process.cwd(), file)}`);
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});
