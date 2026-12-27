#!/usr/bin/env python3
"""Independent check of set 5: reads files/ again, applies the decisions of human.md and compares with key.json."""
import csv, json, re, sys
from collections import defaultdict
from datetime import date
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
F = HERE / "files"
KEY = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
HUMAN = (HERE / "human.md").read_text(encoding="utf-8")
LINZ, HEAD, DAYTON = "Linz_Kostenbuchungen_2027-02.xlsx", "Zentrale_KST-Bericht_2027.xlsx", "dayton_gl_detail_feb2027.csv"
TELFORD, FLASH, JANUARY = "Telford opex FY27 P08.xlsx", "Telford opex FY27 P08 flash.xlsx", "Group cost report 2027-01.xlsx"
errors = []


def check(ok, text):
    if not ok:
        errors.append(text)


def cent(x):
    return D(repr(x) if isinstance(x, float) else str(x)).quantize(D("0.01"), ROUND_HALF_UP)


# what human.md says: rates, the amount of the broken cell, the words for each cost type
GBP = D(re.search(r"1 British pound = ([\d.]+) euros", HUMAN)[1])
USD = D(re.search(r"1 US dollar = ([\d.]+) euros", HUMAN)[1])
BROKEN = D(re.search(r"The right cost is ([\d,.]+\d) pounds", HUMAN)[1].replace(",", ""))
CAT = {}
for line in HUMAN.split("## Cost types")[1].splitlines():
    if line.startswith("- "):
        name, words = line[2:].split(": ")
        for w in [name, *words.split(", ")]:
            CAT[w] = name


def rows(name, first, sheet=None):
    ws = load_workbook(F / name, data_only=True)
    ws = ws[sheet] if sheet else ws.worksheets[0]
    return [[c.value for c in r] for r in ws.iter_rows(min_row=first)]


def dayton():
    return list(csv.DictReader((F / DAYTON).read_text(encoding="utf-8").splitlines()))


def convert(amount, rate):
    check(abs(amount * rate) % D("0.01") != D("0.005"), f"half a cent: {amount} x {rate}")
    return cent(amount * rate)


def telford(name, period="P08", ignore=""):
    """Costs of the UK plant in euros: (account, amount)."""
    table = rows(name, 5)
    col = table[0].index(period)
    for code, account, *_ in table[1:]:
        value = table[[r[1] for r in table].index(account)][col] if account else None
        if not account or account.startswith("Total") or account.startswith("of which") and ignore != "p06":
            continue
        if value == "#REF!":
            value = 0 if ignore == "p07" else -BROKEN
        value = cent(value) if ignore == "p05" else -cent(value)
        parent = "Wages & salaries" if "overtime" in account else "Electricity" if "compressed" in account else account
        yield parent, value if ignore == "p03" else convert(value, GBP)


def run(ignore=""):
    """All counted rows as (unit, category, amount, date, text); the planted problem 'ignore' is left unsolved."""
    ok, out = lambda p: p != ignore, []

    def add(unit, word, amount, day=None, text=""):
        out.append((unit, CAT.get(word, "?"), cent(amount), day, text))

    for day, _, _, _, word, text, amount, side, note in rows(LINZ, 5):
        if not side:
            break
        note = note or ""
        if day.month != 2 and ok("p12") or word == "Konzernumlage" and ok("p08"):
            continue
        amount = cent(amount)
        if word == "Strom" and ok("p13"):
            amount = D(re.search(r"([\d.]+),(\d\d)$", text)[1].replace(".", ""))
        if "in USD" in note and ok("p10"):
            amount = convert(amount, USD)
        if side == "H" and ok("p09"):
            amount = -amount
        if word == "Leasingpersonal" and not ok("p14"):
            word = "Kfz-Leasing"
        add("Head Office" if "Kosten der Zentrale" in note and ok("p11") else "Plant Linz", word, amount, day, text)
    for name in [TELFORD] + [FLASH] * (not ok("p01")):
        for word, amount in telford(name, "P08" if ok("p04") else "P02", ignore):
            add("Plant Telford", word, amount, None, word)
    top, sub, *body = rows(HEAD, 4)
    col = top.index("Februar") + (0 if ok("p16") else 1)
    check([sub[top.index("Februar")], sub[top.index("Februar") + 1]] == ["Ist", "Plan"], "actual and plan columns")
    for r in body:
        if r[0] == "Gesamt":
            break
        add("Head Office", r[2], cent(r[col]) * (1000 if ok("p15") else 1), None, f"{r[0]} {r[2]}")
    seen = set()
    for r in dayton():
        month, day, year = map(int, r["Post Date"].split("/"))
        check((month, year) == (2, 2027), f"Dayton date {r['Post Date']}")
        if not ok("p18") and day <= 12 and day != 2:
            continue
        if r["Memo"].startswith("VOID") and ok("p19"):
            continue
        invoice = (r["Vendor"], r["Invoice"].replace("INV-", ""))
        if invoice in seen and not r["Memo"].startswith("Replaces voided") and ok("p20"):
            continue
        seen.add(invoice)
        amount = D(r["Amount (USD)"].replace(",", ""))
        add("Plant Dayton", r["Account"], convert(amount, USD) if ok("p17") else amount, date(year, month, day), r["Vendor"])
    return out


