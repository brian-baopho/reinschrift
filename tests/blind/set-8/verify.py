#!/usr/bin/env python3
"""Second, independent look at set-8: reads the finished files, applies human.md and compares everything with key.json."""
import csv, datetime as dt, json, re, statistics, sys
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
KEY = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
HUMAN = (HERE / "human.md").read_text(encoding="utf-8")
GO, LE, BR = "KST 1100 Görlitz Buchungen 10-2025.xlsx", "Leeds costs 2025.xlsx", "brno_oct2025.csv"
IT, HR, LO, SEP = "IT spend Oct-25.xlsx", "Kostenstelle 2200 Okt 25.xlsx", "Logistics_GL_extract_202510.xlsx", "Group cost report 2025-09.xlsx"
# rates and categories are read out of human.md, so what is missing there is missing here; the single decisions are typed in
RATE = {"EUR": D(1), **{c: D(v) for c, v in re.findall(r"1 ([A-Z]{3}) = (\d+\.\d+) EUR", HUMAN)}}
CATEGORY = {n: m[1] for m in re.finditer(r'^- ([^:"]+): (".*")$', HUMAN, re.M) for n in [m[1], *re.findall(r'"([^"]+)"', m[2])]}
VAT, WATER, ACCESS_POINTS, ONLY_LOGISTICS = D("1.19"), D("315.00"), D("1980.00"), "RB-88213"
errors, books = [], {}


def check(ok, *msg):
    if not ok:
        errors.append(" ".join(map(str, msg)))


