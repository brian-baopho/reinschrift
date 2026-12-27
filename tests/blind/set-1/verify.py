#!/usr/bin/env python3
"""Checks blind set 1 from the outside.

Reads the finished files again (openpyxl and csv only), takes the decisions from
human.md, works out the month and compares everything with key.json to the cent.
Does not use make.py. Exit code 0 = everything agrees.

    python3 verify.py
"""
import collections
import csv
import datetime as dt
import json
import re
import sys
from decimal import Decimal as Dec, ROUND_HALF_UP
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent
FILES = ROOT / "files"
KEY = json.loads((ROOT / "key.json").read_text(encoding="utf-8"))
HUMAN = (ROOT / "human.md").read_text(encoding="utf-8")
problems = []


def check(ok, text):
    if not ok:
        problems.append(text)


def cents(x):
    return Dec(x).quantize(Dec("0.01"), rounding=ROUND_HALF_UP)


def dec(x):
    return Dec(repr(x)) if isinstance(x, float) else Dec(str(x))


def said(pattern):
    m = re.search(pattern, HUMAN)
    if not m:
        sys.exit(f"human.md has no line for: {pattern}")
    return m.group(1)


# ------------------------------------------------------------ reading the files
def sheet(name, title=None):
    wb = openpyxl.load_workbook(FILES / name, data_only=True)
    return wb[title] if title else wb.worksheets[0]


def find_header(ws, *words):
    for row in ws.iter_rows(min_row=1, max_row=12):
        texts = [str(c.value or "").strip() for c in row]
        if all(w in texts for w in words):
            return row[0].row, {t: i + 1 for i, t in enumerate(texts) if t}
    raise SystemExit(f"no header with {words} in {ws.title}")


def german(s):
    """1.234,56 and 1.234,56- (minus behind the number)"""
    s = s.strip()
    neg = s.endswith("-") or s.startswith("-")
    return (-1 if neg else 1) * Dec(s.strip("-").replace(".", "").replace(",", "."))


def as_date(v):
    if isinstance(v, dt.datetime):
        return v.date()
    if isinstance(v, str):
        for f in ("%d.%m.%Y", "%d.%m.%y"):
            try:
                return dt.datetime.strptime(v, f).date()
            except ValueError:
                pass
    return None


def read_xlsx(name, head, cols, title=None, header_row=None):
    ws = sheet(name, title)
    if header_row is None:
        header_row, at = find_header(ws, *head)
    else:
        at = {str(c.value).strip(): c.column for c in ws[header_row] if c.value is not None}
        at.update({str(c.value).strip(): c.column for c in ws[header_row - 1] if c.value is not None})
    out = []
    for r in range(header_row + 1, ws.max_row + 1):
        rec = {k: ws.cell(r, at[h]).value for k, h in cols.items()}
        rec.update(row=r, file=name, hidden=bool(ws.row_dimensions[r].hidden))
        out.append(rec)
    return out


NORD, SUED = "Umsatzliste Nord März 2026.xlsx", "Umsatz Süd 03_2026 neu.xlsx"
SUED_OLD, WEST = "Umsatz Süd 03_2026.xlsx", "Fakturaliste_West_Maerz.xlsx"
EXPORT, OST, FEB = "Export_invoices_March_2026.xlsx", "umsatz_ost_202603.csv", "Umsatzbericht Februar 2026.xlsx"
check(sorted(p.name for p in FILES.iterdir()) == sorted([NORD, SUED, SUED_OLD, WEST, EXPORT, OST, FEB]), "unexpected files")

nord_all = read_xlsx(NORD, ["RE-Nr.", "Kunde"], dict(inv="RE-Nr.", date="RE-Datum", no="Kd.-Nr.", name="Kunde", city="Ort",
                     text="Bezeichnung", qty="Menge", price="EP netto", amount="Gesamt netto", remark="Bemerkung"))
sued_cols = dict(inv="Rechnung", date="Datum", name="Firma", text="Leistung / Ware", qty="Anzahl",
                 price="Preis je Einheit", amount="Nettoumsatz", remark="Info")
sued_new = read_xlsx(SUED, ["Rechnung", "Firma"], sued_cols)
sued_old = read_xlsx(SUED_OLD, ["Rechnung", "Firma"], sued_cols)
west_all = read_xlsx(WEST, None, dict(inv="Nr.", date="Datum", name="Name", city="Ort", text="Text", qty="Anz.",
                     price="à netto", amount="Rg.-Betrag", remark="Vermerk"), header_row=4)
