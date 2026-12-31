import fs from 'fs';
import path from 'path';
import { test, expect } from './helpers';

const changes = (output: string) => output.split('### Changes\n')[1];
const logs = (cwd: string) => {
  const directory = path.join(cwd, '.logs', 'browser-cli');
  return fs.readdirSync(directory).map(file => fs.readFileSync(path.join(directory, file), 'utf8')).join('\n');
};

test('passwords stay out of code logs and native snapshots', async ({ cli }) => {
  await cli.open(`<input id="pw" type="password"><input id="shown" type="text" autocomplete="section-a current-password"><input id="user">
    <div id="host"></div><iframe srcdoc="<input id='framed' type='password'>"></iframe>
    <script>document.querySelector('#host').attachShadow({mode:'open'}).innerHTML='<input id="shadow" type="password">'</script>`);
  await cli.run('fill', 'default', ':user', 'visible-user');
  await cli.run('fill', 'default', ':pw', 'S3cret-fill');
  await cli.run('fill', 'default', ':shown', 'S3cret-shown', '--submit');
  for (const target of [':pw', ':shadow', ':framed']) {
    await cli.run('snapshot', 'default');
    await cli.run('focus', 'default', target, '--then', 'type', 'S3cret-typed', '--then', 'press', 'Z', '--then', 'press', 'Tab');
  }
  await cli.run('focus', 'default', ':user', '--then', 'type', ' typed', '--then', 'press', 'Q');
  expect(await cli.run('eval', 'default', 'document.querySelector("#pw").value', '--raw')).toBe('"S3cret-fillS3cret-typedZ"');
  const yaml = await cli.run('snapshot', 'default', '--format=yaml', '--inline');
  expect(yaml).toContain('visible-user typedQ');
  expect(yaml).toContain('****');
  expect(yaml).not.toContain('S3cret');
  const written = logs(cli.cwd);
  expect(written).toContain("fill('visible-user')");
  expect(written).toContain("type(' typed')");
  expect(written).toContain("press('Q')");
  expect(written).toContain("press('Tab')");
  expect(written).toContain("fill('****')");
  expect(written).toContain("type('****')");
  expect(written).not.toContain('S3cret');
  expect(written).not.toContain("press('Z')");
});

test('fill through a label masks the password of its field', async ({ cli }) => {
  await cli.open(`<label id="pwLabel" for="pw">Password</label><input id="pw" type="password">
    <label>Wrapping <b id="inner">secret</b><input id="wrapped" type="password"></label>
    <label id="userLabel" for="user">User</label><input id="user">`);
  await cli.run('fill', 'default', "getByText('Password')", 'S3cret-label');
  await cli.run('fill', 'default', '#inner', 'S3cret-inner', '--submit');
  await cli.run('fill', 'default', ':userLabel', 'visible-user');
  expect(await cli.run('eval', 'default', '[...document.querySelectorAll("input")].map(e => e.value).join()', '--raw')).toBe('"S3cret-label,S3cret-inner,visible-user"');
  const written = logs(cli.cwd);
  expect(written).not.toContain('S3cret');
  expect(written.match(/fill\('\*{4}'\)/g)).toHaveLength(2);
  expect(written).toContain("fill('visible-user')");
});

test('every key that types a character is masked in a password field', async ({ cli }) => {
  await cli.open('<input id="pw" type="password"><input id="user">');
  const typed = ['KeyA', 'Digit1', 'Shift+KeyB', 'Shift+Digit2', 'NumpadAdd', 'Space', 'c+d', 'Shift++'];
  const silent = ['ArrowLeft', 'End', 'Shift+Tab', 'Control+KeyC'];
  await cli.run('focus', 'default', ':pw', ...typed.flatMap(key => ['--then', 'press', key]), '--then', 'keydown', 'KeyE', '--then', 'keyup', 'KeyE');
  expect(await cli.run('eval', 'default', 'document.querySelector("#pw").value', '--raw')).toBe('"a1B@+ cd+e"');
  for (const key of silent) await cli.run('focus', 'default', ':pw', '--then', 'press', key);
  const written = logs(cli.cwd);
  for (const key of typed) expect(written).not.toContain(`press('${key}')`);
  expect(written).not.toContain('KeyE');
  expect(written.match(/press\('\*{4}'\)/g)).toHaveLength(typed.length);
  for (const key of silent) expect(written).toContain(`press('${key}')`);
  await cli.run('focus', 'default', ':user', '--then', 'press', 'KeyA');
  expect(logs(cli.cwd)).toContain("press('KeyA')");
});