def cent(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def book(name):
    if name not in books:
        books[name] = load_workbook(HERE / "files" / name, data_only=True)
    return books[name]


def grid(name, sheet, head):
    """Rows below the header as (row number, {column title: value})."""
    ws = book(name)[sheet]
    titles = [c.value for c in ws[head]]
    return [(r[0].row, dict(zip(titles, (c.value for c in r)))) for r in ws.iter_rows(min_row=head + 1)]


def bookings(skip=None):
    """All counting rows as (unit, cost type, euros). skip = id of the one problem that is ignored. hits = rows each rule touched."""
    out, hits = [], defaultdict(list)

    def hit(pid, row):
        hits[pid].append(row)
        return pid != skip

    for i, r in grid(GO, "Buchungen", 4):
        text, amount = r["Buchungstext"], cent(r["Betrag"])
        if text == "Übertrag":
            if not hit("p07", i):
                out.append(("Plant Görlitz", None, amount))
            continue
        if text == "Summe Oktober":
            continue
        if (r["Datum"].year, r["Datum"].month) != (2025, 10) and hit("p11", i):
            continue
        if ONLY_LOGISTICS in text and hit("p09", i):
            continue
        unit = "Logistics" if "gehört zu 2300" in (r["Bemerkung"] or "") and hit("p08", i) else "Plant Görlitz"
        if r["Kostenart"] == "Zeitarbeit":
            hit("p19", i)
        out.append((unit, r["Kostenart"], amount))

    for i, r in grid(LE, "Costs 2025", 5):
        if r["Acc."] is None:
            continue
        amount = cent(r[dt.datetime(2025, 10, 1)])
        usual = statistics.median(r[dt.datetime(2025, m, 1)] for m in range(1, 10))
        if amount > 4 * D(str(usual)) and hit("p12", i):
            amount = WATER
        out.append(("Plant Leeds", r["Group"], cent(amount * RATE["GBP"]) if hit("p01", i) else amount))

    seen = {}
    for i, r in enumerate(csv.DictReader((HERE / "files" / BR).read_bytes().decode("utf-8").splitlines()), 2):
        net, vat, gross = r["net_czk"], r["vat_czk"], r["gross_czk"]
        if re.fullmatch(r"[\d\xa0]+,\d\d", net):
            net, vat, gross = (x.replace("\xa0", "").replace(",", ".") for x in (net, vat, gross)) if hit("p13", i) else (0, 0, 0)
        net, vat, gross = (D(str(x).replace(",", "")) for x in (net, vat, gross))
        check(net + vat == gross and vat in (0, cent(net * D("0.21"))) and r["posting_date"][:7] == "2025-10", "Brno line", i)
        same = (re.sub(r"\W", "", r["document"]), r["supplier"], net)
        if same in seen and hit("p10", i):
            hits["p10"].append(seen[same])
            continue
        seen[same] = i
        out.append(("Plant Brno", r["cost_type"], cent(net * RATE["CZK"]) if hit("p02", i) else net))

    for sheet, head in (("October", 4), ("Parked", 3)):
        for i, r in grid(IT, sheet, head):
            if r["Date"] == "Total" or sheet == "Parked" and not hit("p15", i):
                continue
            month, day, year = map(int, r["Date"].split("/"))
            check((year, month) == (2025, 10) and dt.date(year, month, day), sheet, "row", i, "date")
            if sheet == "October" and day <= 12 and day != month and not hit("p14", i):
                continue                                                                       # read as day/month it is another month
            amount = r["Amount"]
            if amount == "tbc":
                amount = ACCESS_POINTS if hit("p16", i) else 0
            check(r["Cur."] in ("EUR", "USD"), sheet, "row", i, "currency")
            out.append(("IT", r["Type"], cent(D(str(amount)) * RATE["USD"]) if r["Cur."] == "USD" and hit("p03", i) else cent(amount)))

    ws, kind = book(HR)["2200"], None
    check(ws["D4"].value == "Oktober 2025" and "D4:F4" in map(str, ws.merged_cells.ranges) and [ws[c].value for c in ("C5", "D5", "E5")] == ["Ist", "Plan", "Ist"], "HR header")
    for i in range(6, ws.max_row):
        kind = ws.cell(i, 1).value or kind
        value = D(str(ws.cell(i, 5 if hit("p05", i) else 4).value))
        out.append(("HR", kind, cent(value * 1000 if hit("p04", i) else value)))

    for i, r in grid(LO, "Oct-25", 4):
        if r["Doc. no."] is None:
            continue
        check(r["Posting date"].strftime("%Y-%m") == "2025-10", "Logistics row", i, "date")
        amount = cent(r["Amount"])
        if "19 %" in (r["Remark"] or "") and hit("p17", i):
            amount = cent(amount / VAT)
        out.append(("Logistics", r["Account"], -amount if hit("p06", i) else amount))
    return out, {k: sorted(set(v)) for k, v in hits.items()}


def total(rows):
    return sum((e for _, _, e in rows), D(0))


rows, hits = bookings()
units, parties, names = defaultdict(D), defaultdict(D), defaultdict(set)
for unit, kind, euros in rows:
    units[unit] += euros
    parties[CATEGORY[kind]] += euros
    if kind != CATEGORY[kind]:
        names[CATEGORY[kind]].add(kind)
same = lambda a, b: {k: cent(v) for k, v in a.items()} == {k: cent(v) for k, v in b.items()}
check(total(rows) == cent(KEY["total"]), "total", total(rows), KEY["total"])
check(same(units, KEY["units"]), "units", dict(units))
check(same(parties, KEY["parties"]), "parties", dict(parties))
check({k: sorted(v) for k, v in names.items()} == KEY["aliases"], "aliases")
check(sum(map(cent, KEY["parties"].values())) == cent(KEY["total"]) == sum(map(cent, KEY["units"].values())), "sums of the key")
check({c: D(str(v)) for c, v in KEY["rates"].items()} | {"EUR": D(1)} == RATE, "rates", RATE)

prev, block, cats = defaultdict(D), D(0), set()
for i, r in grid(SEP, "Sep 2025", 4):
    if isinstance(r["CC"], int):
        prev[r["Unit"]] += cent(r["Actual Sep 25"])
        block += cent(r["Actual Sep 25"])
        cats.add(r["Category"])
    elif (r["Unit"] or "").startswith("Total "):
        check(block == cent(r["Actual Sep 25"]) == prev[r["Unit"][6:]], "report row", i)
        block = D(0)
    elif r["Unit"] == "Group total":
        check(cent(r["Actual Sep 25"]) == sum(prev.values()), "group total")
check(same(prev, KEY["previous"]["units"]) and sum(prev.values()) == cent(KEY["previous"]["total"]), "previous", dict(prev))
check(set(prev) - set(units) == {"Marketing"} == set(KEY["missing_units"]) and set(prev) == set(KEY["expected_units"]), "missing unit")
check(sum(v for u, v in prev.items() if u in units) == cent(KEY["previous"]["like_for_like_total"]), "like for like")
check(cats == set(parties), "categories of the report")

# HR and Leeds show September themselves: the report must fit
ws = book(HR)["2200"]
check(cent(D(str(ws.cell(ws.max_row, 3).value)) * 1000) == prev["HR"], "HR September")
check(abs(sum(cent(D(str(r[dt.datetime(2025, 9, 1)])) * D("1.1515")) for _, r in grid(LE, "Costs 2025", 5) if r["Acc."]) - prev["Plant Leeds"]) == 0, "Leeds September")

for p in KEY["planted"]:
    effect = total(bookings(p["id"])[0]) - total(rows)
    check(effect == cent(p["effect_on_total"]), p["id"], "effect", effect, p["effect_on_total"])
    check((effect != 0) == (p["changes"] == "total"), p["id"], "changes")
    if p["scope"] == "rows" and p["id"] in hits or p["id"] == "p15":
        check(p["rows"] == hits[p["id"]], p["id"], "rows", hits[p["id"]], p["rows"])
    check((HERE / "files" / p["file"]).exists() and (p["sheet"] is None or p["sheet"] in book(p["file"]).sheetnames), p["id"], "place")
by = {p["id"]: p for p in KEY["planted"]}
COLUMN = dict(p03="F", p07="F", p08="G", p09="F", p10="F", p11="A", p12="M", p13="F", p14="A", p15="F", p16="F", p17="G", p19="D")
for pid, col in COLUMN.items():
    check(by[pid]["cells"] == [f"{col}{i}" for i in (hits[pid][-1:] if pid == "p10" else hits[pid])], pid, "cells", by[pid]["cells"])
inside = lambda pid: [(i, book(by[pid]["file"])[by[pid]["sheet"]][i].value) for i in by[pid]["cells"]]
check("GBP" in inside("p01")[0][1] and "T€" in inside("p04")[0][1] and inside("p05") == [("D4", "Oktober 2025"), ("D5", "Plan"), ("E5", "Ist")], "cells of p01, p04, p05")
check(inside("p06") == [("G4", "Amount")] and inside("p18") == [("D4", "Kostenart")] and by["p02"]["cells"] == ["F1"], "cells of p02, p06, p18")
check([by[x]["rows"] for x in ("p01", "p02", "p04", "p05", "p06", "p18")] == [[2], [], [2], [4, 5], [2], []] and by["p20"]["cells"] == [], "rows of sheet problems")
check(by["p20"]["rows"] == [r[0].row for r in book(SEP)["Sep 2025"].iter_rows() if r[1].value in ("Marketing", "Total Marketing")], "p20 rows")
check(book(SEP)["Sep 2025"].cell(book(SEP)["Sep 2025"].max_row, 1).value.startswith("All seven cost centres"), "p20 note")
check(book(LO)["Oct-25"].cell(int(re.search(r"row (\d+)", by["p09"]["what"])[1]), 6).value == ONLY_LOGISTICS, "p09 partner row")

T = {t["id"]: t for t in KEY["traps"]}
cell = lambda t, c: [book(T[t]["file"])[T[t]["sheet"]][f"{c}{i}"].value for i in T[t]["rows"]]
check(cell("t01", "F") == [68400] and cell("t02", "F") == [1842.5, -1842.5, 1284.5] and cell("t03", "F") == [742, 742] and len(set(cell("t03", "E"))) == 2, "t01-t03")
check(cell("t04", "F") == [-2316.4] and "still ours to pay" in cell("t05", "H")[0] and cell("t06", "N") == ["Forecast"], "t04-t06")
check(cell("t07", "B") == ["Copperlane Security Ltd", "Copperline Systems GmbH"] and cell("t08", "G") == [1120, 486], "t07-t08")

everything = " ".join([GO, LE, BR, IT, HR, LO, SEP] + [str(c) for n in (GO, LE, IT, HR, LO, SEP) for ws in book(n) for r in ws.iter_rows(values_only=True) for c in r if c is not None])
check(all(a in everything or a.lower() in everything for v in KEY["unit_aliases"].values() for a in v), "unit aliases")
for name in (GO, LE, IT, HR, LO, SEP):
    f, v = load_workbook(HERE / "files" / name), book(name)
    check(f.properties.modified.year == 2025 and f.properties.creator, name, "properties")
    for ws in f:
        check(ws.column_dimensions["B"].width > 9 and (ws.sheet_state == "hidden") == (ws.title == "Parked"), name, "layout")
        for c in (c for r in ws.iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith("=")):
            check(v[ws.title][c.coordinate].value is not None, name, c.coordinate, "no cached value")
# every amount named in human.md is in the files or is one of the decisions, and the decisions are all there
told = {D(x.replace(",", "")) for x in re.findall(r"(?<![\d,.])\d[\d,]*\.\d\d(?!\d)", HUMAN)}
known = {cent(abs(c)) for n in books for ws in book(n) for r in ws.iter_rows(values_only=True) for c in r if isinstance(c, (int, float))} | {D("64300.00")}
check(told - known == {VAT, WATER, ACCESS_POINTS} and {D("1265.00"), D("3480.00"), D("4385.00"), D("3150.00")} < told, "amounts in human.md", told - known)
facts = [ONLY_LOGISTICS, "FV-2025-1187", "Parked", "Marketing has not sent", "External Services, not as Personnel", "contracts 4471 and 4472", "American", *(f"{u} ({c})" for u, c in
         (("Plant Görlitz", 1100), ("Plant Leeds", 1200), ("Plant Brno", 1300), ("IT", 2100), ("HR", 2200), ("Logistics", 2300), ("Marketing", 2400)))]
check(all(x in HUMAN for x in facts), "human.md", [x for x in facts if x not in HUMAN])
check(len(KEY["planted"]) in range(12, 21) and len(KEY["traps"]) in range(4, 9), "number of problems")

print("set-8:", "OK, everything agrees" if not errors else "\n  ".join(["DIFFERENCES"] + errors))
sys.exit(bool(errors))
