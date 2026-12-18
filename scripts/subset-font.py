"""Builds the subset web fonts used by the game (public/art/fonts).

Collects every character that appears in index.html, src/ (*.ts, *.css, *.json),
adds printable ASCII, common punctuation/symbols, Japanese kana, and the full
GB2312 hanzi set (6,763 chars) so runtime i18n copy stays covered without shipping
multi-10MB fonts, then uses fonttools + instancer to emit compact .woff2 files.

Requires: pip install fonttools brotli
Usage:    python scripts/subset-font.py [--ttf]
"""
import pathlib
import subprocess
import sys
import tempfile

ROOT = pathlib.Path(__file__).resolve().parent.parent
FONT_DIR = ROOT.parent / 'assets' / 'fonts'
OUT_DIR = ROOT / 'public' / 'art' / 'fonts'

EXTRA = (
    '，。、；：？！“”‘’（）【】《》〈〉「」『』…—–·•×÷±≈≠≤≥−→←↑↓'
    '★☆●○◆◇■□▲△▶▷◀◁％＋－￥¥°℃'
)

TARGETS = [
    {
        'src': FONT_DIR / 'fusion-pixel-12px-monospaced-zh_hans.ttf',
        'out': OUT_DIR / 'fusion-pixel-12px-monospaced-zh_hans',
        'wght': None,
        'required': True,
    },
    {
        'src': FONT_DIR / 'NotoSansSC-VF.ttf',
        'out': OUT_DIR / 'NotoSansSC-Medium',
        'wght': 500,
        'required': False,
    },
    {
        'src': FONT_DIR / 'NotoSerifSC-VF.ttf',
        'out': OUT_DIR / 'NotoSerifSC-Bold',
        'wght': 700,
        'required': False,
    },
]


def collect_chars() -> set[str]:
    chars: set[str] = {chr(c) for c in range(0x20, 0x7F)}
    chars.update(EXTRA)
    # Include Hiragana & Katakana so Japanese locale renders cleanly
    chars.update(chr(c) for c in range(0x3040, 0x30FF))
    sources = [ROOT / 'index.html']
    for pat in ('*.ts', '*.css', '*.json'):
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


def subset_one(src_path: pathlib.Path, out_base: pathlib.Path, txt_path: pathlib.Path, wght: int | None, want_ttf: bool) -> None:
    effective_src = src_path
    tmp_static: pathlib.Path | None = None
    if wght is not None:
        from fontTools.ttLib import TTFont
        from fontTools.varLib.instancer import instantiateVariableFont
        vf = TTFont(str(src_path))
        inst = instantiateVariableFont(vf, {'wght': wght})
        tmp_static = txt_path.parent / f'{out_base.name}_inst.ttf'
        inst.save(str(tmp_static))
        effective_src = tmp_static

    flavors = [('woff2', '.woff2')] + ([('ttf', '.ttf')] if want_ttf else [])
    for flavor, ext in flavors:
        out = out_base.with_suffix(ext)
        out.parent.mkdir(parents=True, exist_ok=True)
        cmd = [
            sys.executable, '-m', 'fontTools.subset', str(effective_src),
            f'--text-file={txt_path}', f'--output-file={out}',
            '--layout-features=*', '--name-IDs=*', '--drop-tables+=DSIG',
        ]
        if flavor == 'woff2':
            cmd.append('--flavor=woff2')
        subprocess.run(cmd, check=True, capture_output=True)
        print(f'[font] -> {out.name}: {out.stat().st_size / 1024:.0f} KB '
              f'(source {src_path.stat().st_size / 1024 / 1024:.2f} MB)')


def main() -> int:
    chars = collect_chars()
    want_ttf = '--ttf' in sys.argv[1:]
    with tempfile.TemporaryDirectory() as td:
        txt = pathlib.Path(td) / 'chars.txt'
        txt.write_text(''.join(sorted(chars)), encoding='utf-8')
        for tgt in TARGETS:
            src = tgt['src']
            if not src.exists():
                if tgt['required']:
                    print(f'[font] required source missing: {src}')
                    return 1
                print(f'[font] optional OFL font not present, skipping: {src.name}')
                continue
            subset_one(src, tgt['out'], txt, tgt['wght'], want_ttf)
    return 0


if __name__ == '__main__':
    sys.exit(main())