const script = (code: string) => `<script>const $ = id => document.getElementById(id); ${code}</script>`;
const advance = `<input id="user"><input id="pw" type="password"><input id="next">`;
const advanceOnKeydown = advance + script(`$('user').onkeydown = () => $('pw').focus()`);

test('text that reaches a password field while typing is masked', async ({ cli }) => {
  const pages = {
    'after a character': advance + script(`$('user').oninput = e => { if (e.target.value.length === 2) $('pw').focus(); }`),
    'on keydown': advanceOnKeydown,
    'as a type change': `<input id="user">` + script(`$('user').oninput = e => e.target.type = 'password'`),
    'in a shadow root': `<input id="user"><div id="host"></div>` + script(`$('host').attachShadow({ mode: 'open' }).innerHTML = '<input id="pw" type="password">';
      $('user').oninput = () => $('host').shadowRoot.querySelector('input').focus()`),
    'in an iframe': `<input id="user"><iframe srcdoc="<input id='pw' type='password'>"></iframe>` + script(`$('user').oninput = () => { frames[0].focus(); frames[0].document.querySelector('input').focus(); }`),
  };
  for (const [name, html] of Object.entries(pages)) {
    await cli.open(html);
    await cli.run('focus', 'default', ':user', '--then', 'type', 'xyS3cret');
    expect(logs(cli.cwd), name).not.toContain('S3cret');
  }
});

test('keys that reach a password field after a focus change are masked', async ({ cli }) => {
  await cli.open(advanceOnKeydown);
  await cli.run('focus', 'default', ':user', '--then', 'press', 'KeyJ');
  await cli.run('focus', 'default', ':user', '--then', 'keydown', 'KeyK', '--then', 'keyup', 'KeyK');
  expect(await cli.run('eval', 'default', 'document.querySelector("#pw").value', '--raw')).toBe('"jk"');
  expect(logs(cli.cwd)).not.toMatch(/Key[JK]/);

  // The password field has the focus neither before nor after the text.
  await cli.open(advance + script(`$('user').onkeydown = () => $('pw').focus(); $('pw').oninput = () => $('next').focus()`));
  await cli.run('focus', 'default', ':user', '--then', 'type', 'Z');
  expect(await cli.run('eval', 'default', 'document.querySelector("#pw").value', '--raw')).toBe('"Z"');
  expect(logs(cli.cwd)).not.toContain("type('Z')");

  // `fill` focuses its field, which can become a password field at that moment.
  await cli.open(`<input id="user" onfocus="this.type = 'password'">`);
  await cli.run('fill', 'default', ':user', 'S3cret-fill');
  expect(logs(cli.cwd)).not.toContain('S3cret');
});

test('text stays readable when no password field receives it', async ({ cli }) => {
  // Only the focus moves to the password field, after the last character.
  await cli.open(advance + script(`$('user').oninput = e => { if (e.target.value.length === 7) $('pw').focus(); }`));
  await cli.run('focus', 'default', ':user', '--then', 'type', 'visible');
  expect(logs(cli.cwd)).toContain("type('visible')");
});

test('an iframe that is replaced matters only when it could receive the text', async ({ cli }) => {
  const replaced = `<input id="user"><iframe srcdoc="<input type='password'>"></iframe>`;
  await cli.open(replaced + script(`$('user').oninput = () => { document.querySelector('iframe').srcdoc = 'Replaced'; document.body.append(document.createElement('iframe')); }`));
  await cli.run('focus', 'default', ':user', '--then', 'type', 'readable');
  expect(logs(cli.cwd)).toContain("type('readable')");
  await cli.open(replaced + script(`$('user').oninput = () => {
    const input = frames[0].document.querySelector('input');
    input.oninput = () => { if (input.value.length === 7) { $('user').oninput = null; $('user').focus(); document.querySelector('iframe').remove(); } };
    frames[0].focus(); input.focus();
  }`));
  await cli.run('focus', 'default', ':user', '--then', 'type', 'xS3cret.');
  expect(logs(cli.cwd)).not.toContain('S3cret');
});

