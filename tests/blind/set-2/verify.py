#!/usr/bin/env python3
"""Checks blind set 2 from the outside.

Reads the finished files again with openpyxl and csv, takes the decisions of the
person in charge from human.md, adds up the costs of October 2025 and compares
everything with key.json to the cent. Does not use make.py.

    python3 verify.py        (exit code 0 = everything agrees)
"""
import collections
import csv
import datetime as dt
import json
import re
import sys
from decimal import Decimal as Dec, ROUND_HALF_UP
from pathlib import Path

from openpyxl import load_workbook

BASE = Path(__file__).resolve().parent
DIR = BASE / "files"
KEY = json.loads((BASE / "key.json").read_text(encoding="utf-8"))
HUMAN = (BASE / "human.md").read_text(encoding="utf-8")
bad = []

IT, MK, HR = "IT costs Oct 2025.xlsx", "Marketing_Kosten_2025.xlsx", "Kosten Personal Oktober 2025.xlsx"
RD, UK, SEP = "R&D costs 2025-10.xlsx", "facilities_reading_oct25.csv", "Kostenbericht September 2025.xlsx"


def want(ok, text):
    if not ok:
        bad.append(text)


def c2(x):
    return Dec(x).quantize(Dec("0.01"), ROUND_HALF_UP)


def num(x):
    return Dec(repr(x)) if isinstance(x, float) else Dec(str(x))


def answer(pattern):
    m = re.search(pattern, HUMAN, re.M)
    if m is None:
        sys.exit("human.md does not answer: " + pattern)
    return m.group(1)


# ---------------------------------------------------------------- what the files say
def ws_of(name, title=None):
    wb = load_workbook(DIR / name, data_only=True)
    return wb[title] if title else wb.worksheets[0]


def table(name, title, head_row, **cols):
    ws = ws_of(name, title)
    where = {str(c.value): c.column for c in ws[head_row] if c.value is not None}
    out = []
    for r in range(head_row + 1, ws.max_row + 1):
        rec = {k: ws.cell(r, where[h]).value for k, h in cols.items()}
        if any(v is not None for v in rec.values()):
            out.append(dict(rec, row=r, file=name, sheet=ws.title))
    return out


it_cols = dict(doc="Doc.", date="Posting date", sup="Supplier", inv="Supplier inv.", text="Description", qty="Qty",
               price="Unit price", amount="Amount EUR", note="Comment")
it_all = table(IT, "Oct 2025", 4, **it_cols)
draft_all = table(IT, "Draft 15 Oct", 4, **it_cols)
it, draft = [r for r in it_all if r["doc"]], [r for r in draft_all if r["doc"]]

mk_all = table(MK, None, 4, sup="Lieferant", topic="Thema", sep="Sep", okt="Okt", total="kum.", budget="Budget", aug="Aug", jul="Jul")
mk = [r for r in mk_all if r["topic"]]
hr_all = table(HR, None, 4, doc="Beleg", date="Buchungstag", sup="Lieferant", text="Leistung", amount="Betrag", note="Anmerkung")
hr = [r for r in hr_all if r["sup"]]
hr_sub = [r for r in hr_all if str(r["text"] or "").startswith("Zwischensumme")]
rd_all = table(RD, None, 4, inv_date="Inv. date", posted="Posted", sup="Vendor", inv="Vendor inv.", text="What for", cur="Curr.",
               amount="Amount", note="Notes")
rd = [r for r in rd_all if r["sup"]]

uk_lines = list(csv.reader((DIR / UK).read_text(encoding="utf-8").splitlines()))
head = uk_lines[2]
want(head == ["Date", "Reference", "Payee", "Details", "Amount", "Balance"], "UK: header in line 3")
uk = []
for i, l in enumerate(uk_lines, 1):
    want(len(l) == 6, f"UK line {i}: number of fields")
    if i > 3 and l[4]:
        uk.append(dict(row=i, file=UK, date=dt.datetime.strptime(l[0], "%d/%m/%Y").date(), ref=l[1], sup=l[2], text=l[3],
                       amount=Dec(l[4].replace(",", "")), balance=Dec(l[5].replace(",", ""))))

us_date = lambda s: dt.datetime.strptime(s, "%m/%d/%Y").date()
eu_date = lambda s: dt.datetime.strptime(s, "%d/%m/%Y").date()


