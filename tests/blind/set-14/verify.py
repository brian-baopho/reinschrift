#!/usr/bin/env python3
"""set-14: reads the finished files again, applies the decisions of human.md and compares everything with key.json."""
import csv, json, re, sys
from collections import Counter, defaultdict
from datetime import datetime
from decimal import Decimal as Dec, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
KEY = json.loads((HERE / "key.json").read_text("utf-8")); HUMAN = (HERE / "human.md").read_text("utf-8")
REG, LEE, DAY, WIN, HO1, HO2, REP = ("Kosten_Werk_Regensburg_2025.xlsx", "Leeds cost ledger Oct 25.xlsx", "Dayton_AP_export_2025-10.csv", "Winterthur Betriebsaufwand Okt.xlsx",
                                     "HO_costs_Oct25_part1.xlsx", "HO_costs_Oct25_part2.xlsx", "Group_cost_report_2025-09.xlsx")
bad = []
def check(ok, *what):
    if not ok: bad.append(" ".join(map(str, what)))
def r2(x): return x.quantize(Dec("0.01"), ROUND_HALF_UP)
def dec(v): return Dec(repr(v)) if isinstance(v, (int, float)) else None
BOOK = {f: load_workbook(HERE / "files" / f, data_only=True) for f in (REG, LEE, WIN, HO1, HO2, REP)}
def table(f, sheet, first):
    """(row number, {column title: value}) for every row below the line whose first cell is `first`."""
    rows = [[c.value for c in r] for r in BOOK[f][sheet].iter_rows()]
    top = next(i for i, r in enumerate(rows) if r[0] == first)
    return [(i + 1, dict(zip(rows[top], r))) for i, r in enumerate(rows) if i > top and any(v is not None for v in r)]

# rates and category names are taken from human.md itself
RATE = {c: Dec(re.search(rf"1 {w} = ([\d.]+) euros", HUMAN)[1]) for c, w in (("GBP", "pound"), ("USD", "US dollar"), ("CHF", "Swiss franc"))}
SEPT = {c: Dec(re.search(rf"1 {c} = ([\d.]+) EUR", BOOK[REP]["By unit"]["A13"].value)[1]) for c in RATE}
MEANS = {}
for name, others in re.findall(r"^- ([^:\n]+): (.+)$", HUMAN.split("These belong together:")[1], re.M):
    for o in [name, *others.split(", ")]: check(o not in MEANS, "name twice", o); MEANS[o] = name
HARMLESS = {"ok CB", "checked, R. Ashby", "PO 45117", "PO 45098", "PO 45160", "approved by site manager", "customer meeting cancelled, fare non-refundable", "PO 7731", "PO 7741", "PO 7748",
            "approved KM", "ACH", "RMA 118", "", "einmal im Jahr fällig", "Freigabe GF", "ok", "PO 2231", "Kopie abgelegt", "approved M. Lenz", None}

