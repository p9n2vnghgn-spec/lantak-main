"""Remove CSS that provably cannot apply, without changing what renders.

1. Selectors that use a class name appearing nowhere in src/ (prototype leftovers). Dynamic class
   prefixes in template strings (`t-${tone}`) count as used.
2. Declarations overridden later by the same property on the exact same selector list in the same
   @media/@supports context (unless the later one is !important-weaker, or uses a newer value the
   earlier one may be a fallback for).
3. Rules and at-rules left empty.

Usage: pip install tinycss2 && python3 scripts/prune-css.py src/app/globals.css
"""
import pathlib, re, sys
import tinycss2

ROOT = pathlib.Path(__file__).resolve().parent.parent
path = pathlib.Path(sys.argv[1])
src_text = '\n'.join(p.read_text() for p in (ROOT / 'src').rglob('*.ts*'))
words = set(re.findall(r'[A-Za-z_][\w-]*', src_text))
prefixes = set(re.findall(r'([A-Za-z_][\w-]*-)\$\{', src_text))
FALLBACK_SENSITIVE = re.compile(r'dvh|svh|lvh|linear\(|color-mix|clamp\(|:is\(|:has\(|backdrop|@container|anchor', re.I)

def class_used(c): return c in words or any(c.startswith(p) for p in prefixes)

def keep_selector(sel):
    return all(class_used(c) for c in re.findall(r'\.([A-Za-z_][\w-]*)', re.sub(r'\[[^\]]*\]|"[^"]*"|\'[^\']*\'', '', sel)))

def split_list(sel):
    out, depth, cur = [], 0, ''
    for ch in sel:
        if ch in '([': depth += 1
        if ch in ')]': depth -= 1
        if ch == ',' and depth == 0: out.append(cur.strip()); cur = ''
        else: cur += ch
    out.append(cur.strip()); return [s for s in out if s]

stats = {'selectors': 0, 'decls': 0, 'rules': 0}

def walk(nodes, ctx):
    """Returns list of items: ('raw', text) | ('rule', ctx, sels, decls) | ('at', prelude, children)."""
    items = []
    for n in nodes:
        if n.type == 'comment': items.append(('raw', f'/*{n.value}*/'))
        elif n.type == 'whitespace': continue
        elif n.type == 'qualified-rule':
            sels = split_list(tinycss2.serialize(n.prelude).strip())
            body = tinycss2.parse_declaration_list(n.content, skip_comments=True, skip_whitespace=True)
            decls = [(d.lower_name, tinycss2.serialize(d.value).strip(), d.important) for d in body if d.type == 'declaration']
            kept = [s for s in sels if keep_selector(s)]
            stats['selectors'] += len(sels) - len(kept)
            if kept: items.append(('rule', ctx, kept, decls))
            else: stats['rules'] += 1
        elif n.type == 'at-rule':
            prelude = f'@{n.at_keyword}{tinycss2.serialize(n.prelude)}'.strip()
            if n.lower_at_keyword in ('media', 'supports') and n.content is not None:
                items.append(('at', prelude, walk(tinycss2.parse_rule_list(n.content, skip_comments=False, skip_whitespace=True), ctx + (prelude,))))
            else: items.append(('raw', tinycss2.serialize([n])))
    return items

def flat(items):
    for it in items:
        if it[0] == 'rule': yield it
        elif it[0] == 'at': yield from flat(it[2])

sheet = tinycss2.parse_stylesheet(path.read_text(), skip_comments=False, skip_whitespace=True)
tree = walk(sheet, ())
rules = list(flat(tree))
# 2. overridden declarations: same ctx + same selector list + same property, later wins
for i, (_, ctx, sels, decls) in enumerate(rules):
    key = (ctx, tuple(sels))
    later = [r for r in rules[i + 1:] if (r[1], tuple(r[2])) == key]
    if not later: continue
    keep = []
    for name, val, imp in decls:
        over = [v for r in later for (n, v, im) in r[3] if n == name and (im or not imp)]
        if over and not any(FALLBACK_SENSITIVE.search(v) for v in over) and not name.startswith('--'):
            stats['decls'] += 1
        else: keep.append((name, val, imp))
    decls[:] = keep

def emit(items, indent=''):
    out = []
    for it in items:
        if it[0] == 'raw': out.append(indent + it[1])
        elif it[0] == 'rule':
            if not it[3]: stats['rules'] += 1; continue
            out.append(indent + ','.join(it[2]) + '{' + ';'.join(f'{n}:{v}{" !important" if imp else ""}' for n, v, imp in it[3]) + '}')
        else:
            inner = emit(it[2], indent + '  ')
            if any(not l.strip().startswith('/*') for l in inner): out.append(indent + it[1] + '{\n' + '\n'.join(inner) + '\n' + indent + '}')
            else: stats['rules'] += 1
    return out

before = path.stat().st_size
path.write_text('\n'.join(emit(tree)) + '\n')
print(f"removed {stats['selectors']} dead selectors, {stats['decls']} overridden declarations, {stats['rules']} empty rules; {before // 1024} KB -> {path.stat().st_size // 1024} KB")