test('a dialog that opens after a key does not block the command', async ({ cli }) => {
  await cli.open(`<input id="user" onkeyup="setTimeout(() => alert('Done'))">`);
  await cli.run('focus', 'default', ':user');
  await cli.run('press', 'default', 'a');
  expect(await cli.run('dialog-accept', 'default')).not.toContain('Error');
});

test('keyup does not reveal a key that keydown masked', async ({ cli }) => {
  await cli.open('<input id="pw" type="password"><input id="user">');
  await cli.run('focus', 'default', ':pw', '--then', 'keydown', 'KeyE', '--then', 'focus', ':user', '--then', 'keyup', 'KeyE');
  await cli.run('focus', 'default', ':pw', '--then', 'keydown', 'KeyF');
  await cli.run('focus', 'default', ':user', '--then', 'keyup', 'f');
  await cli.run('focus', 'default', ':pw', '--then', 'keydown', 'Shift', '--then', 'keyup', 'Shift');
  await cli.run('focus', 'default', ':user', '--then', 'keydown', 'KeyG', '--then', 'keyup', 'KeyG');
  const written = logs(cli.cwd);
  expect(written).not.toMatch(/KeyE|KeyF|'f'/);
  expect(written.match(/up\('\*{4}'\)/g)).toHaveLength(2);
  for (const key of ['Shift', 'KeyG']) {
    expect(written).toContain(`down('${key}')`);
    expect(written).toContain(`up('${key}')`);
  }
});

test('names of elements that contain a password field do not reveal it', async ({ cli }) => {
  await cli.open(`<div id="box" role="button" onclick="void 0"><input id="pw" type="password"></div>
    <div id="visible" role="button" onclick="void 0"><input id="shown" type="text" autocomplete="new-password"></div>
    <button id="labelled" aria-labelledby="pw"><i></i></button><div id="plain" role="button" onclick="void 0"><input id="user"></div>`);
  await cli.run('fill', 'default', ':pw', 'S3cret-one');
  await cli.run('fill', 'default', ':shown', 'S3cret-two');
  await cli.run('fill', 'default', ':user', 'visible-user');
  const snapshot = await cli.run('snapshot', 'default', '--inline');
  expect(snapshot).toMatch(/:box .*label=\*\*\*\*/);
  expect(snapshot).toMatch(/:labelled button label=\*\*\*\*/);
  expect(snapshot).toMatch(/:plain .*label=visible-user/);
  const yaml = await cli.run('snapshot', 'default', '--format=yaml', '--inline');
  // The native format omits a name that only repeats the content.
  expect(yaml.match(/"\*\*\*\*"/g)).toHaveLength(3);
  expect(yaml).toContain('visible-user');
  for (const target of [':box', ':visible', ':labelled'])
    expect((await cli.result('click', 'default', target)).exitCode).toBe(0);
  expect(snapshot + yaml + logs(cli.cwd)).not.toContain('S3cret');
});

test('errors do not repeat the text to type or a password of the page', async ({ cli }) => {
  await cli.open('<input id="number" type="number"><button id="button">Button</button><input id="pw" type="password" value="S3cret-page" readonly>');
  for (const target of [':number', ':button', ':pw']) {
    const { exitCode, output } = await cli.result('fill', 'default', target, 'S3cret-typed');
    expect(exitCode).toBe(1);
    expect(output).toContain('fill("****")');
    expect(output).not.toContain('S3cret');
  }
  const typed = await cli.result('run-code', 'default', "async page => { const text = await page.evaluate(() => document.querySelector('#pw').value); await page.locator('#pw').evaluate(e => e.style.display = 'none'); await page.locator('#pw').pressSequentially(text); await page.locator('#pw').click({ timeout: 500 }); }");
  expect(typed.output).toContain('value="****"');
  expect(typed.output).not.toContain('S3cret');
});