export_all = read_xlsx(EXPORT, ["Invoice", "Customer"], dict(inv="Invoice", date="Date", name="Customer", city="Country",
                       text="Description", qty="Qty", price="Unit price", cur="Curr.", amount="Amount", remark="Comments"))

raw = (FILES / OST).read_bytes()
check(raw.startswith(b"\xef\xbb\xbf"), "Ost: byte order mark expected")
ost_lines = list(csv.reader(raw.decode("utf-8-sig").splitlines(), delimiter=";"))
h = next(i for i, l in enumerate(ost_lines) if l[0] == "BelArt")
ost_all, ost_total = [], None
for i, l in enumerate(ost_lines[h + 1:], h + 2):
    if len(l) != 13:
        problems.append(f"Ost line {i} has {len(l)} fields")
    if l[6] == "Summe":
        ost_total = (i, l)
    elif l[1]:
        ost_all.append(dict(file=OST, row=i, kind=l[0], inv=l[1], date=l[2], no=l[3], name=l[4], city=l[5], text=l[6],
                            qty=german(l[7]), price=german(l[9]), amount=german(l[10]), tax=german(l[11]),
                            total=german(l[12]), remark="", hidden=False))

nord = [r for r in nord_all if r["inv"] and str(r["inv"]).startswith("N26-")]
west = [r for r in west_all if r["inv"] and re.match(r"[WN]26-", str(r["inv"]))]
west_sub = [r for r in west_all if r["amount"] is not None and not r["inv"] and not r["text"]]
export = [r for r in export_all if r["inv"]]
sued = [r for r in sued_new if r["inv"]]
old = [r for r in sued_old if r["inv"]]

# ------------------------------------------------------------ the person's answers
CHF = Dec(said(r"1 CHF = ([\d.]+) EUR"))
USD = Dec(said(r"1 USD = ([\d.]+) EUR"))
CANCELLED = said(r"- (\S+) \(Klüverkamp\) was cancelled")
FEBRUARY = said(r"- (\S+) \(Dentallabor Alsterkamp\) is from February")
NORD_ONLY = said(r"- (\S+) \(Hellwedel Logistik\) was written by Nord")
APRIL_FEE = said(r"- (\S+) \(Brauerei Stiftsgarten\) is the maintenance fee for April to June")
MARCH_FEE = said(r"- (\S+) \(Presswerk Hallerau\) is the maintenance fee for January to March")
PROFORMA = said(r"- (\S+) \(Nordfjell Sjømat\) is only a proforma")
CREDIT = said(r"- (\S+) \(Möbelwerke Erzgrund\) is a credit note")
SAME = {"MBL": said(r'"MBL" is (.+?)\.\n'), "SW Altmühlberg": said(r'"SW Altmühlberg" is (.+?)\.\n'),
        "KOEBSCHUETZ METALLBAU GMBH": said(r'"KOEBSCHUETZ METALLBAU GMBH" is (.+?)\.\n')}
EXPECTED = re.split(r", | and ", said(r"Six regions must send a list every month: (.+?)\.\n"))
MISSING = said(r"- (\w+) has not sent anything for March")


# ------------------------------------------------------------ the calculation
def solve(ignore=None):
    """Returns [(unit, customer, EUR)] with every problem handled except `ignore`."""
    out = []

    def add(unit, rec, value):
        n = rec["name"] or "(no name)"
        if ignore not in ("name_ost", "name_sued", "name_mbl") or \
           {"name_ost": "KOEBSCHUETZ METALLBAU GMBH", "name_sued": "SW Altmühlberg", "name_mbl": "MBL"}[ignore] != n:
            n = SAME.get(n, n)
        out.append((unit, n, value))

    for r in nord:
        if r["inv"] == CANCELLED and ignore != "cancelled":
            continue
        if as_date(r["date"]).month != 3 and ignore != "february":
            continue
        a = r["amount"]
        if isinstance(a, str) and a.startswith("#"):
            if ignore == "broken":
                continue
            a = dec(r["qty"]) * dec(r["price"])
        add("Nord", r, cents(dec(a)))

    seen = set()
    for r in ost_all:
        k = (r["inv"], r["text"], r["amount"])
        if k in seen and ignore != "twice":
            continue
        seen.add(k)
        a = r["amount"]
        if r["kind"] == "GU" and a > 0 and ignore != "credit":
            a = -a
        add("Ost", r, cents(a))

    def southern(rows):
        for r in rows:
            if r["inv"] == APRIL_FEE and ignore != "april_fee":
                continue
            if r["hidden"] and ignore == "hidden":
                continue
            a = dec(r["amount"])
            if a != dec(r["qty"]) * dec(r["price"]) and ignore != "ten_times":
                a = dec(r["qty"]) * dec(r["price"])
            add("Süd", r, cents(a))

    southern(sued)
    if ignore == "old":
        southern(old)

    for r in west + (west_sub if ignore == "subtotals" else []):
        if r["inv"] == NORD_ONLY and ignore != "two_regions":
            continue
        a = dec(r["amount"])
        add("West", r, cents(a) if ignore == "vat" else cents(a / Dec("1.19")))

    for r in export:
        if r["inv"] == PROFORMA and ignore != "proforma":
            continue
        a = dec(r["amount"])
        f = {"EUR": Dec(1), "CHF": CHF, "USD": USD}[r["cur"]] if ignore != "currency" else Dec(1)
        add("Export", r, cents(a * f))
    return out


