#!/usr/bin/env python3
"""Reads files/ again without make.py, applies the decisions from the files and human.md, and compares everything with key.json."""
import csv, json, re, sys, zipfile
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
FILES, human = HERE / "files", (HERE / "human.md").read_text(encoding="utf-8")
key = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
O, Y, U, C, R, G = ("Ostrava cost report 2026.xlsx", "dayton_ap_detail_feb_mar.csv", "Buchungsjournal Werk Lüdenscheid 03-2026.xlsx",
                    "SSC Cost Overview Q1.xlsx", "F&E KST-Bericht März.xlsx", "Logistik_Kosten_Mrz26.xlsx")
cent = lambda x: D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)
RATE = {c: D(v) for c, v in re.findall(r"- 1 ([A-Z]{3}) = ([\d.]+) EUR", human)}
TYPES = {a: b for a, b in re.findall(r"^- ([^=\n]+) = ([^\n]+)$", human, re.M) if not a.startswith("1 ")}
said = lambda pattern: D(re.search(pattern, human)[1].replace(",", ""))
STANDARD = set(TYPES.values())
problems, asked = [], set()


def check(ok, *text):
    if not ok:
        problems.append(" ".join(map(str, text)))


def sheet(file, tab=0):
    ws = load_workbook(FILES / file, data_only=True).worksheets[tab]
    return ws, [[c.value for c in row] for row in ws.iter_rows()]


def rounded(x):
    check(abs(x) * 100 % 1 != D("0.5"), "rounding tie", x)
    return cent(x)