test('icon-only controls show their accessible name', async ({ cli }) => {
  const snapshot = await cli.open(`<button id="svg"><svg><title>Delete row</title><path d="M0 0"/></svg></button>
    <button id="tooltip" title="Copy link"><svg><path d="M0 0"/></svg></button>
    <span id="caption" hidden>Open settings</span><button id="labelled" aria-labelledby="caption"><i></i></button>
    <button id="text" title="Not needed">Save</button><button id="image"><img alt="Profile"></button>
    <button id="empty"><i></i></button><input id="titled" title="Amount"><label for="named">Name</label><input id="named">
    <input id="hint" placeholder="Search" title="Not needed"><a id="aria" href="#" aria-label="Home"><svg></svg></a>`, ['--inline']);
  expect(snapshot).toContain(':svg button label="Delete row"\n');
  expect(snapshot).toContain(':tooltip button tooltip label="Copy link"\n');
  expect(snapshot).toMatch(/:labelled button label="Open settings" labelledby=caption\n/);
  expect(snapshot).toContain(':text button tooltip : Save\n');
  expect(snapshot).toContain(':image button\n  img alt=Profile\n');
  expect(snapshot).toContain(':empty button\n');
  expect(snapshot).toContain(':titled input tooltip label=Amount\n');
  expect(snapshot).toContain(':named input\n');
  expect(snapshot).toContain(':hint input tooltip placeholder=Search\n');
  expect(snapshot).toContain(':aria a label=Home');
});

test('names leave out the content that remove_selectors removes', async ({ cli }) => {
  cli.configure('[atml]\nremove_selectors = [".omit", ".omit-too"]\n');
  await cli.open(`<button id="only"><span class="omit">Filtered</span></button>
    <button id="icon"><svg><title>Delete</title></svg><span class="omit-too">Filtered</span></button>
    <div class="omit"><span id="caption">Filtered</span></div><button id="labelled" aria-labelledby="caption"><i></i></button>
    <div id="box" role="button" onclick="void 0" aria-labelledby="text"></div><div id="text" role="textbox">Kept <span class="omit">Filtered</span></div>
    <span id="hint" hidden>Kept hint</span><button id="hinted" aria-labelledby="hint"><i></i></button>`);
  const snapshot = await cli.run('snapshot', 'default', '--inline');
  expect(snapshot).not.toContain('Filtered');
  expect(snapshot).toContain(':only button\n');
  expect(snapshot).toContain(':icon button label=Delete\n');
  expect(snapshot).toContain(':labelled button labelledby=caption\n');
  expect(snapshot).toMatch(/:box .*label=Kept /);
  expect(snapshot).toContain(':hinted button label="Kept hint"');
});

test('visible descendants of hidden elements are kept without the hidden text', async ({ cli }) => {
  await cli.open(`<style>.on{visibility:visible}.shown{display:block !important}</style>
    <div id="outer" style="visibility:hidden">Hidden text<button id="hidden">Hidden button</button><p>More<span><button id="shown" class="on" onclick="this.textContent='Clicked'">Shown</button></span></p></div>
    <div id="none" style="display:none"><button class="on">Never</button></div>
    <div id="forced" class="shown" style="display:none">Forced</div>`);
  const snapshot = JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot;
  expect(snapshot).toBe(':shown button : Shown\n: Forced');
  expect(await cli.run('click', 'default', ':shown', '--inline')).toContain('Clicked');
});