def amount_text(v):
    """a number, or a German text number such as 2.480,00"""
    return num(v) if not isinstance(v, str) else Dec(v.replace(".", "").replace(",", "."))


# ---------------------------------------------------------------- what the person says
GBP = Dec(answer(r"1 GBP = ([\d.]+) EUR"))
USD = Dec(answer(r"1 EUR = ([\d.]+) USD"))
want(f"1 EUR = {USD} USD" in ws_of(RD)["A2"].value, "the dollar rate in the R&D file and in human.md")
FLAT = c2(answer(r"the monthly flat fee did not change\. October is ([\d,]+) EUR").replace(",", ""))
FLAT_SUPPLIER = answer(r"^- (.+?): the monthly flat fee did not change")
NOVEMBER = answer(r"^- (\S+) \(Photonik Jenahöhe GmbH\) was posted in November")
R_AND_D_ONLY = answer(r"^- (\S+) \(Norrby Analytics\) belongs to R&D")
NEXT_YEAR = answer(r"^- (\S+) \(Kestrelsoft\) is the maintenance for the year 2026")
MOVE = answer(r"^- (\S+) \(Pixelkade Devices\) are computers for the sensor lab")
MONITORS = answer(r"^- (\S+) \(Pixelkade Devices\): twelve monitors")
MONITORS_RIGHT = Dec(answer(r"The right amount is ([\d,.]+) EUR").replace(",", ""))
TWICE = answer(r"^- (\S+) \(Thamesford Maintenance\) is one invoice")
SHORT, LONG = answer(r'^- "(.+?)" is Harrowmead Cleaning Ltd'), "Harrowmead Cleaning Ltd"
VAT_ROWS = re.search(r"The amounts for (.+?) and (.+?) in the People & Culture list include 19 % VAT", HUMAN).groups()
OPEN = answer(r"^- How much (.+?) will charge")
UNITS = re.split(r", | and ", answer(r"Five departments send a file: (.+?)\. All five"))
GERMAN = dict((b, a) for a, b in re.findall(r'"([^"]+)" is ([^."]+)\.', answer(r"(That report uses German names\..+)")))


# ---------------------------------------------------------------- the calculation
def solve(ignore=None):
    out = []                                              # unit, supplier, EUR
    on = lambda name: ignore != name

    def book(unit, sup, value):
        if sup == SHORT and on("short_name"):
            sup = LONG
        out.append((unit, sup, value))

    for r in it + ([] if on("draft") else draft):
        if r["inv"] == R_AND_D_ONLY and on("two_departments") or r["inv"] == NEXT_YEAR and on("next_year"):
            continue
        a = num(r["amount"])
        if r["inv"] == MONITORS and on("swapped"):
            a = num(r["qty"]) * num(r["price"])
        book("R&D" if r["inv"] == MOVE and on("move") else "IT", r["sup"], c2(a))

    for r in mk:
        if r["okt"] is not None:
            v = num(r["okt"])
            if r["sup"] == FLAT_SUPPLIER and on("flat_fee"):
                v = FLAT / 1000
            book("Marketing", r["sup"], c2(v * (1000 if on("thousand") else 1)))

    for r in hr:
        if isinstance(r["amount"], str):
            continue
        a = num(r["amount"])
        if r["sup"].startswith(VAT_ROWS) and on("gross"):
            a = a / Dec("1.19")
        book("People & Culture", r["sup"], c2(a))
    if not on("subtotals"):
        for r in hr_sub:
            book("People & Culture", "(subtotal)", c2(num(r["amount"])))

    paid = set()
    for r in uk:
        if r["ref"] == "TRF" and on("topup"):
            continue
        digits = re.sub(r"\D", "", r["ref"])
        if (r["sup"], digits, r["amount"]) in paid and on("paid_twice"):
            continue
        paid.add((r["sup"], digits, r["amount"]))
        a = r["amount"] * (-1 if on("sign") else 1) * (GBP if on("pounds") else 1)
        book("Facilities UK", r["sup"], c2(a))

    for r in rd:
        if isinstance(r["amount"], str) and not on("german_text"):
            continue
        d = us_date(r["posted"])
        if not on("us_dates") and d.day <= 12:
            d = eu_date(r["posted"])
        if d.month != 10 and (on("november") or us_date(r["posted"]).month == 10):
            continue
        a = amount_text(r["amount"])
        if r["cur"] == "USD" and on("dollars"):
            a = a / USD
        book("R&D", r["sup"], c2(a))
    return out