def run(skip=None):
    """All decisions, except the one that is skipped: (kind, file). Returns March rows, February rows, and the rows every decision touched."""
    rows, feb, hit = [], defaultdict(D), defaultdict(set)

    def do(*decision):
        asked.add(decision)
        return decision != skip

    def add(file, r, unit, name, amount):
        check(name in STANDARD or name in TYPES, "unknown cost type", name)
        rows.append((file, r, unit, TYPES.get(name, name), amount, name))

    # Ostrava: column E is March, D is February
    _, o = sheet(O)
    check(o[3][2:5] == ["Jan", "Feb", "Mar"] and "CZK" in o[1][0], "Ostrava header")
    czk = RATE["CZK"] if do("currency", O) else 1
    for r, x in enumerate(o[4:], 5):
        area, name, jan, fe, mar = x[:5]
        if not name:
            if mar is not None:
                hit["total_row", O].add(r)
                if not do("total_row", O):
                    rows.append((O, r, "Ostrava", "?", rounded(D(str(mar)) * czk), None))
            continue
        if isinstance(mar, str):
            hit["number_format", O].add(r)
            mar = D(mar.replace("\u00a0", "").replace(",", ".")) if do("number_format", O) else D(0)
        mar = D(str(mar))
        if mar > 5 * D(str(fe)):
            hit["typo_amount", O].add(r)
            right = said(r"energy for machining in March: ([\d,]+) CZK")
            check(mar == 10 * right and area == "Machining" and name == "Energy", "Ostrava typo")
            mar = right if do("typo_amount", O) else mar
        add(O, r, "Ostrava", name, rounded(mar * czk))
        feb["Ostrava"] += rounded(D(str(fe)) * RATE["CZK"])

    # Dayton: US dates, brackets are minus, the same vendor invoice only once
    d = list(csv.reader((FILES / Y).read_text(encoding="utf-8").splitlines()))
    usd, posted = RATE["USD"] if do("currency", Y) else 1, {}
    check(max(int(x[0][3:5]) for x in d[1:]) > 12 and max(int(x[0][:2]) for x in d[1:]) <= 12, "US date order")
    for r, (date, doc, vendor, inv, name, text, qty, price, amount) in enumerate(d[1:], 2):
        a, b, year = (int(v) for v in date.split("/"))
        month = a if do("date_format", Y) or b > 12 else b
        value = D(amount.strip("()").replace(",", ""))
        check(value == D(qty) * D(price.replace(",", "")), "Dayton amount", r)
        if amount.startswith("("):
            hit["number_format", Y].add(r)
            value = -value if do("number_format", Y) else D(0)
        if (vendor, inv) in posted:
            hit["duplicate", Y] |= {posted[vendor, inv], r}
            check(d[r - 1][4:] == d[posted[vendor, inv] - 1][4:], "Dayton duplicate differs", r)
            if do("duplicate", Y):
                continue
        posted.setdefault((vendor, inv), r)
        check(year == 2026 and a in (2, 3), "Dayton date", r)
        if a == 2:
            hit["other_month", Y].add(r)
            feb["Dayton"] += rounded(value * RATE["USD"])
        if month == 3 or not do("other_month", Y):
            add(Y, r, "Dayton", name, rounded(value * usd))

    # Lüdenscheid: S adds, H deducts; the balance above the table shows the amount that is missing
    _, u = sheet(U)
    balance, previous = (D(v.replace(".", "").replace(",", ".")) for v in re.findall(r"([\d.]+,\d\d) EUR", u[2][0]))
    feb["Lüdenscheid"] = previous
    check(previous == said(r"February figure stands above the table: ([\d,.]+) EUR"), "February of Lüdenscheid")
    lines = [(r, x) for r, x in enumerate(u, 1) if r > 5 and x[0]]
    gap = balance - sum((1 if x[5] == "S" else -1) * cent(x[4]) for _, x in lines if x[4] is not None)
    check(gap == said(r"without an amount: it is ([\d,.]+) EUR"), "gap in the balance", gap)
    for r, (_, date, name, text, value, sh, note) in lines:
        check(re.fullmatch(r"\d\d\.03\.2026", date), "Lüdenscheid date", r)
        if value is None:
            hit["broken_cell", U].add(r)
            value = gap if do("broken_cell", U) else 0
        value = cent(value)
        if sh == "H":
            hit["sign", U].add(r)
            value = -value if do("sign", U) else value
        add(U, r, "Lüdenscheid", name, value)

    # Shared Services: thousands of euros; column F is March, E is February
    wb = load_workbook(FILES / C, data_only=True)
    ws, pre = wb["Overview"], wb["Mar prelim"]
    check(ws["F4"].value == "Mar" and ws["E4"].value == "Feb" and "k€" in ws["A2"].value and pre.sheet_state == "hidden" and "replaced" in pre["A1"].value, "SSC header")
    thousand = 1000 if do("unit_scale", C) else 1
    for x in ws.iter_rows(min_row=5):
        team, name, detail, _, fe, mar, _, _, note = (c.value for c in x)
        r = x[0].row
        if "recharged to R&D" in (note or ""):
            hit["duplicate", C].add(r)
            twin = [y for y in sheet(R)[1] if "Umlage SSC" in str(y[7])]
            check(len(twin) == 1 and cent(twin[0][4]) == cent(mar) * 1000 == cent(fe) * 1000 == cent(twin[0][5]), "recharged licences")
            if do("duplicate", C):
                continue
        if isinstance(mar, str):
            hit["broken_cell", C].add(r)
            mar = said(r"contract review of the Legal team in March: it is ([\d.]+) k€") if do("broken_cell", C) else 0
        add(C, r, "Shared Services", name, cent(D(str(mar)) * thousand))
        feb["Shared Services"] += cent(D(str(fe)) * 1000)
    if not do("hidden", C):
        rows += [(C, 0, "Shared Services", x[1], cent(D(str(x[3])) * 1000), None) for x in pre.iter_rows(min_row=4, values_only=True)]

    # R&D: actual of the month, not the plan
    _, e = sheet(R)
    check(e[3][3:6] == ["Plan", "Ist lfd. Mon.", "Ist VM"], "R&D header")
    for r, x in enumerate(e[4:], 5):
        if not isinstance(x[0], int):
            continue
        unit = "R&D"
        if "für Logistik ausgelegt" in (x[7] or ""):
            hit["text_note", R].add(r)
            check(cent(x[4]) == said(r"paid ([\d,.]+) EUR of pallet freight"), "pallet freight")
            unit = "Logistics" if do("text_note", R) else unit
        add(R, r, unit, x[2], cent(x[4] if do("header", R) else x[3]))
        feb["R&D"] += cent(x[5])

    # Logistics: column E is March, D is February
    _, g = sheet(G)
    check([(v.year, v.month) for v in g[2][3:5]] == [(2026, 2), (2026, 3)], "Logistics header")
    air = 0
    for r, (firm, name, text, fe, mar, note) in enumerate(g[3:], 4):
        if mar is None:
            continue
        if not name:
            hit["total_row", G].add(r)
            check(firm in ("davon Luftfracht", "Gesamt") and (firm == "Gesamt" or cent(mar) == cent(air)), "Logistics total", r)
            if not do("total_row", G):
                rows.append((G, r, "Logistics", "?", cent(mar), None))
            continue
        air += mar if text.startswith("Luftfracht") else 0
        mar = D(str(mar))
        if "inkl. 19 % MwSt." in (note or ""):
            hit["gross_net", G].add(r)
            mar = rounded(mar / D("1.19")) if do("gross_net", G) else mar
        add(G, r, "Logistics", name, cent(mar))
        feb["Logistics"] += cent(fe)
    return rows, feb, hit