test('IDs are shown only as references, unless configured', async ({ cli }) => {
  const html = `<div id=":r1:">React</div><div id="radix-«r2»-content">Radix</div><div id="_r_3_">React 19</div>
    <p>Before <span id="mwAb">inside</span> after</p><section id="0b6e1c1e-7f0e-4a51-9d0b-3a1d2f4c5b6a">Uuid</section>
    <div id="headlessui-menu-12">Menu</div><div id="overview">Overview</div><div id="mwbar-main">Bar</div>
    <button id=":r9:" aria-controls=":r5:">Toggle</button><div id=":r5:">Panel</div>`;
  await cli.open(html);
  const snapshot = async () => JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot;
  expect(await snapshot()).toBe(': React\n: Radix\n: React 19\n: Before inside after\n: Uuid\n: Menu\n: Overview\n: Bar\n::r9: button controls=:r5: : Toggle\n: Panel');
  await cli.run('click', 'default', '::r9:');
  cli.configure('[atml]\nkeep_attrs = ["id"]\n');
  expect(await snapshot()).toContain('id=:r1: : React\n');
  expect(await snapshot()).toContain('\nid=overview : Overview\n');
  expect(await snapshot()).toContain('\n::r9: button controls=');
});

test('hierarchy keeps paragraphs, authors and dates apart without any ID', async ({ cli }) => {
  const comment = (author: string, date: string, id = '') => `<li><div><div style="display:flex;flex-direction:column"><span>${author}</span><span>${date}</span></div></div>
    <p${id}>See <a href="/x">this</a> page.</p><div><div>Likes: 1</div></div></li>`;
  await cli.open(`<div><main><div><h1>Comments</h1><ul>${comment('Ann', '2 days ago')}${comment('Bob', 'Today', ' id="mwDg"')}</ul></div></main></div>`);
  const snapshot = JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot.replace(/:\d+ a/g, ':N a');
  const expected = (author: string, date: string) => ['  li', '    div', `      : ${author}`, `      : ${date}`, '    p', '      : See ', '      :N a : this', '      : page.', '    : Likes: 1'];
  // Wrappers around a single item, or around the whole page, are omitted.
  expect(snapshot).toBe([': Comments', 'ul', ...expected('Ann', '2 days ago'), ...expected('Bob', 'Today')].join('\n'));
});

test('forms are referenced by their ID', async ({ cli }) => {
  await cli.open('<form id="login"><input id="email"><button id="go" type="button">Go</button></form><form><input id="q"></form><form id="twice"></form><form id="twice"><input id="last"></form>');
  const snapshot = JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot;
  expect(snapshot).toMatch(/^:login form\n  :email input\n  :go button : Go\nform\n  :q input\n:\d+ form\n:\d+ form\n  :last input$/);
  expect(JSON.parse(await cli.run('snapshot', 'default', ':login', '--inline', '--json')).snapshot).toBe(':login form\n  :email input\n  :go button : Go');
});

test('code keeps its lines, indentation and spaces', async ({ cli }) => {
  await cli.open(`<pre id="code"><span>if</span> <span>(a)</span> {\n    <b>return</b> 1;\n\n\t// end\n}</pre>
    <div><p style="white-space:pre-line">First\n   second</p><p>Not\n   preformatted</p></div>
    <div><div><i>const</i> <i>x</i> = 1;<br><i>return</i>&nbsp;<i>x</i>;</div><p>End</p></div>`);
  const code = [': if (a) {', ':     return 1;', ':   // end', ': }'];
  expect(JSON.parse(await cli.run('snapshot', 'default', '#code', '--inline', '--json')).snapshot).toBe(code.join('\n'));
  expect(JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot).toBe(['pre', ...code.map(line => '  ' + line),
    'div', '  p', '    : First', '    :    second', '  : Not preformatted',
    'div', '  div', '    : const x = 1;', '    : return x;', '  : End'].join('\n'));
});

test('an editor is a single target, whatever its content', async ({ cli }) => {
  await cli.open('<div id="editor" contenteditable><p>First <b>bold</b></p><p id="second">Second</p></div>');
  const snapshot = JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot;
  expect(snapshot).toBe(':editor\n  : First bold\n  : Second');
  await cli.run('fill', 'default', ':editor', 'Replaced');
  expect(JSON.parse(await cli.run('snapshot', 'default', ':editor', '--inline', '--json')).snapshot).toBe(':editor : Replaced');
});