def group(rows, i):
    d = collections.defaultdict(Dec)
    for r in rows:
        d[r[i]] += r[2]
    return dict(d)


right = solve()
TOTAL = sum(r[2] for r in right)
same = lambda a, b: cents(a) == cents(dec(b))

check(same(TOTAL, KEY["total"]), f"total {TOTAL} / key {KEY['total']}")
for i, field in ((0, "units"), (1, "parties")):
    mine, theirs = group(right, i), KEY[field]
    check(set(mine) == set(theirs), f"{field}: different names {set(mine) ^ set(theirs)}")
    for k in mine:
        check(k in theirs and same(mine[k], theirs[k]), f"{field} {k}: {mine[k]} / key {theirs.get(k)}")
    check(same(sum(mine.values()), KEY["total"]), f"{field} do not add up to the total")
check(KEY["expected_units"] == EXPECTED, f"expected units {EXPECTED}")
check(KEY["missing_units"] == [MISSING] and set(EXPECTED) - set(group(right, 0)) == {MISSING}, "missing units")

ws = sheet(FEB)
feb = {ws.cell(r, 1).value: dec(ws.cell(r, 3).value) for r in range(5, 11)}
check(same(sum(feb.values()), ws["C11"].value), "February report: total")
check({k: cents(v) for k, v in feb.items()} == {k: cents(dec(v)) for k, v in KEY["previous"]["units"].items()}, "previous units")
check(same(sum(feb.values()), KEY["previous"]["total"]), "previous total")
check(same(sum(v for k, v in feb.items() if k != MISSING), KEY["previous"]["like_for_like_total"]), "like for like")