def collect(skip=None):
    """Every amount that counts as (unit, category, euros); `skip` is the one planted problem that is ignored."""
    out, hit, counted, names = [], defaultdict(list), Counter(), defaultdict(set)
    def add(unit, f, row, shown, amount):
        who = MEANS[shown]; names[who].add(shown)
        out.append((unit, shown if skip == "p19" and f == WIN else who, amount)); counted[f, row] += 1
    def solved(p, *rows):
        hit[p] += rows; return skip != p
    def money(v, cur, p): return v if skip == p else r2(v * RATE[cur])
    # Regensburg: month in row 5, Plan and Ist in row 6
    ws = BOOK[REG]["Kostenarten"]
    plan = next(c.column for c in ws[5] if c.value == "Okt"); ist = plan + 1
    check([ws.cell(6, c).value for c in (plan, ist)] == ["Plan", "Ist"] and ws["A2"].value == "Angaben in T€", REG, "header")
    hit["p01"], hit["p02"] = [2], [5, 6]
    for r in range(7, ws.max_row + 1):
        konto, name, group = (ws.cell(r, c).value for c in (1, 2, 3)); v = dec(ws.cell(r, ist if skip != "p02" else plan).value)
        if konto in ("*", "**"):
            if not solved("p03", r): add("Regensburg", REG, r, "IT" if konto == "**" else name, v * 1000)
            continue
        check(isinstance(konto, int) and v is not None, REG, r)
        if v > 1000:                                # everything else is below 100 thousand
            check(name == "Gebäudereinigung", REG, r, name)
            v = v if solved("p04", r) else v * 1000
        else: check(v < 110, REG, r, v); v = v if skip == "p01" else v * 1000
        add("Regensburg", REG, r, group, v)
    posted = {}
    for i, r in table(LEE, "Ledger", "Date"):
        if not r["Voucher"]: check(r["Date"].startswith("Queries"), LEE, i); continue
        net, note = dec(r["Net £"]), r["Comment"]
        check(re.fullmatch(r"\d\d/10/2025", r["Date"]) and dec(r["VAT £"]) in (0, r2(net / 5)) and dec(r["Gross £"]) == net + dec(r["VAT £"]), LEE, i, "date or VAT")
        names[MEANS[r["Cost type"]]].add(r["Cost type"]); same = r["Supplier"], r["Supplier ref"]
        if same in posted:
            check(posted[same][1] == net, LEE, i)
            if solved("p06", posted[same][0], i): continue
        posted[same] = i, net
        if (note or "").startswith("pro forma"):
            if solved("p08", i): continue
        else: check(note in HARMLESS, LEE, i, note)
        check(net > 0, LEE, i)
        if r["Description"].startswith("Credit note") and solved("p07", i): net = -net
        add("Leeds", LEE, i, r["Cost type"], money(net, "GBP", "p05"))
    hit["p05"].append(4)
    lines = list(csv.reader(open(HERE / "files" / DAY, encoding="utf-8", newline=""))); check("(US$)" in lines[1][0], DAY, "currency"); hit["p09"].append(2)
    check(lines[2] == [] and lines[3][0] == "Post Date", DAY, "header")
    for i, r in enumerate((dict(zip(lines[3], x)) for x in lines[4:]), 5):
        m, d, y = map(int, r["Post Date"].split("/")); check((m, y) == (10, 2025), DAY, i, "date")
        if d <= 12 and d != m and not solved("p10", i): continue
        amount = Dec(re.sub(r"[$,()]", "", r["Amount"]))
        if r["Amount"].startswith("("):
            if not solved("p11", i): continue
            amount = -amount
        days = re.fullmatch(r"(\d+) days @ \$([\d.]+)", r["Memo"])
        if days and Dec(days[1]) * Dec(days[2]) != amount:
            if solved("p12", i): amount = Dec(days[1]) * Dec(days[2])
        else: check(r["Memo"] in HARMLESS, DAY, i, r["Memo"])
        add("Dayton", DAY, i, r["Category"], money(amount, "USD", "p09"))
    check("Franken" in BOOK[WIN]["Oktober"]["A2"].value, WIN, "currency"); hit["p13"].append(2); hit["p19"].append(4)
    for i, r in table(WIN, "Oktober", "Konto"):
        v = r["Okt 25"]
        if r["Bezeichnung"] == "Total": continue
        if v == "pendent":
            if not solved("p15", i): continue
            v = Dec(re.search(r"Offerte ([\d']+)\.–", r["Bemerkung"])[1].replace("'", ""))
        elif isinstance(v, str):
            check(re.fullmatch(r"\d{1,3}'\d{3}\.\d\d", v), WIN, i, v)
            if not solved("p14", i): continue
            v = Dec(v.replace("'", ""))
        else: v = dec(v); check(r["Bemerkung"] is None, WIN, i)
        add("Winterthur", WIN, i, r["Aufwandgruppe"], money(v, "CHF", "p13"))
    docs = {}
    for f, a, b in ((HO1, 1, 15), (HO2, 15, 31)):
        for i, r in table(f, "Bookings", "Doc."):
            v, same = dec(r["Amount EUR"]), [r[k] for k in ("Date", "Supplier", "Text", "Category", "Amount EUR")]
            check((r["Date"].year, r["Date"].month) == (2025, 10) and a <= r["Date"].day <= b, f, i, "date")
            hidden = BOOK[f]["Bookings"].row_dimensions[i].hidden; check(hidden == (f == HO2 and r["Dept."] == "HR"), f, i, "hidden")
            if hidden and not solved("p17", i): continue
            if r["Doc."] in docs:
                check(docs[r["Doc."]] == same and r["Date"].day == 15, f, i)
                if solved("p16", i): continue
            docs[r["Doc."]] = same
            if "brutto" in (r["Remark"] or ""):
                if solved("p18", i): check(r2(v / Dec("1.19")) * Dec("1.19") == v, f, i); v = r2(v / Dec("1.19"))
            else: check(r["Remark"] in HARMLESS, f, i, r["Remark"])
            check(v > 0 or r["Text"].startswith("Umsatzbonus"), f, i, "negative")
            add("Head Office", f, i, r["Category"], v)
    return out, hit, counted, names

def by(out, k):
    s = defaultdict(Dec)
    for o in out: s[o[k]] += o[2]
    return {a: float(b) for a, b in s.items()}
def total(out): return sum((o[2] for o in out), Dec(0))

base, hit, counted, names = collect()
check(float(total(base)) == KEY["total"], "total", total(base), KEY["total"])
check(by(base, 0) == KEY["units"], "units", by(base, 0)); check(by(base, 1) == KEY["parties"], "parties", by(base, 1))
check({k: sorted(v - {k}) for k, v in names.items() if v - {k}} == KEY["aliases"], "aliases", names)
check(set(MEANS) == set().union(names, *names.values()), "names in human.md", set(MEANS) ^ set().union(names, *names.values()))
check({k: float(v) for k, v in RATE.items()} == KEY["rates"] and all(SEPT[c] != RATE[c] for c in RATE), "rates")