test('texts side by side share a line, stacked texts do not', async ({ cli }) => {
  const texts = '<span>Ann</span><span>2 days ago</span>';
  await cli.open(`<div style="display:flex">${texts}</div><div style="display:inline-flex">${texts}</div>
    <div style="display:flex;flex-direction:column">${texts}</div><div>${texts.replace('><', '> <')}</div>
    <div style="display:flex">${texts}<button id="reply">Reply</button></div>`);
  expect(JSON.parse(await cli.run('snapshot', 'default', '--inline', '--json')).snapshot)
    .toBe(': Ann2 days ago\n: Ann2 days ago\ndiv\n  : Ann\n  : 2 days ago\n: Ann 2 days ago\ndiv\n  : Ann2 days ago\n  :reply button : Reply');
});

test('--urls shows link destinations only when asked', async ({ cli }) => {
  await cli.open('<a id="docs" href="/docs?q=1">Docs</a><a id="named">Anchor</a>');
  expect(await cli.run('snapshot', 'default', '--inline')).not.toContain('href');
  expect(await cli.run('snapshot', 'default', '--inline', '--urls')).toContain(':docs a href=/docs?q=1 : Docs\na : Anchor');
  expect(await cli.run('find', 'default', 'docs', '--urls')).toContain('href=/docs?q=1');
});