def by(rows, i):
    d = collections.defaultdict(Dec)
    for r in rows:
        d[r[i]] += r[2]
    return dict(d)


right = solve()
TOTAL = sum(r[2] for r in right)
eq = lambda a, b: c2(a) == c2(num(b))
want(eq(TOTAL, KEY["total"]), f"total: {TOTAL} here, {KEY['total']} in the key")
for i, field in enumerate(("units", "parties")):
    mine, key = by(right, i), KEY[field]
    want(set(mine) == set(key), f"{field}: {set(mine) ^ set(key)}")
    for k, v in mine.items():
        want(k in key and eq(v, key[k]), f"{field} {k}: {v} here, {key.get(k)} in the key")
want(KEY["expected_units"] == UNITS and KEY["missing_units"] == [] and set(by(right, 0)) == set(UNITS), "units")
want(NOVEMBER in [r["inv"] for r in rd] and OPEN in [r["sup"] for r in hr], "names in human.md")

ws = ws_of(SEP)
sept = {ws.cell(r, 1).value: num(ws.cell(r, 3).value) for r in range(5, 10)}
sept = {next((e for e, g in GERMAN.items() if g == k), k): v for k, v in sept.items()}
want({k: c2(v) for k, v in sept.items()} == {k: c2(num(v)) for k, v in KEY["previous"]["units"].items()}, f"September: {sept}")
want(eq(sum(sept.values()), KEY["previous"]["total"]) and eq(sum(sept.values()), ws["C10"].value), "September: total")
want(KEY["previous"]["like_for_like_total"] == KEY["previous"]["total"], "September: like for like")
want(eq(sum(num(r["sep"]) for r in mk if r["sep"] is not None) * 1000, sept["Marketing"]), "Marketing: column Sep and September report")
want(eq(sum(num(r["aug"]) for r in mk if r["aug"] is not None) * 1000, ws["B6"].value), "Marketing: column Aug and September report")
want(eq(sum(num(ws.cell(r, 2).value) for r in range(5, 10)), ws["B10"].value), "September: total of August")
want(all(eq(num(ws.cell(r, 3).value) - num(ws.cell(r, 2).value), ws.cell(r, 4).value) for r in range(5, 11)), "September: difference")
detail = collections.defaultdict(Dec)
for r in range(15, ws.max_row + 1):
    detail[ws.cell(r, 1).value] += num(ws.cell(r, 3).value)
want({GERMAN.get(k, k): c2(v) for k, v in sept.items()} == {k: c2(v) for k, v in detail.items()}, "September: detail by cost type")