# ------------------------------------------------------------ every planted problem: place and size
rows = lambda recs: [r["row"] for r in recs]
pick = lambda recs, f: [r for r in recs if f(r)]
late = [r for r in sued if r["inv"] not in {o["inv"] for o in old}]
dup_keys = [k for k, n in collections.Counter((r["inv"], r["text"], r["amount"]) for r in ost_all).items() if n > 1]
ws_nord, ws_feb, ws_west = sheet(NORD), sheet(FEB), sheet(WEST)
note = [r["row"] for r in west_all if isinstance(r["inv"], str) and "MwSt" in r["inv"]]
expected = [   # kind, file, rows, name of the switch in solve()
    ("old_version", SUED_OLD, [2], "old"),
    ("missing_file", FEB, [r for r in range(5, 11) if ws_feb.cell(r, 1).value == MISSING], None),
    ("currency", EXPORT, rows(pick(export, lambda r: r["cur"] != "EUR")), "currency"),
    ("gross_net", WEST, note, "vat"),
    ("total_row", WEST, rows(west_sub), "subtotals"),
    ("duplicate", OST, [r["row"] for r in ost_all if (r["inv"], r["text"], r["amount"]) in dup_keys], "twice"),
    ("duplicate", WEST, rows(pick(west, lambda r: r["inv"] in {n["inv"] for n in nord})), "two_regions"),
    ("sign", OST, rows(pick(ost_all, lambda r: r["kind"] == "GU" and r["amount"] > 0)), "credit"),
    ("cancelled", NORD, rows(pick(nord, lambda r: "storniert" in str(r["remark"]))), "cancelled"),
    ("other_month", NORD, rows(pick(nord, lambda r: as_date(r["date"]).month == 2)), "february"),
    ("other_month", SUED, rows(pick(sued, lambda r: "April" in str(r["remark"]))), "april_fee"),
    ("typo_amount", SUED, rows(pick(sued, lambda r: dec(r["amount"]) == 10 * dec(r["qty"]) * dec(r["price"]))), "ten_times"),
    ("hidden", SUED, rows(pick(sued, lambda r: r["hidden"])), "hidden"),
    ("broken_cell", NORD, [r["row"] for r in nord_all if str(r["amount"]).startswith("#")], "broken"),
    ("checksum", SUED, [3], None),
    ("text_note", EXPORT, rows(pick(export, lambda r: "roforma" in str(r["remark"]))), "proforma"),
    ("name_variant", OST, rows(pick(ost_all, lambda r: r["name"] == "KOEBSCHUETZ METALLBAU GMBH")), "name_ost"),
    ("name_variant", SUED, rows(pick(sued, lambda r: r["name"] == "SW Altmühlberg")), "name_sued"),
    ("name_variant", SUED, rows(pick(sued, lambda r: r["name"] == "MBL")), "name_mbl"),
]
check(len(expected) == len(KEY["planted"]), "number of planted problems")
right_parties = group(right, 1)
for (kind, file, rr, switch), p in zip(expected, KEY["planted"]):
    label = f"{p['id']} {kind}"
    check((p["kind"], p["file"], p["rows"]) == (kind, file, rr), f"{label}: place {p['file']} {p['rows']} / found {file} {rr}")
    check(rr, f"{label}: nothing found")
    wrong = solve(switch) if switch else right
    effect = sum(r[2] for r in wrong) - TOTAL
    check(same(effect, p["effect_on_total"]), f"{label}: effect {effect} / key {p['effect_on_total']}")
    changed = "total" if effect else ("split" if group(wrong, 1) != right_parties or group(wrong, 0) != group(right, 0) else "nothing")
    check(changed == p["changes"], f"{label}: changes {changed} / key {p['changes']}")
    for c in p["cells"]:
        r = int(re.sub(r"\D", "", c))
        check(r in p["rows"] or kind == "gross_net" and c == "H3", f"{label}: cell {c} is outside the rows")
        if p["sheet"]:
            check(sheet(file, p["sheet"])[c].value is not None, f"{label}: cell {c} is empty")
        else:
            check(ost_lines[r - 1][ord(c[0]) - 65] != "", f"{label}: cell {c} is empty")

# the files' own totals
s = sheet(SUED)
own = dec(s["G3"].value)
raw_sum = sum(dec(r["amount"]) for r in sued)
check(raw_sum - own == sum(dec(r["amount"]) for r in late), "Süd: the total at the top must miss exactly the late rows")
check(next(p for p in KEY["planted"] if p["kind"] == "checksum")["rows_not_in_the_total"] == rows(late), "Süd: rows below the total's range")
check(sheet(SUED_OLD)["G3"].value and dec(sheet(SUED_OLD)["G3"].value) == sum(dec(r["amount"]) for r in old), "Süd old: own total")
g = sum(dec(r["amount"]) for r in west)
check(same(sum(dec(r["amount"]) for r in west_sub), g), "West: weekly subtotals")
check(any(r["text"] == "Gesamt März" and same(dec(r["amount"]), g) for r in west_all), "West: total row")
check(german(ost_total[1][10]) == sum(r["amount"] for r in ost_all), "Ost: total line")
for r in export_all:
    if not r["inv"] and r["cur"]:
        check(same(sum(dec(x["amount"]) for x in export if x["cur"] == r["cur"]), r["amount"]), f"Export: total {r['cur']}")
for f in KEY["files"]:
    if f["sheet"]:
        x = sheet(f["file"], f["sheet"])
        for r in f["labelled_totals"]:
            check(any(c.value is not None for c in x[r]), f"{f['file']}: labelled total in row {r}")
    else:
        check(all(ost_lines[r - 1][6] == "Summe" for r in f["labelled_totals"]), "Ost: labelled total")

# ------------------------------------------------------------ traps are what they claim to be
T = {t["id"]: t for t in KEY["traps"]}
by = lambda recs: {r["row"]: r for r in recs}
N, O, W, E, S = by(nord), by(ost_all), by(west), by(export), by(sued)
a, b = (N[r] for r in T["t01"]["rows"])
check(a["inv"] != b["inv"] and all(a[k] == b[k] for k in ("date", "name", "text", "amount")) and a["remark"] != b["remark"], "trap t01")
a = N[T["t02"]["rows"][0]]
check(dec(a["amount"]) == dec(a["qty"]) * dec(a["price"]) > 100000, "trap t02")
a, b = (N[r] for r in T["t03"]["rows"])
check(a["no"] != b["no"] and a["city"] != b["city"] and a["name"].split()[0] == b["name"].split()[0] and a["name"] != b["name"], "trap t03")
check(all(O[r]["kind"] == "GU" and O[r]["amount"] < 0 for r in T["t04"]["rows"]) and
      len(T["t04"]["rows"]) == sum(r["amount"] < 0 for r in ost_all), "trap t04")