test('--diff prints the changes since the previous snapshot of the document', async ({ cli }) => {
  const html = `<title>Tasks</title><form id="form"><input id="task"></form><ul id="list"><li id="milk">Milk</li><li>Tea</li></ul><button id="add" onclick="
    const item=document.createElement('li');item.id='item';item.textContent=document.querySelector('#task').value;document.querySelector('#list').append(item);
    history.pushState({}, '', '#added')">Add</button>`;
  const opened = await cli.open(html, ['--diff']);
  expect(changes(opened)).toContain('No earlier snapshot');
  const filled = await cli.run('fill', 'default', ':task', 'Eggs', '--diff');
  expect(filled).toMatch(/^ok\n.*\.atml\n### Changes\n/);
  expect(changes(filled)).toBe('  :form form\n-   :task input\n+   :task input value=Eggs');
  expect(changes(await cli.run('snapshot', 'default', '--diff'))).toBe('No changes since the previous snapshot.');
  // Same document after pushState. A chain reports everything since it started.
  expect(changes(await cli.run('click', 'default', ':add', '--then', 'fill', ':task', 'Bread', '--then', 'click', ':add', '--diff')))
    .toBe('  :form form\n-   :task input value=Eggs\n+   :task input value=Bread\n  ul\n+   : Eggs\n+   : Bread');
  expect(JSON.parse(await cli.run('fill', 'default', ':task', '', '--diff', '--json'))).toEqual({
    snapshot: { file: expect.stringMatching(/\.atml$/) }, changes: '  :form form\n-   :task input value=Bread\n+   :task input',
  });
  // Scoped snapshots have their own history.
  expect(changes(await cli.run('snapshot', 'default', '#list', '--diff'))).toContain('No earlier snapshot');
  expect(changes(await cli.run('snapshot', 'default', '#list', '--diff'))).toContain('No changes');
  expect(changes(await cli.run('reload', 'default', '--diff'))).toContain('No earlier snapshot');
  expect((await cli.result('snapshot', 'default', '--diff', '--inline')).error).toContain('cannot be combined with --inline');
  expect((await cli.result('snapshot', 'default', '--diff', '--format=yaml')).error).toContain('requires the atml format');
});

test('--diff keeps the history of the page and of its iframes apart', async ({ cli }) => {
  const frame = cli.url('<main id="inside"><button id="count" onclick="this.textContent=Number(this.textContent)+1">0</button></main>');
  await cli.open(`<h1>Page</h1><iframe id="frame" src="${frame}"></iframe>`);
  await cli.run('snapshot', 'default');
  expect(changes(await cli.run('snapshot', 'default', ':count', '--diff'))).toContain('No earlier snapshot');
  expect(changes(await cli.run('snapshot', 'default', '--diff'))).toBe('No changes since the previous snapshot.');
  expect(changes(await cli.run('click', 'default', ':count', '--diff'))).toContain('+   :count button : 1');
  expect(changes(await cli.run('snapshot', 'default', ':count', '--diff'))).toBe('- :count button : 0\n+ :count button : 1');
  // A new document in the frame ends the history of the frame only.
  await cli.run('eval', 'default', 'new Promise(done => { const frame = document.querySelector("#frame"); frame.onload = () => done(1); frame.src = frame.src; })');
  expect(changes(await cli.run('snapshot', 'default', '--diff'))).toContain('+   :count button : 0');
  expect(changes(await cli.run('snapshot', 'default', ':count', '--diff'))).toContain('No earlier snapshot');
});

test('--diff shows only the dialog that an application opens next to its root', async ({ cli }) => {
  const rows = Array.from({ length: 40 }, (_, i) => `<li><a href="/${i}">Item number ${i}</a> <span>price ${i} euros</span><button>Add</button></li>`).join('');
  await cli.open(`<div id="root"><h1>Shop</h1><ul>${rows}</ul><button id="open" onclick="const dialog=document.createElement('div');
    dialog.setAttribute('role','dialog');dialog.innerHTML='<p>Sure?</p><button id=yes>Yes</button>';document.body.append(dialog)">Open</button></div>`);
  expect(changes(await cli.run('click', 'default', ':open', '--diff'))).toBe('+ div\n+ role=dialog\n+   : Sure?\n+   :yes button : Yes');
  await cli.run('eval', 'default', 'document.querySelector("[role=dialog]").remove()');
  expect(changes(await cli.run('snapshot', 'default', '--diff'))).toBe('- div\n- role=dialog [+2 lines]');
});

test('atml.diff enables changes for actions and --no-diff disables them', async ({ cli }) => {
  cli.configure('[atml]\ndiff = true\n');
  expect(await cli.open('<button id="count" onclick="this.textContent=Number(this.textContent)+1">0</button>')).not.toContain('### Changes');
  expect(changes(await cli.run('click', 'default', ':count'))).toBe('- :count button : 0\n+ :count button : 1');
  expect(await cli.run('click', 'default', ':count', '--no-diff')).not.toContain('### Changes');
  expect(await cli.run('click', 'default', ':count', '--inline')).not.toContain('### Changes');
  expect(await cli.run('snapshot', 'default')).not.toContain('### Changes');
  expect(changes(await cli.run('click', 'default', ':count'))).toBe('- :count button : 3\n+ :count button : 4');
});

test('atml.diff gives the results of --diff for actions without a snapshot', async ({ cli }) => {
  cli.configure('[atml]\ndiff = true\n');
  await cli.open('<input id="name"><button id="ask" onclick="this.textContent=confirm()">Ask</button>');
  const filled = await cli.run('fill', 'default', ':name', 'Ann');
  expect(filled).toMatch(/^ok\n.*\.atml\n### Changes\n/);
  expect(changes(filled)).toBe('- :name input\n+ :name input value=Ann');
  expect(changes(await cli.run('press', 'default', 'Backspace'))).toBe('- :name input value=Ann\n+ :name input value=An');
  await cli.run('click', 'default', ':ask');
  expect(changes(await cli.run('dialog-accept', 'default'))).toBe('- :ask button : Ask\n+ :ask button : true');
  expect(await cli.run('fill', 'default', ':name', 'Bob', '--no-diff')).toBe('ok');
  expect(await cli.run('fill', 'default', ':name', 'Eve', '--inline')).not.toContain('### Snapshot');
  // Commands that only read the page or change its storage are not actions.
  expect(await cli.run('eval', 'default', '1 + 1', '--raw')).toBe('2');
  expect(await cli.run('localstorage-set', 'default', 'a', 'b')).toBe('ok');
});

test('a blocked site is left to the user, without a command to allow it', async ({ cli }) => {
  const url = cli.url('<p>Welcome</p>');
  cli.configure('', []);
  const denied = await cli.result('open', 'default', url);
  expect(denied.exitCode).toBe(1);
  expect(denied.output).toContain('Only the user may change this list');
  const allow = await cli.result('allow', new URL(url).origin);
  expect(allow.exitCode).toBe(1);
  expect(allow.output + allow.error).toContain('Unknown command: allow');
  expect((await cli.result('open', 'default', url)).output).toContain('navigation.allowed_urls');
});
