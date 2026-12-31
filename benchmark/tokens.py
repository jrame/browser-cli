"""Counts tokens in the texts saved by run.cjs (snapshots, scripted).

    pip install tokenizers
    python benchmark/tokens.py path/to/tokenizer.json [directory]

Any Hugging Face tokenizer.json works. Tokens differ between models; the
differences between formats are what matters.
"""
import re
import sys
from collections import defaultdict
from pathlib import Path

from tokenizers import Tokenizer

sys.stdout.reconfigure(encoding='utf-8')
tokenizer = Tokenizer.from_file(sys.argv[1])
directory = Path(sys.argv[2]) if len(sys.argv) > 2 else Path(__file__).parent.parent / '.logs' / 'benchmark' / 'text'


def count(text):
    return len(tokenizer.encode(text, add_special_tokens=False).ids)


def difference(value, reference):
    return f'{(value / reference - 1) * 100:+.0f} %'.replace('-', '−')


tables = defaultdict(lambda: defaultdict(dict))
for file in sorted(directory.glob('*.txt')):
    # <table>.<row>.<column>.txt
    table, row, column = file.stem.split('.')
    text = file.read_text(encoding='utf-8')
    tables[table][row][column] = count(text)
    if column == 'upstream' and table != 'scripted':
        tables[table][row]['no-urls'] = count(re.sub(r'(?m)^\s*- /url:.*\n', '', text))

for table, rows in tables.items():
    if len(rows) > 1:
        columns = next(iter(rows.values()))
        rows['**Total**'] = {column: sum(row[column] for row in rows.values()) for column in columns}
    print(f'\n### {table}, in tokens\n')
    others = ['diff'] if table == 'scripted' else ['no-urls']
    if table == 'scripted':
        print('| Task | Upstream | `browser` | `browser --diff` | `browser` | `--diff` |\n|---|---:|---:|---:|---:|---:|')
    else:
        print('| Page | Upstream | Without URLs | `browser` | Difference | Without URLs |\n|---|---:|---:|---:|---:|---:|')
    for name, row in rows.items():
        other = row[others[0]]
        middle = [row['browser'], other] if table == 'scripted' else [other, row['browser']]
        last = difference(other, row['upstream']) if table == 'scripted' else difference(row['browser'], other)
        print('| ' + ' | '.join(map(str, [name, row['upstream'], *middle, difference(row['browser'], row['upstream']), last])) + ' |')