def total(rs):
    return sum(r[2] for r in rs)


def by(rs, i):
    d = defaultdict(D)
    for r in rs:
        d[r[i]] += r[2]
    return dict(d)


good = run()
check(total(good) == cent(KEY["total"]), f"total {total(good)} / key {KEY['total']}")
for i, k in ((0, "units"), (1, "parties")):
    mine = by(good, i)
    check(mine == {n: cent(v) for n, v in KEY[k].items()}, f"{k} differ: {mine}")
check(KEY["rates"] == {"GBP": float(GBP), "USD": float(USD)}, "rates")
for p in KEY["planted"]:
    other = run(p["id"])
    eff = total(other) - total(good)
    check(eff == cent(p["effect_on_total"]), f"{p['id']}: effect {eff} / key {p['effect_on_total']}")
    changed = "total" if eff else "split" if by(other, 0) != by(good, 0) or by(other, 1) != by(good, 1) else "nothing"
    check(changed == p["changes"], f"{p['id']}: changes {changed} / key {p['changes']}")

# previous month
summary = {r[0]: r[2] for r in rows(JANUARY, 4, "Summary") if isinstance(r[2], (int, float))}
whole = summary.pop("Total")
units = {u: cent(v) for u, v in summary.items()}
check(units == {u: cent(v) for u, v in KEY["previous"]["units"].items()}, "previous units")
check(sum(units.values()) == cent(whole) == cent(KEY["previous"]["total"]), "previous total")
check(set(units) == set(KEY["expected_units"]) and sorted(set(units) - set(by(good, 0))) == KEY["missing_units"] == ["Plant Brno"], "missing units")
check(sum(v for u, v in units.items() if u != "Plant Brno") == cent(KEY["previous"]["like_for_like_total"]), "like for like")
detail = [r for r in rows(JANUARY, 2, "Detail") if r[0] and r[0] != "Total"]
check({u: sum(cent(r[2]) for r in detail if r[0] == u) for u in units} == units, "detail sheet and summary of January")
check({r[1] for r in detail} == set(KEY["parties"]) == set(CAT.values()), "cost types of January")
check(sum(cent(r[3]) for r in rows(HEAD, 6) if r[2]) * 1000 == units["Head Office"], "Head Office January in both files")

# every other word for a cost type is in the alias list, and nothing else
found = {r[4] for r in rows(LINZ, 5) if r[7]} | {a for a, _ in telford(TELFORD)} | {r[2] for r in rows(HEAD, 6) if r[2]} | {r["Account"] for r in dayton()}
aliases = {a: c for c, l in KEY["aliases"].items() for a in l}
check(found - set(CAT) == {"Konzernumlage"}, f"words without a cost type: {found - set(CAT)}")
check(aliases == {w: c for w, c in CAT.items() if w != c} and set(aliases) <= found, f"aliases: {set(aliases) ^ {w for w in found if CAT.get(w) != w}}")