a, b = (O[r] for r in T["t05"]["rows"])
check(a["inv"] == b["inv"] and a["text"] != b["text"], "trap t05")
check("Stornogebühr" in W[T["t06"]["rows"][0]]["text"], "trap t06")
check("cancelled" in E[T["t07"]["rows"][0]]["remark"], "trap t07")
check(S[T["t08"]["rows"][0]]["inv"] == MARCH_FEE and "I. Quartal" in S[T["t08"]["rows"][0]]["text"], "trap t08")
trap_rows = {(t["file"], r) for t in KEY["traps"] for r in t["rows"]}
plant_rows = {(p["file"], r) for p in KEY["planted"] for r in p["rows"]}
check(not trap_rows & plant_rows, f"a row is both problem and trap: {trap_rows & plant_rows}")

# ------------------------------------------------------------ no surprises: nothing else may look wrong
names = collections.defaultdict(set)
wrong_amount = {(p["file"], r) for p in KEY["planted"] if p["kind"] in ("typo_amount", "broken_cell") for r in p["rows"]}
for recs in (nord, ost_all, sued, west, export):
    dup = collections.Counter()
    for r in recs:
        here = (r["file"], r["row"])
        special = here in plant_rows or here in trap_rows
        names[SAME.get(r["name"], r["name"])].add(r["name"])
        check(as_date(r["date"]) is not None, f"{here}: unreadable date {r['date']}")
        d = as_date(r["date"])
        check(d.month == 3 and d.year == 2026 and d.weekday() < 5 or here in plant_rows, f"{here}: date {d}")
        q = cents(dec(r["qty"]) * dec(r["price"]))
        a = r["amount"] if not str(r["amount"]).startswith("#") else None
        if recs is west:
            check(cents(q * Dec("1.19")) == cents(dec(a)), f"{here}: quantity x price x 1.19 is not the amount")
        elif a is None or abs(dec(a)) != q:
            check(here in wrong_amount, f"{here}: quantity x price is not the amount")
        if recs is ost_all:
            check(cents(r["amount"] * Dec("0.19")) == r["tax"] and r["amount"] + r["tax"] == r["total"], f"{here}: tax")
            check((r["amount"] < 0) == (r["kind"] == "GU") or here in plant_rows, f"{here}: sign")
        dup[(SAME.get(r["name"], r["name"]), str(a))] += 1
        words = str(r["remark"] or "") + str(r["text"])
        check(special or here[0] == NORD and "ersetzt" in words or here[0] == SUED and "korrigiert" in words or not
              re.search(r"storn|cancel|gutschrift|proforma|april|brutto|inkl|falsch|korrig|doppelt|test|muster", words, re.I),
              f"{here}: remark that could matter: {words}")
    for k, n in dup.items():
        if n > 1:
            where = [(r["file"], r["row"]) for r in recs if (SAME.get(r["name"], r["name"]), str(r["amount"])) == k]
            check(all(w in plant_rows or w in trap_rows for w in where), f"looks like a duplicate: {k} {where}")
    nos = [int(re.sub(r"\D", "", r["inv"])[-5:]) for r in recs if r["inv"] not in (FEBRUARY,) and not (recs is west and r["inv"][0] == "N")]
    check(sorted(set(nos)) == list(range(min(nos), max(nos) + 1)), f"{recs[0]['file']}: gap in the invoice numbers")
invs = collections.Counter(r["inv"] for recs in (nord, sued, west, export) for r in recs)
check([k for k, n in invs.items() if n > 1] == [NORD_ONLY], "invoice numbers used twice across files")


def simple(n):
    n = n.lower().translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}))
    return re.sub(r"[^a-z]", "", re.sub(r"\b(gmbh|ggmbh|ohg|kg|co|ag|eg|sa|as|inc|llc|bv)\b", "", n))


stems = collections.defaultdict(set)
for n in names:
    stems[simple(n)].add(n)
