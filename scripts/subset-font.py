"""Builds the single web font subset used by the game (public/art/fonts).

Collects every character that appears in index.html and src/, adds printable
ASCII, common punctuation/symbols and the full GB2312 hanzi set (6,763 chars)
so future UI copy stays covered without shipping the 7 MB source font, then
runs fonttools to emit a compact woff2.

Requires: pip install fonttools brotli
Usage:    python scripts/subset-font.py [--ttf]
"""
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC_FONT = ROOT.parent / 'assets' / 'fonts' / 'fusion-pixel-12px-monospaced-zh_hans.ttf'
OUT_BASE = ROOT / 'public' / 'art' / 'fonts' / 'fusion-pixel-12px-monospaced-zh_hans'

EXTRA = (
    '，。、；：？！“”‘’（）【】《》〈〉「」『』…—–·•×÷±≈≠≤≥−→←↑↓'
    '★☆●○◆◇■□▲△▶▷◀◁％＋－￥¥°℃'
)


def collect_chars() -> set[str]:
    chars: set[str] = {chr(c) for c in range(0x20, 0x7F)}
    chars.update(EXTRA)
    sources = [ROOT / 'index.html']
    for pat in ('*.ts', '*.css'):
        sources.extend((ROOT / 'src').rglob(pat))
    for path in sources:
        for ch in path.read_text(encoding='utf-8', errors='ignore'):
            if ord(ch) > 0x7F:
                chars.add(ch)
    for hi in range(0xB0, 0xF8):
        for lo in range(0xA1, 0xFF):
            try:
                chars.add(bytes([hi, lo]).decode('gb2312'))
            except UnicodeDecodeError:
                pass
    return chars


def main() -> int:
    if not SRC_FONT.exists():
        print(f'[font] source missing: {SRC_FONT}')
        return 1
    chars = collect_chars()
    want_ttf = '--ttf' in sys.argv[1:]
    flavors = [('woff2', '.woff2')] + ([('ttf', '.ttf')] if want_ttf else [])
    with tempfile.TemporaryDirectory() as td:
        txt = pathlib.Path(td) / 'chars.txt'
        txt.write_text(''.join(sorted(chars)), encoding='utf-8')
        for flavor, ext in flavors:
            out = OUT_BASE.with_suffix(ext)
            out.parent.mkdir(parents=True, exist_ok=True)
            cmd = [
                sys.executable, '-m', 'fontTools.subset', str(SRC_FONT),
                f'--text-file={txt}', f'--output-file={out}',
                '--layout-features=*', '--name-IDs=*', '--drop-tables+=DSIG',
            ]
            if flavor == 'woff2':
                cmd.append('--flavor=woff2')
            subprocess.run(cmd, check=True, capture_output=True)
            print(f'[font] {len(chars)} chars -> {out.name}: {out.stat().st_size / 1024:.0f} KB '
                  f'(source {SRC_FONT.stat().st_size / 1024 / 1024:.2f} MB)')
    return 0


if __name__ == '__main__':
    sys.exit(main())
