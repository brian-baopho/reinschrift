"""Lets LibreOffice calculate every exported workbook from scratch and compares each cell with the result
the app has stored in it. Then opens the slides and counts them.

    python3 tests/office/check.py <folder with the exported files>
"""
import pathlib
import re
import subprocess
import sys
import tempfile
import zipfile
from concurrent.futures import ThreadPoolExecutor

from openpyxl import load_workbook

folder = pathlib.Path(sys.argv[1])
work = pathlib.Path(tempfile.mkdtemp(prefix='office-'))


def without_results(path):
    """A copy that knows the formulas and none of their results."""
    copy = work / 'bare' / path.name
    copy.parent.mkdir(exist_ok=True)
    with zipfile.ZipFile(path) as old, zipfile.ZipFile(copy, 'w', zipfile.ZIP_DEFLATED) as new:
        for name in old.namelist():
            data = old.read(name)
            new.writestr(name, re.sub(rb'(</f>)<v>[^<]*</v>', rb'\1', data) if name.startswith('xl/worksheets/sheet') else data)
    return copy


def convert(job):
    number, kind, files = job
    subprocess.run(['soffice', f'-env:UserInstallation=file://{work}/profile-{number}', '--headless', '--convert-to', kind, '--outdir', str(work / kind)] + [str(f) for f in files],
                   check=True, capture_output=True, timeout=600)


def same(a, b):
    if isinstance(a, (int, float)) and isinstance(b, (int, float)):
        return abs(a - b) < 1e-9 * max(1, abs(a))
    return str(a).replace(',', '.') == str(b).replace(',', '.')


def compare(path):
    formulas, stored, fresh = load_workbook(path), load_workbook(path, data_only=True), load_workbook(work / 'xlsx' / path.name, data_only=True)
    count, wrong = 0, []
    for sheet in formulas.worksheets:
        for cell in (c for row in sheet.iter_rows() for c in row if c.data_type == 'f'):
            count += 1
            old, new = stored[sheet.title][cell.coordinate], fresh[sheet.title][cell.coordinate]
            a, b = (getattr(v, 'isoformat', lambda: v)() for v in (old.value, new.value))
            if new.data_type == 'e' or not same(a, b):
                wrong.append(f'  {path.name} {sheet.title}!{cell.coordinate}: stored {a!r}, calculated {b!r}, {str(cell.value)[:140]}')
    return count, wrong


books, decks = sorted(folder.glob('*.xlsx')), sorted(folder.glob('*.pptx'))
copies = [without_results(p) for p in books]
jobs = [(i, 'xlsx', copies[i::3]) for i in range(3)] + [(3, 'pdf', decks)]
with ThreadPoolExecutor(4) as pool:
    list(pool.map(convert, [j for j in jobs if j[2]]))

results = [compare(p) for p in books]
wrong = [line for _, lines in results for line in lines]
print(f'{len(books)} workbooks, {sum(n for n, _ in results)} formulas calculated by LibreOffice, {len(wrong)} differ from the app')
print('\n'.join(wrong[:20]))
for deck in decks:
    slides = sum(1 for n in zipfile.ZipFile(deck).namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml', n))
    pages = len(re.findall(rb'/Type\s*/Page\b', (work / 'pdf' / f'{deck.stem}.pdf').read_bytes()))
    if pages != slides:
        wrong.append(deck.name)
        print(f'  {deck.name}: {slides} slides, {pages} pages')
print(f'{len(decks)} presentations opened')
sys.exit(1 if wrong else 0)