# ---------------------------------------------------------------- planted problems: place, size, kind of change
R = lambda recs: [r["row"] for r in recs]
F = lambda recs, f: [r for r in recs if f(r)]
twice = [r for r in uk if r["sup"].startswith("Thamesford") and re.sub(r"\D", "", r["ref"]) == re.sub(r"\D", "", TWICE)]
expect = [
    ("unit_scale", MK, [2], "thousand"),
    ("typo_amount", MK, R(F(mk, lambda r: r["sep"] and r["okt"] and num(r["okt"]) == 10 * num(r["sep"]) == 10 * num(r["jul"]))), "flat_fee"),
    ("currency", UK, [i for i, l in enumerate(uk_lines, 1) if l[4] == "GBP"], "pounds"),
    ("sign", UK, [3], "sign"),
    ("other", UK, R(F(uk, lambda r: "head office" in r["text"])), "topup"),
    ("duplicate", UK, R(twice), "paid_twice"),
    ("currency", RD, R(F(rd, lambda r: r["cur"] != "EUR")), "dollars"),
    ("date_format", RD, R(F(rd, lambda r: us_date(r["posted"]).month == 10 and us_date(r["posted"]).day <= 12
                               and eu_date(r["posted"]).month != 10)), "us_dates"),
    ("other_month", RD, R(F(rd, lambda r: us_date(r["posted"]).month == 11)), "november"),
    ("number_format", RD, R(F(rd, lambda r: isinstance(r["amount"], str))), "german_text"),
    ("duplicate", IT, R(F(it, lambda r: r["inv"] in {x["inv"] for x in rd} and not r["note"])), "two_departments"),
    ("text_note", IT, R(F(it, lambda r: "2026" in str(r["note"]))), "next_year"),
    ("text_note", IT, R(F(it, lambda r: "4400" in str(r["note"]))), "move"),
    ("typo_amount", IT, R(F(it, lambda r: num(r["qty"]) * num(r["price"]) != num(r["amount"]))), "swapped"),
    ("hidden", IT, R(draft), "draft"),
    ("total_row", HR, R(hr_sub), "subtotals"),
    ("gross_net", HR, R(F(hr, lambda r: re.search(r"inkl|[Bb]rutto", str(r["note"])))), "gross"),
    ("broken_cell", HR, R(F(hr, lambda r: isinstance(r["amount"], str))), None),
    ("name_variant", UK, R(F(uk, lambda r: r["sup"] == SHORT)), "short_name"),
    ("name_variant", SEP, [r for r in range(5, 10) if ws.cell(r, 1).value in GERMAN.values()], "german_names"),
]
want(len(expect) == len(KEY["planted"]), "number of planted problems")
for (kind, file, rows, switch), p in zip(expect, KEY["planted"]):
    tag = f"{p['id']} {kind}"
    want((kind, file, rows) == (p["kind"], p["file"], p["rows"]) and rows, f"{tag}: {file} {rows} here, {p['file']} {p['rows']} in the key")
    wrong = solve(switch)
    diff = sum(r[2] for r in wrong) - TOTAL
    want(eq(diff, p["effect_on_total"]), f"{tag}: effect {diff} here, {p['effect_on_total']} in the key")
    kindc = "total" if diff else "split" if switch == "german_names" or by(wrong, 0) != by(right, 0) or by(wrong, 1) != by(right, 1) else "nothing"
    want(kindc == p["changes"], f"{tag}: changes {kindc} here, {p['changes']} in the key")
    for cell in p["cells"]:
        col, row = re.match(r"([A-Z]+)(\d+)", cell).groups()
        v = ws_of(file, p["sheet"])[cell].value if p["sheet"] else uk_lines[int(row) - 1][ord(col) - 65]
        want(v not in (None, ""), f"{tag}: cell {cell} is empty")
        want(int(row) in p["rows"] or p.get("scope") in ("sheet", "column"), f"{tag}: cell {cell} is outside the rows")
want(MONITORS_RIGHT == c2(12 * Dec("189.5")) and MONITORS in [r["inv"] for r in it if r["row"] in KEY["planted"][13]["rows"]], "monitors")

# ---------------------------------------------------------------- traps really look like the thing they are not
T = {t["id"]: t for t in KEY["traps"]}
at = lambda recs, rows: [next(r for r in recs if r["row"] == x) for x in rows]
a, b = at(it, T["t01"]["rows"])
want(a["inv"] != b["inv"] and a["note"] != b["note"] and all(a[k] == b[k] for k in ("date", "sup", "text", "amount")), "t01")
a, b = at(it, T["t02"]["rows"])[0], at(rd, T["t02"]["also"][0]["rows"])[0]
want(a["inv"] == b["inv"] and a["amount"] == b["amount"] and "50 %" in a["note"] and "50 %" in b["note"], "t02")
want(at(uk, T["t03"]["rows"])[0]["amount"] > 0 and "Refund" in at(uk, T["t03"]["rows"])[0]["text"], "t03")
a = at(mk, T["t04"]["rows"])[0]
want(num(a["okt"]) > 60 and num(a["total"]) <= num(a["budget"]), "t04")
want({r["sup"] for r in at(uk, T["t05"]["rows"])} == {"Harrowmead Catering Ltd"}, "t05")
want("Reverse Charge" in at(hr, T["t06"]["rows"])[0]["note"], "t06")
want(num(at(it, T["t07"]["rows"])[0]["amount"]) < 0, "t07")
a = at(rd, T["t08"]["rows"])[0]
want(us_date(a["inv_date"]).month == 9 and us_date(a["posted"]).month == 10, "t08")
in_trap = {(t["file"], r) for t in KEY["traps"] for r in t["rows"]} | {(x["file"], r) for t in KEY["traps"] for x in t.get("also", []) for r in x["rows"]}
in_plan = {(p["file"], p["sheet"], r) for p in KEY["planted"] for r in p["rows"]}
planned = {(f, r) for f, s, r in in_plan if s != "Draft 15 Oct"} | {(x["file"], r) for p in KEY["planted"] for x in p.get("also", []) for r in x["rows"]}
scope = {(p["file"], r) for p in KEY["planted"] if p["kind"] == "date_format" for r in p["rows"]}
want(not in_trap & (planned - scope), f"problem and trap in one row: {in_trap & (planned - scope)}")

