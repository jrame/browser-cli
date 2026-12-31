// Local pages with typical markup, and a record of what was done to them.
// They never change with the network, so runs are comparable.
const http = require('http');

const products = ['Kettle', 'Toaster', 'Blender', 'Desk lamp', 'Notebook', 'Backpack', 'Water bottle', 'Headphones', 'Keyboard', 'Mouse', 'Monitor', 'Webcam', 'Chair', 'Bookshelf', 'Rug', 'Mirror', 'Clock', 'Vase', 'Candle', 'Blanket']
    .flatMap(name => ['Classic', 'Travel', 'Pro'].map(line => `${line} ${name}`));
const icon = title => `<svg viewBox="0 0 24 24" width="16" height="16">${title && `<title>${title}</title>`}<path d="M4 4h16v16H4z"/></svg>`;
const shell = (title, body, script = '') => `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<style>body{font:14px sans-serif;margin:0}main{padding:16px}.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}[hidden]{display:none}</style></head><body>
<header class="site-header"><a href="/" aria-label="Home">${icon('')}</a><nav class="nav-main"><ul>${['Shop', 'Articles', 'Orders', 'Tasks'].map(item => `<li class="nav-item"><a class="nav-link" href="/${item.toLowerCase()}">${item}</a></li>`).join('')}</ul></nav></header>
<main>${body}</main><footer class="site-footer"><p>Benchmark fixture</p></footer>
<script>const record=(key,value)=>fetch('/state',{method:'POST',body:JSON.stringify({key,value})});${script}</script></body></html>`;

const pages = {
  '/shop': shell('Shop', `<h1>Shop</h1><p id="cart" role="status">Cart: empty</p><div class="grid">${products.map((name, i) => `
<article class="card"><div class="card-media"><img src="data:," alt="${name}"></div><div class="card-body"><h2><a href="/shop/item-${i}">${name}</a></h2>
<p class="price"><span>${10 + i}</span><span>.90 €</span></p><button class="btn btn-icon" onclick="add('${name}')">${icon(`Add ${name} to cart`)}</button></div></article>`).join('')}</div>`,
  `const cart=[];function add(name){cart.push(name);document.querySelector('#cart').textContent='Cart: '+cart.join(', ');record('cart',cart)}`),

  '/articles': shell('History of tea', `<article><h1>History of tea</h1>${Array.from({ length: 40 }, (_, i) => `<p>
Tea was traded along <a href="/articles/route-${i}" title="Route ${i}">route ${i}</a> by merchants who also carried <a href="/articles/silk-${i}" title="Silk">silk</a> and porcelain,
and records from year ${1200 + i * 10} describe its <b>preparation</b> in detail.<sup><a href="#note-${i}">[${i}]</a></sup></p>`).join('')}
<button id="subscribe" onclick="record('subscribed',true);this.textContent='Subscribed'">Subscribe</button></article>`),

  '/orders': shell('Orders', `<h1>Orders</h1><table><thead><tr><th>Order</th><th>Customer</th><th>Status</th><th>Actions</th></tr></thead><tbody>${Array.from({ length: 80 }, (_, i) => `
<tr><td><a href="/orders/${1000 + i}">#${1000 + i}</a></td><td>Customer ${i}</td><td><span class="badge ${i % 3 ? 'active' : 'closed'}">${i % 3 ? 'Paid' : 'Refunded'}</span></td>
<td><button class="btn" title="Archive order ${1000 + i}" onclick="archive(this,${1000 + i})">${icon('')}</button></td></tr>`).join('')}</tbody></table>
<div id="confirm" role="dialog" aria-label="Confirm" hidden><p>Archive this order?</p><button id="yes">Archive</button></div>`,
  `function archive(button,id){const dialog=document.querySelector('#confirm');dialog.hidden=false;document.querySelector('#yes').onclick=()=>{dialog.hidden=true;button.closest('tr').remove();record('archived',id)}}`),

  '/tasks': shell('Tasks', `<h1>Tasks</h1><form id="new"><label for="task">New task</label><input id="task"><button id="add">Add</button></form>
<ul id="list">${Array.from({ length: 25 }, (_, i) => `<li><label><input type="checkbox" onchange="save()"> <span>Task ${i + 1}</span></label></li>`).join('')}</ul>`,
  `const items=()=>[...document.querySelectorAll('#list li')].map(li=>({text:li.textContent.trim(),done:li.querySelector('input').checked}));
const save=()=>record('tasks',items());document.querySelector('#new').onsubmit=event=>{event.preventDefault();const input=document.querySelector('#task');
const li=document.createElement('li');li.innerHTML='<label><input type="checkbox" onchange="save()"> <span></span></label>';li.querySelector('span').textContent=input.value;document.querySelector('#list').append(li);input.value='';save()}`),

  '/checkout': shell('Checkout', `<h1>Checkout</h1><form id="form"><fieldset><legend>Contact</legend>
<label for="name">Full name</label><input id="name" autocomplete="name"><label for="email">Email</label><input id="email" type="email"></fieldset>
<fieldset><legend>Delivery</legend><label for="country">Country</label><select id="country">${['Belgium', 'Canada', 'France', 'Germany', 'Italy', 'Japan', 'Spain'].map(name => `<option>${name}</option>`).join('')}</select>
<label><input type="checkbox" id="gift"> Gift wrap</label></fieldset><button id="submit">Place order</button></form><p id="result" role="status"></p>`,
  `document.querySelector('#form').onsubmit=event=>{event.preventDefault();const value=id=>document.querySelector('#'+id).value;
record('order',{name:value('name'),email:value('email'),country:value('country'),gift:document.querySelector('#gift').checked});document.querySelector('#result').textContent='Thank you, '+value('name')}`),
};

async function startApp() {
  const state = {};
  const server = http.createServer((request, response) => {
    if (request.method === 'POST' && request.url === '/state') {
      let body = '';
      request.on('data', data => body += data);
      request.on('end', () => {
        const { key, value } = JSON.parse(body);
        state[key] = value;
        response.end();
      });
      return;
    }
    const html = pages[new URL(request.url, 'http://localhost').pathname];
    response.writeHead(html ? 200 : 404, { 'Content-Type': 'text/html; charset=utf-8' });
    response.end(html ?? 'Not found');
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    state,
    stop: () => {
      server.closeAllConnections();
      return new Promise(resolve => server.close(resolve));
    },
  };
}

module.exports = { startApp, paths: Object.keys(pages) };