# the rows named in the key hold what they should hold
TEXT = {"p06": "of which", "p07": "#REF!", "p08": "Konzernumlage", "p09": "^H$", "p10": "in USD", "p11": "Kosten der Zentrale", "p12": "^2027-03-0[12]",
        "p13": "6.480,00", "p14": "Leasingpersonal", "p19": "VOID", "p20": "(INV-)?20931", "t01": "^2027-01", "t02": "Stapler [12]", "t03": "Jahresprämie",
        "t04": "kam zweimal", "t05": "credit note received", "t06": "Stony Fork", "t07": "Vendor credit", "t08": "Lamprechter"}
COUNT = {"p06": 2, "p09": 4, "p12": 2, "p14": 8, "p20": 2, "t01": 2, "t02": 2, "t06": 4}
for e in KEY["planted"] + KEY["traps"]:
    if e["file"]:
        check((F / e["file"]).exists(), f"{e['id']}: no such file")
    csv_file = (e["file"] or "").endswith("csv")
    if e["file"]:
        ws = None if csv_file else load_workbook(F / e["file"], data_only=True)[e["sheet"]]
        table = list(csv.reader((F / e["file"]).read_text(encoding="utf-8").splitlines())) if csv_file else [[c.value for c in r] for r in ws.iter_rows()]
        for c in e.get("cells", []):
            letters, n = re.match(r"([A-Z]+)(\d+)$", c).groups()
            check(len(letters) == 1 and table[int(n) - 1][ord(letters) - 65] not in (None, ""), f"{e['id']}: cell {c} is empty")
    if not e["rows"]:
        check(e.get("scope") != "rows", f"{e['id']}: rows missing")
        continue
    check(len(e["rows"]) == COUNT.get(e["id"], 1), f"{e['id']}: number of rows")
    for n in e["rows"]:
        check(any(re.search(TEXT[e["id"]], str(x)) for x in table[n - 1] if x is not None), f"{e['id']}: row {n} holds {table[n - 1]}")
    every = [n for n, r in enumerate(table, 1) if any(re.search(TEXT[e["id"]], str(x)) for x in r if x is not None)]
    if e["id"] != "p13":
        check(set(e["rows"]) == set(every) - ({35} if e["id"] == "p07" else set()), f"{e['id']}: rows {e['rows']} / found {every}")

# nothing unplanned: equal amounts of the same day or with the same text only where the key says so
twins = {r[2] for i, r in enumerate(good) for s in good[:i] if r[0] == s[0] and r[2] == s[2] and r[3] and (r[3] == s[3] or r[4] == s[4])}
check(twins == {cent("389"), cent(D("185") * USD)}, f"equal rows: {twins}")
linz = rows(LINZ, 5)
end = next(i for i, r in enumerate(linz) if not r[7])
check(cent(linz[end][6]) == sum(cent(r[6]) * (1 if r[7] == "S" else -1) for r in linz[:end]), "Linz: balance line")
check(len({r[2] for r in linz[:end]}) == end, "Linz: document numbers")
invoices = [(r["Vendor"], r["Invoice"]) for r in dayton()]
check([v for i, v in enumerate(invoices) if v in invoices[:i]] == [("Millrace Tool Supply", "88214")], "Dayton: invoice numbers")
old, new = rows(FLASH, 6), rows(TELFORD, 6)
check([r[:9] for r in old] [:-1] == [r[:9] for r in new][:-1], "Telford: periods 1 to 7 are the same in both files")

# workbooks: stored results, dates in the properties; sizes
changed = {}
for p in sorted(F.iterdir()):
    n = len(dayton()) if p.suffix == ".csv" else 0
    if p.suffix == ".xlsx":
        a, b = load_workbook(p), load_workbook(p, data_only=True)
        changed[p.name] = b.properties.modified
        for ws in a:
            n += sum(1 for r in ws.iter_rows() if sum(c.value is not None for c in r) >= 3)
            for r in ws.iter_rows():
                for c in r:
                    if c.data_type == "f":
                        check(b[ws.title][c.coordinate].value is not None, f"{p.name} {c.coordinate}: no stored result")
    check(20 <= n <= 150, f"{p.name}: {n} rows")
check(changed[FLASH] < changed[TELFORD] and all(d.year == 2027 for d in changed.values()), "modified dates")
check(4 <= len(list(F.iterdir())) <= 7 and 12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "counts")

print("\n".join(errors) if errors else f"set 5 OK: total {total(good)}, {len(KEY['planted'])} planted, {len(KEY['traps'])} traps")
sys.exit(bool(errors))