# ---------------------------------------------------------------- nothing else may look wrong
for recs, name in ((it, "IT"), (hr, "HR")):
    for r in recs:
        d = r["date"].date()
        want(d.month == 10 and d.year == 2025 and d.weekday() < 5 and d.day != 3, f"{name} {r['row']}: date {d}")
    want([r["date"] for r in recs] == sorted(r["date"] for r in recs) or name == "HR", f"{name}: order of the dates")
for r in it:
    want(num(r["qty"]) * num(r["price"]) == num(r["amount"]) or r["inv"] == MONITORS, f"IT {r['row']}: quantity x price")
    want((num(r["amount"]) < 0) == ("Credit note" in r["text"]), f"IT {r['row']}: sign")
for r in rd:
    p, i = us_date(r["posted"]), us_date(r["inv_date"])
    want(i <= p and (p - i).days <= 6 and (p.month == 10 or (RD, r["row"]) in planned), f"R&D {r['row']}: dates {i} {p}")
    want(i.month == 10 or (RD, r["row"]) in in_trap, f"R&D {r['row']}: invoice date {i}")
for r in uk:
    want(r["date"].month == 10 and (r["amount"] < 0 or (UK, r["row"]) in planned | in_trap), f"UK {r['row']}")
for (a, b) in zip(uk, uk[1:]):
    want(a["balance"] + b["amount"] == b["balance"], f"UK {b['row']}: balance")
flat = [("IT", r["sup"], str(num(r["amount"])), IT, r["row"]) for r in it] + \
       [("UK", r["sup"], str(r["amount"]), UK, r["row"]) for r in uk] + \
       [("HR", r["sup"], str(r["amount"]), HR, r["row"]) for r in hr] + \
       [("RD", r["sup"], str(amount_text(r["amount"])), RD, r["row"]) for r in rd]
seen = collections.defaultdict(list)
for u, s, a, f, row in flat:
    seen[(s, c2(a) if re.match(r"-?\d", a) else a)].append((f, row))
for k, places in seen.items():
    want(len(places) == 1 or all(x in planned | in_trap for x in places), f"looks like a duplicate: {k} {places}")
invoices = collections.Counter([r["inv"] for r in it] + [r["inv"] for r in rd] + [r["ref"] for r in uk])
want({k for k, n in invoices.items() if n > 1} == {R_AND_D_ONLY, "BCS-88214"}, "invoice numbers used twice")
for r in it + hr + rd:
    n = str(r["note"] or "")
    want(not n or (r["file"], r["row"]) in planned | in_trap, f"{r['file']} {r['row']}: remark without a purpose: {n}")
want(max(num(r["amount"]) for r in it if (IT, r["row"]) not in planned) < 10000, "IT: large amounts")


def bare(s):
    s = s.lower().translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "ß": "ss"}))
    return re.sub(r"[^a-z]", "", re.sub(r"\b(gmbh|ltd|llp|llc|inc|kg|ab|gbr|co|b\.v\.)", "", s))


names = {r["sup"] for r in it + mk + hr + uk + rd} - {SHORT}
stems = collections.defaultdict(set)
for x in names:
    stems[bare(x)].add(x)
want(all(len(v) == 1 for v in stems.values()), f"spellings: {[v for v in stems.values() if len(v) > 1]}")
firsts = collections.defaultdict(set)
for x in names:
    firsts[x.split()[0]].add(x)
