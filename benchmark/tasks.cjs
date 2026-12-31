// Each task has a prompt for agents, scripted steps, and a check of the result
// recorded by the page. In steps, a target is matched in the current snapshot:
// `yaml` in upstream snapshots, `atml` in this fork's.
const { isDeepStrictEqual } = require('util');

const button = name => ({
  yaml: new RegExp(`button "${name}"[^\\n]*\\[ref=(\\w+)\\]`),
  atml: new RegExp(`^ *(:\\S+) button.*(?:label="?${name}"?| : ${name})$`, 'm'),
});
const field = (name, id) => ({
  yaml: new RegExp(`(?:textbox|combobox|checkbox) "${name}"[^\\n]*\\[ref=(\\w+)\\]`),
  atml: new RegExp(`^ *(:${id}) (?:input|select)`, 'm'),
});

module.exports = [
  {
    name: 'cart', path: '/shop',
    prompt: 'Add the "Pro Keyboard" and then the "Travel Vase" to the cart.',
    steps: [['click', button('Add Pro Keyboard to cart')], ['click', button('Add Travel Vase to cart')]],
    check: state => isDeepStrictEqual(state.cart, ['Pro Keyboard', 'Travel Vase']),
  },
  {
    name: 'subscribe', path: '/articles',
    prompt: 'Subscribe with the button at the end of the article.',
    steps: [['click', button('Subscribe')]],
    check: state => state.subscribed === true,
  },
  {
    name: 'archive', path: '/orders',
    prompt: 'Archive order #1042 and confirm.',
    steps: [['click', button('Archive order 1042')], ['click', button('Archive')]],
    check: state => state.archived === 1042,
  },
  {
    name: 'tasks', path: '/tasks',
    prompt: 'Add a task named "Water the plants", then mark that new task as done.',
    steps: [
      ['fill', field('New task', 'task'), 'Water the plants'],
      ['click', button('Add')],
      ['check', { yaml: /checkbox "Water the plants"[^\n]*\[ref=(\w+)\]/, atml: /(:\S+) input[^\n]*\n[^\n]*Water the plants/ }],
    ],
    check: state => state.tasks?.length === 26 && state.tasks.filter(task => task.done).length === 1 &&
      isDeepStrictEqual(state.tasks.at(-1), { text: 'Water the plants', done: true }),
  },
  {
    name: 'checkout', path: '/checkout',
    prompt: 'Place an order for Ada Martin, ada@example.com, delivered to France, with gift wrap.',
    steps: [
      ['fill', field('Full name', 'name'), 'Ada Martin'],
      ['fill', field('Email', 'email'), 'ada@example.com'],
      ['select', field('Country', 'country'), 'France'],
      ['check', field('Gift wrap', 'gift')],
      ['click', button('Place order')],
    ],
    check: state => isDeepStrictEqual(state.order, { name: 'Ada Martin', email: 'ada@example.com', country: 'France', gift: true }),
  },
];