# September: the report, and what the files themselves say about September
prev = {r["Unit"].replace("Plant ", ""): dec(r["Sep 2025"]) for i, r in table(REP, "By unit", "Unit") if i < 13}
group = prev.pop("Group total"); p = KEY["previous"]
cat = {r["Category"]: dec(r["Sep 2025"]) for _, r in table(REP, "By category", "Category")}
check(group == sum(prev.values()) == cat.pop("Group total") == sum(cat.values()), "report sums"); check(set(cat) == set(KEY["parties"]), "report categories")
check({k: float(v) for k, v in prev.items()} == p["units"] and float(group) == p["total"], "previous", prev)
check(float(sum(prev[u] for u in KEY["units"])) == p["like_for_like_total"], "like for like")
check(sum(r2(dec(r["Sep 25"]) * SEPT["CHF"]) for _, r in table(WIN, "Oktober", "Konto") if r["Konto"]) == prev["Winterthur"], "September of Winterthur")
ws = BOOK[REG]["Kostenarten"]; sep = next(c.column for c in ws[5] if c.value == "Sep") + 1
check(sum(dec(ws.cell(r, sep).value) for r in range(7, ws.max_row + 1) if ws.cell(r, 1).value not in ("*", "**")) * 1000 == prev["Regensburg"], "September of Regensburg")
check(set(KEY["expected_units"]) == set(prev) and sorted(set(prev) - set(KEY["units"])) == KEY["missing_units"] == ["R&D Graz"], "missing units")

# every planted problem: ignore only this one and compare the difference; compare the rows
for q in KEY["planted"]:
    other = collect(q["id"])[0]
    check(float(total(other) - total(base)) == q["effect_on_total"], q["id"], "effect", total(other) - total(base), q["effect_on_total"])
    want = "total" if q["effect_on_total"] else "split" if by(other, 0) != by(base, 0) or by(other, 1) != by(base, 1) else "nothing"
    check(want == q["changes"], q["id"], "changes", want)
    if q["id"] != "p20": check(sorted(hit[q["id"]]) == q["rows"], q["id"], "rows", hit[q["id"]], q["rows"])
for t in KEY["traps"]:
    if t["id"] not in ("t01", "t07"): check(all(counted[t["file"], r] == 1 for r in t["rows"]) and t["rows"], t["id"], "trap rows must count")
    else: check(all(BOOK[t["file"]][t["sheet"]].cell(r, 1).value for r in t["rows"]), t["id"])
check(BOOK[REP]["By unit"].cell(KEY["planted"][19]["rows"][0], 1).value == "R&D Graz", "row of Graz")

# form: files, printed totals, cached values, properties, schema
KINDS = set("old_version duplicate total_row currency number_format date_format other_month name_variant missing_file unit_scale gross_net sign cancelled "
            "typo_amount hidden broken_cell checksum text_note header other".split())
files = sorted(x.name for x in (HERE / "files").iterdir()); check(len(files) == 7, files)
for f in (HO1, HO2):
    ws = BOOK[f]["Bookings"]; shown = sum(dec(r["Amount EUR"]) for i, r in table(f, "Bookings", "Doc.") if not ws.row_dimensions[i].hidden)
    check(r2(dec(ws["G2"].value)) == shown, f, "printed total", ws["G2"].value, shown)
rows = [r for _, r in table(WIN, "Oktober", "Konto")]
check(r2(dec(rows[-1]["Okt 25"])) == sum(dec(r["Okt 25"]) or 0 for r in rows[:-1]), WIN, "printed total")
check(BOOK[REG]["Kostenarten"].column_dimensions["D"].hidden, REG, "hidden months")
for f, wb in BOOK.items():
    raw = load_workbook(HERE / "files" / f); n = 0
    for s in raw:
        for row in s.iter_rows():
            n += sum(c.value is not None for c in row) >= 2
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    v = wb[s.title][c.coordinate].value; check(isinstance(v, (int, float)), f, c.coordinate, "no cached value", v)
    check(20 <= n <= 150, f, n, "rows")
check(BOOK[HO1].properties.modified == datetime(2025, 10, 16, 11, 20) and BOOK[HO2].properties.modified == datetime(2025, 11, 3, 17, 35), "modified dates")
text = " ".join(files + [str(c.value) for wb in BOOK.values() for s in wb for row in s.iter_rows() for c in row if c.value] + [(HERE / "files" / DAY).read_text("utf-8")])
for u, others in KEY["unit_aliases"].items(): check(all(o in text for o in others) and u in KEY["expected_units"], "unit names", u, others)
check(12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "numbers of problems and traps")
for q in KEY["planted"] + KEY["traps"]:
    check(q["file"] in files and (q["sheet"] is None if q["file"].endswith("csv") else q["sheet"] in BOOK[q["file"]].sheetnames), q["id"], "place")
    if "kind" in q: check(q["kind"] in KINDS and q["scope"] in ("rows", "column", "sheet", "file"), q["id"], "kind")
print("\n".join(bad) if bad else f"set-14 OK: total {total(base)}, {len(KEY['planted'])} problems and {len(KEY['traps'])} traps checked")
sys.exit(bool(bad))
