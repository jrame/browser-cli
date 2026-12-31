# Benchmark

Compares `browser` with the upstream Playwright CLI that it is based on
(v0.1.22, taken from the Git history of this repository). Both use the same
Chromium and open the same local pages: a shop, an article, a table of orders, a
task list and a form. The pages record what was done to them, so that success is
checked on the result and not on what an agent reports.

```bash
node benchmark/run.cjs snapshots
node benchmark/run.cjs scripted
node benchmark/run.cjs agent --model=sonnet --repeat=3
python benchmark/tokens.py path/to/tokenizer.json
```

Build the engine and install Chromium first. Details are saved under
`.logs/benchmark/`. `run.cjs` reports characters; `tokens.py` counts the tokens of
the texts that it saved, which is what a model reads. It needs
`pip install tokenizers` and the `tokenizer.json` of a model.

## Results

Windows 10, Node.js 24.13.0, headless Chromium, 2026-12-31. Tokens are counted with
the tokenizer of Qwen3.5-27B. With the one of Gemma 4 31B, the differences are
within 6 points. The tokenizer of Claude is not public, so it was not measured.

### Snapshots

| Page | Upstream | Without URLs | `browser` | Difference | Without URLs |
|---|---:|---:|---:|---:|---:|
| articles | 7193 | 5664 | 3065 | −57 % | −46 % |
| checkout | 508 | 469 | 306 | −40 % | −35 % |
| orders | 11007 | 9928 | 4724 | −57 % | −52 % |
| shop | 8647 | 7898 | 3070 | −64 % | −61 % |
| tasks | 1636 | 1597 | 766 | −53 % | −52 % |
| **Total** | 28991 | 25556 | 11931 | −59 % | −53 % |

The command takes 102 to 119 ms, and 362 to 397 ms upstream. Most of the
difference is the start of the command, not the capture.

### Scripted tasks

Tokens to read to complete each task. The last two columns compare with upstream.

| Task | Upstream | `browser` | `browser --diff` | `browser` | `--diff` |
|---|---:|---:|---:|---:|---:|
| archive | 29846 | 14161 | 4978 | −53 % | −83 % |
| cart | 26359 | 9328 | 3237 | −65 % | −88 % |
| checkout | 1889 | 959 | 603 | −49 % | −68 % |
| subscribe | 13806 | 6023 | 3077 | −56 % | −78 % |
| tasks | 3288 | 1518 | 895 | −54 % | −73 % |
| **Total** | 75188 | 31989 | 12790 | −57 % | −83 % |

### Public pages

Measured once, so these change with the sites, and before IDs were limited to
references and preformatted text kept its lines. "Upstream" is the YAML format of
this fork, which is the upstream one.

| Page | Upstream | Without URLs | `browser` | Difference | Without URLs |
|---|---:|---:|---:|---:|---:|
| github | 22790 | 17120 | 9537 | −58 % | −44 % |
| govuk | 6088 | 5157 | 2617 | −57 % | −49 % |
| hackernews | 14092 | 10554 | 5829 | −59 % | −45 % |
| mdn | 11243 | 8074 | 7286 | −35 % | −10 % |
| playwright | 9017 | 7530 | 5299 | −41 % | −30 % |
| wikipedia | 41903 | 32188 | 25205 | −40 % | −22 % |
| **Total** | 105133 | 80623 | 55773 | −47 % | −31 % |

## How to read them

- **Snapshots** are complete, with default options. Upstream snapshots include
  link URLs and ATML does not, hence the column without URLs.
- **Scripted tasks** run the same commands with both CLIs. They count the output
  of the commands and each snapshot in full, except after `--diff`, where only
  the printed changes count. An agent that searches the saved snapshot instead of
  reading it would read less with either CLI.
- The local pages were written for this benchmark. The gain is smaller on long
  texts with few controls, such as MDN.

## Agent tasks

`agent` gives each task to Claude Code, once with each CLI and its bundled skill,
and reports success, turns, tokens, cost and time. It needs the `claude` command,
uses your account and is billed to it: the defaults make 30 runs. Use
`--task=<name>` and `--repeat=1` for a small trial.

**No results are published yet**: this mode has not been run to completion.
