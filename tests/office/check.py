"""Lets LibreOffice calculate every exported workbook from scratch and compares each cell with the result
the app has stored in it. Changes a rate and an amount and sees whether the report follows. Then opens
the slides and counts them.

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


def changed(path):
    """A copy in which somebody has typed a rate of 2 for the Swiss franc, and 1,000 more into an original amount."""
    book = load_workbook(path)
    sheet, cell = re.sub("['$]", '', book.defined_names['Rate_CHF'].attr_text).split('!')
    book[sheet][cell] = 2
    book['Umsatz Nord November 2026']['G5'].value += 1000
    copy = work / 'bare' / 'changed.xlsx'
    book.save(copy)
    return copy


def follows(path):
    """Report and reconciliation have to follow both changes, and still have to agree with the clean table."""
    old, new = load_workbook(path, data_only=True), load_workbook(work / 'xlsx' / 'changed.xlsx', data_only=True)
    amount = lambda book, name: next(row[1] for row in book['Report'].iter_rows(values_only=True) if row[0] == name)
    francs = sum(c.value for (c,) in old['Sales Switzerland 11-2026']['G5:G28'])
    wanted = amount(old, 'Total') + 1000 - amount(old, 'Schweiz') + 2 * francs
    lines = [row[1] for row in new['Reconciliation'].iter_rows(values_only=True) if isinstance(row[1], (int, float))]
    return abs(amount(new, 'Total') - wanted) < 0.005 and abs(lines[-2] - wanted) < 0.005 and lines[-1] == 0 and new['Report']['A3'].value != old['Report']['A3'].value


books, decks = sorted(folder.glob('*.xlsx')), sorted(folder.glob('*.pptx'))
copies = [without_results(p) for p in books]
sample = next((p for p in books if p.name == 'november en.xlsx'), None)
if sample:
    copies.append(changed(sample))
jobs = [(i, 'xlsx', copies[i::3]) for i in range(3)] + [(3, 'pdf', decks)]
with ThreadPoolExecutor(4) as pool:
    list(pool.map(convert, [j for j in jobs if j[2]]))

results = [compare(p) for p in books]
wrong = [line for _, lines in results for line in lines]
print(f'{len(books)} workbooks, {sum(n for n, _ in results)} formulas calculated by LibreOffice, {len(wrong)} differ from the app')
print('\n'.join(wrong[:20]))
if sample:
    good = follows(sample)
    print('After a new exchange rate and a new amount, everything follows' if good else '  november en.xlsx does not follow a change')
    wrong += [] if good else [sample.name]
for deck in decks:
    slides = sum(1 for n in zipfile.ZipFile(deck).namelist() if re.fullmatch(r'ppt/slides/slide\d+\.xml', n))
    pages = len(re.findall(rb'/Type\s*/Page\b', (work / 'pdf' / f'{deck.stem}.pdf').read_bytes()))
    if pages != slides:
        wrong.append(deck.name)
        print(f'  {deck.name}: {slides} slides, {pages} pages')
print(f'{len(decks)} presentations opened')
sys.exit(1 if wrong else 0)