def total(rows):
    return sum(x[4] for x in rows)


rows, feb, hit = run()
units, parties, names = defaultdict(D), defaultdict(D), defaultdict(set)
for _, _, u, c, a, name in rows:
    units[u] += a
    parties[c] += a
    names[c].add(name)
check(total(rows) == cent(key["total"]), "total", total(rows), key["total"])
check({u: cent(v) for u, v in key["units"].items()} == units, "units", dict(units))
check({u: cent(v) for u, v in key["parties"].items()} == parties, "parties", dict(parties))
check({c: sorted(v - {c}) for c, v in names.items() if v - {c}} == key["aliases"], "aliases", dict(names))
check({u: cent(v) for u, v in key["previous"]["units"].items()} == feb, "previous units", dict(feb))
check(sum(feb.values()) == cent(key["previous"]["total"]) == cent(key["previous"]["like_for_like_total"]), "previous total")
check(sorted(units) == sorted(key["expected_units"]) and key["missing_units"] == [], "units expected")
check({c: float(v) for c, v in RATE.items()} == key["rates"], "rates")

for p in key["planted"]:
    k = (p["kind"], p["file"])
    if p["scope"] == "rows":
        check(sorted(hit[k]) == p["rows"], p["id"], "rows", sorted(hit[k]), p["rows"])
        check(all(int(re.sub(r"\D", "", c)) in p["rows"] for c in p["cells"]), p["id"], "cells")
    effect = total(run(k)[0]) - total(rows)
    check(effect == cent(p["effect_on_total"]) and (effect != 0) == (p["changes"] == "total"), p["id"], "effect", effect, p["effect_on_total"])
planted = {(p["kind"], p["file"]) for p in key["planted"]}
check(asked | set(hit) == {k for k in planted if k[0] != "name_variant"}, "the key does not list exactly the decisions", planted ^ (asked | set(hit)))
check(("name_variant" in {k for k, _ in planted}) == bool(key["aliases"]), "German cost types are not listed")

counted = {(f, r) for f, r, *_ in rows}
touched = {(p["file"], r) for p in key["planted"] for r in p["rows"]}
for t in key["traps"]:
    check(all((t["file"], r) in counted and (t["file"], r) not in touched for r in t["rows"]), t["id"], "is not counted as it stands")
day = {r: x[0] for r, x in enumerate(csv.reader((FILES / Y).read_text(encoding="utf-8").splitlines()), 1)}
twins = [k for k, v in Counter((day[r], c, a) for f, r, _, c, a, _ in rows if f == Y).items() if v > 1]
check(len(twins) == 1 and twins[0][0] == "03/16/2026", "identical bookings in Dayton", twins)

for f in sorted(FILES.glob("*.xlsx")):
    a, b = load_workbook(f, data_only=True), load_workbook(f)
    for ws in b:
        for row in ws.iter_rows():
            for c in row:
                check(c.data_type != "f" or a[ws.title][c.coordinate].value is not None, f.name, c.coordinate, "has no calculated value")
    core = zipfile.ZipFile(f).read("docProps/core.xml").decode()
    check("2026-04-01" <= re.search(r"<dcterms:modified[^>]*>([^<]+)", core)[1] < "2026-04-10" and a.properties.creator != "openpyxl", f.name, "properties")
check(any(x[3] in human for x in csv.reader((FILES / Y).read_text(encoding="utf-8").splitlines())), "vendor invoice in human.md")
print("set-17:", f"total {total(rows):,.2f}", "- OK, everything agrees with key.json" if not problems else "- NOT OK")
print("\n".join(problems))
sys.exit(bool(problems))