check(all(len(v) == 1 for v in stems.values()), f"names that differ only in spelling: {[v for v in stems.values() if len(v) > 1]}")
known = {k for k, v in KEY["aliases"].items() for _ in v}
check({n for n, v in names.items() if len(v) > 1} == known, "aliases in the key")
check(all(names[k] - {k} == set(v) for k, v in KEY["aliases"].items()), "alias spellings")
for recs in (nord, ost_all):                              # one customer number belongs to one customer and the other way round
    pairs = {(str(r["no"]), SAME.get(r["name"], r["name"])) for r in recs}
    check(len({a for a, _ in pairs}) == len({b for _, b in pairs}) == len(pairs), f"{recs[0]['file']}: customer numbers")
check(same(sum(dec(ws_feb.cell(r, 2).value) for r in range(5, 11)), ws_feb["B11"].value), "February report: total of January")
check(all(abs(dec(ws_feb.cell(r, 3).value) / dec(ws_feb.cell(r, 2).value) - 1 - dec(ws_feb.cell(r, 4).value)) < Dec("1e-9") for r in range(5, 12)),
      "February report: change")
best = [(ws_feb.cell(r, 1).value, ws_feb.cell(r, 2).value, dec(ws_feb.cell(r, 3).value)) for r in range(16, ws_feb.max_row + 1)]
check(len({b[0] for b in best}) == len(best) == 20 and [b[2] for b in best] == sorted((b[2] for b in best), reverse=True)
      and all(sum(b[2] for b in best if b[1] == k) < v for k, v in feb.items()), "February report: list of customers")
for recs in (nord, ost_all, sued, old, west, export):       # the dates follow the invoice numbers
    line = sorted((int(re.sub(r"\D", "", r["inv"])), as_date(r["date"])) for r in recs if r["inv"] not in (FEBRUARY, NORD_ONLY) or recs is nord and r["inv"] != FEBRUARY)
    check([d for _, d in line] == sorted(d for _, d in line), f"{recs[0]['file']}: dates do not follow the invoice numbers")
# the old list of Süd differs from the new one only where it should
o = {r["inv"]: r for r in old}
diff = [r["inv"] for r in sued if r["inv"] in o and any(o[r["inv"]][k] != r[k] for k in ("date", "name", "text", "qty", "price", "amount"))]
check(len(diff) == 1 and set(o) < {r["inv"] for r in sued} and len(late) == 4, f"Süd: old and new list, changed {diff}")
check(max(dec(r["amount"]) for recs in (ost_all, west, export) for r in recs) < 35000, "a very large amount outside the traps")

# ------------------------------------------------------------ workbooks: values, hidden rows, looks, properties
for name in (NORD, SUED, SUED_OLD, WEST, EXPORT, FEB):
    v, f = (openpyxl.load_workbook(FILES / name, data_only=x) for x in (True, False))
    check(v.properties.modified.year == 2026 and v.properties.creator not in (None, "", "openpyxl"), f"{name}: properties")
    n = 0
    for a, b in zip(v.worksheets, f.worksheets):
        check(a.column_dimensions["A"].width and a.column_dimensions["A"].width > 5, f"{name}: column widths")
        for row in b.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    n += 1
                    check(a[c.coordinate].value is not None, f"{name} {c.coordinate}: no stored value")
    check(n > 0, f"{name}: no formulas")
check(openpyxl.load_workbook(FILES / SUED).properties.modified > openpyxl.load_workbook(FILES / SUED_OLD).properties.modified, "Süd: dates of the versions")
check(rows(pick(sued, lambda r: r["hidden"])) and not any(r["hidden"] for r in old + nord + west + export), "hidden rows")
check("yy" in sheet(NORD).cell(8, 2).number_format.lower() and "0.00" in sheet(NORD).cell(8, 9).number_format, "number formats")
for f in FILES.iterdir():
    n = {NORD: nord, SUED: sued, SUED_OLD: old, WEST: west, EXPORT: export, OST: ost_all}.get(f.name)
    check(n is None or 20 <= len(n) <= 150, f"{f.name}: number of rows")
check(12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "number of problems and traps")
for p in KEY["planted"]:
    check(p["what"].count(".") >= 1 and len(p["what"]) < 260, f"{p['id']}: text")

if problems:
    print("NOT OK")
    print("\n".join(" - " + p for p in problems))
    sys.exit(1)
print(f"OK: {len(KEY['planted'])} problems, {len(KEY['traps'])} traps, total {TOTAL} EUR confirmed from the files")