want({k for k, v in firsts.items() if len(v) > 1 and k[0].isupper()} <= {"Harrowmead", "Kartonagen"}, f"similar names: {[v for v in firsts.values() if len(v) > 1]}")
want(KEY["aliases"] == {LONG: [SHORT]}, "aliases")
# the draft is only an earlier state of the visible list
final = {r["doc"]: r for r in it}
want(all(r["doc"] in final and all(r[k] == final[r["doc"]][k] for k in it_cols) for r in draft), "IT: draft")
docs = [int(r["doc"][-4:]) for r in it]
want(docs == list(range(docs[0], docs[0] + len(docs))), "IT: document numbers")
docs = [int(r["doc"][-3:]) for r in hr]
want(docs == list(range(1, len(docs) + 1)), "HR: document numbers")
edges = [0] + [r["row"] for r in hr_sub]
want(all([r["date"] for r in hr if a < r["row"] < b] == sorted(r["date"] for r in hr if a < r["row"] < b) for a, b in zip(edges, edges[1:])), "HR: order of the dates")
want([us_date(r["posted"]) for r in rd] == sorted(us_date(r["posted"]) for r in rd) and [r["date"] for r in uk] == sorted(r["date"] for r in uk), "order of the dates")
# months as columns
for r in mk:
    ws_m = ws_of(MK)
    months = [ws_m.cell(r["row"], c).value for c in range(3, 13)]
    want(abs(sum(num(x) for x in months if x is not None) - num(r["total"])) < Dec("0.0005"), f"Marketing {r['row']}: kum.")
    want(num(r["total"]) <= num(r["budget"]) * Dec("1.12") or (MK, r["row"]) in planned, f"Marketing {r['row']}: far above the budget")
    others = [num(x) for x in months[:9] if x is not None]
    want(r["okt"] is None or not others or num(r["okt"]) <= 2 * max(others) or (MK, r["row"]) in planned | in_trap, f"Marketing {r['row']}: October stands out")
ws_m = ws_of(MK)
for c in range(3, 17):
    want(abs(sum(num(ws_m.cell(r["row"], c).value or 0) for r in mk) - num(ws_m.cell(mk[-1]["row"] + 1, c).value)) < Dec("0.0005"), f"Marketing: sum of column {c}")
want(ws_of(MK).cell(4, 12).value == "Okt" and KEY["files"][2]["amount_column"] == "L", "Marketing: column")

# totals written in the files
want(num(it_all[-1]["amount"]) == sum(num(r["amount"]) for r in it), "IT: total")
want(num(draft_all[-1]["amount"]) == sum(num(r["amount"]) for r in draft), "IT draft: total")
want(eq(sum(num(r["amount"]) for r in hr if not isinstance(r["amount"], str)), sum(num(r["amount"]) for r in hr_sub)), "HR: subtotals")
want(hr_all[-1]["text"] == "Gesamt" and eq(sum(num(r["amount"]) for r in hr_sub), hr_all[-1]["amount"]), "HR: total")
for r in rd_all:
    if not r["sup"]:
        want(eq(sum(num(x["amount"]) for x in rd if x["cur"] == r["cur"] and not isinstance(x["amount"], str)), r["amount"]), f"R&D: total {r['cur']}")
for f in KEY["files"]:
    if f["sheet"]:
        s = ws_of(f["file"], f["sheet"])
        want(all(any(c.value is not None for c in s[r]) for r in f["labelled_totals"]), f"{f['file']}: labelled totals")

# ---------------------------------------------------------------- workbooks: stored values, hidden sheet, properties
want(sorted(p.name for p in DIR.iterdir()) == sorted([IT, MK, HR, RD, UK, SEP]), "files in the folder")
for name in (IT, MK, HR, RD, SEP):
    v, f = load_workbook(DIR / name, data_only=True), load_workbook(DIR / name)
    want(v.properties.creator not in (None, "", "openpyxl") and v.properties.modified.year == 2025, f"{name}: properties")
    formulas = 0
    for s in f:
        want(s.column_dimensions["A"].width > 8, f"{name}: column width")
        for row in s.iter_rows():
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    formulas += 1
                    want(v[s.title][c.coordinate].value is not None, f"{name} {s.title} {c.coordinate}: no stored value")
    want(formulas > 0, f"{name}: no formulas")
want([str(r) for r in load_workbook(DIR / HR).worksheets[0].merged_cells.ranges] == ["A1:F1"], "HR: merged title")
want({s.title: s.sheet_state for s in load_workbook(DIR / IT)} == {"Oct 2025": "visible", "Draft 15 Oct": "hidden"}, "IT: hidden sheet")
want(ws_of(IT)["B5"].number_format.lower().replace("\\", "") == "dd/mm/yyyy" and "0.0" in ws_of(MK)["L6"].number_format, "number formats")
for n, recs in (("IT", it), ("Marketing", mk), ("HR", hr), ("UK", uk), ("R&D", rd)):
    want(20 <= len(recs) <= 150, f"{n}: {len(recs)} rows")
want(12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "number of problems and traps")

if bad:
    print("NOT OK\n" + "\n".join(" - " + x for x in bad))
    sys.exit(1)
print(f"OK: {len(KEY['planted'])} problems, {len(KEY['traps'])} traps, total {TOTAL} EUR confirmed from the files")
