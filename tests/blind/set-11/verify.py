#!/usr/bin/env python3
"""Independent check of set 11: reads the finished files again, applies human.md and compares with key.json."""
import csv, datetime as dt, json, re, sys
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
import openpyxl

HERE = Path(__file__).resolve().parent
FILES = HERE / "files"
key = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
human = (HERE / "human.md").read_text(encoding="utf-8")
SH, RG, WI, AD, SM, OC = ("Sheffield costs Nov-25.xlsx", "Kostenbericht_Werk_Regensburg_2025.xlsx", "Winterthur_Aufwand_11-2025.xlsx", "KST_4100_4200_Nov25.csv",
                          "Sales & Marketing costs November.xlsx", "Group cost report 2025-10.xlsx")
errors = []
def check(ok, text):
    if not ok: errors.append(text)
# rates and cost types are taken from the text of human.md, not from the key
rate = {c: D(v) for c, v in re.findall(r"1 (GBP|CHF|USD) = ([\d.]+) EUR", human)} | {"EUR": D(1)}
group = {}
for g, names in re.findall(r"^- ([^:\n]+): (.+)$", human.split("Cost types")[1].split("Single cases")[0], re.M):
    for n in [g, *re.sub(r" \(.*?\)", "", names).split(", ")]: group[n] = g
def cents(x):
    check(abs(x * 100 % 1 - D("0.5")) > D("1e-6"), f"{x} lies exactly between two cents")
    return x.quantize(D("0.01"), ROUND_HALF_UP)
def cells(name, title=None, data_only=True):
    wb = openpyxl.load_workbook(FILES / name, data_only=data_only)
    return {r[0].row: list(r) for r in (wb[title] if title else wb.worksheets[0]).iter_rows()}
def money(v):
    if isinstance(v, (int, float)): return D(str(round(v, 6)))
    return D(re.sub(r"[’']", "", v).replace("–", "00"))

def month(off=None):
    """the correct month; off = one planted problem (kind, file, scope) that is ignored on purpose"""
    units, parties, found, names, refs = defaultdict(D), defaultdict(D), defaultdict(set), set(), {}
    def hit(kind, file, scope, *rows):
        found[kind, file, scope].update(rows)
        return off != (kind, file, scope)
    def add(unit, kind, x):
        units[unit] += x; parties[group[kind]] += x; names.add(kind)
    pound = rate["GBP"] if hit("currency", SH, "file", 3) else D(1)
    for r, row in cells(SH, "Nov-25").items():
        d, voucher, who, ref, text, kind, net, vat, gross, note = [c.value for c in row]
        if not isinstance(d, dt.datetime): continue
        x = money(net); check(money(gross) == x + money(vat), f"{SH} row {r}: gross")
        if d.month != 11 and hit("other_month", SH, "rows", r): continue
        if ref and ref in refs and hit("duplicate", SH, "rows", refs[ref], r): continue
        refs[ref] = r
        if text.startswith("Credit note") and hit("sign", SH, "rows", r): x = -x
        add("Sheffield", kind, cents(x * pound))
    if not hit("hidden", SH, "sheet"):
        for row in cells(SH, "draft 18 Nov").values():
            if isinstance(row[0].value, dt.datetime): add("Sheffield", row[5].value, cents(money(row[6].value) * pound))
    rg = cells(RG)
    check([c.value for c in rg[4]][13:15] == ["Nov", None] and [c.value for c in rg[5]][13:15] == ["Plan", "Ist"], "Regensburg header")
    column = 14 if hit("header", RG, "column", 4, 5) else 13
    scale = 1000 if hit("unit_scale", RG, "file", 2) else 1
    for r, row in rg.items():
        if r < 6: continue
        konto, text, kind, *_ = [c.value for c in row]
        if konto and kind:
            hit("name_variant", RG, "column", r)
            x, usual = money(row[column].value), [money(c.value) for c in row[3:13]]
            if column == 14 and x > 0 and x > 3 * max(usual) and hit("typo_amount", RG, "rows", r): x = x / 10; check(f"{x * 1000:,.0f} euros" in human, "corrected cleaning bill")
            units["Regensburg"] += x * scale; parties[group[kind]] += x * scale; names.add(kind)
        elif text and text.startswith("Summe") and not hit("total_row", RG, "rows", r): units["Regensburg"] += money(row[14].value) * scale
    for r, row in cells(WI).items():
        d, no, who, text, kind, cur, amount, note = [c.value for c in row]
        if not isinstance(d, dt.datetime): continue
        check(d.month == 11, f"{WI} row {r}: month")
        x = money(amount)
        if isinstance(amount, str): keep = hit("number_format", WI, "rows", r)
        if note and "annulliert" in note and hit("cancelled", WI, "rows", r): continue
        if isinstance(amount, str) and not keep: continue
        if cur == "EUR" and not hit("currency", WI, "rows", r): cur = "CHF"
        if cur == "CHF" and not hit("currency", WI, "column", 4): cur = "EUR"
        add("Winterthur", kind, cents(x * rate[cur]))
    stands = [c[3].value for c in cells(SM).values()]
    with open(FILES / AD, encoding="utf-8", newline="") as f: rows = list(csv.DictReader(f, delimiter=";"))
    for r, z in enumerate(rows, 2):
        t = z["Betrag HW"]
        x = D(t.rstrip("-").replace(".", "").replace(",", ".")) * (-1 if t.endswith("-") else 1)
        unit = {"4100": "Administration", "4200": "HR"}[z["KST"]]
        check(z["Buch.-Dat."].endswith(".11.2025") and z["Wä"] == "EUR" and (z["KST"] == "4100") == (z["KST-Bez."] == "Verwaltung"), f"{AD} row {r}")
        if any(s and s in z["Buchungstext"] for s in stands) and hit("duplicate", AD, "rows", r): continue
        if "gehört zu 4200" in z["Buchungstext"] and hit("text_note", AD, "rows", r): unit = "HR"
        add(unit, z["Kostenart"], x)
    for r, row in cells(SM).items():
        if r == 1: continue
        day, voucher, who, ref, text, kind, amount, note = [c.value for c in row]
        m, d, y = map(int, day.split("/")); check((m, y) == (11, 2025), f"{SM} row {r}: month")
        if not hit("date_format", SM, "column", r) and d <= 12 and d != 11: continue
        if amount == "tbc":
            if not hit("broken_cell", SM, "rows", r): continue
            amount = 3400; check("3,400.00 euros" in human and "3,400.00" in note, "photos")
        cur = "USD" if "$$" in row[6].number_format else "EUR"
        if cur == "USD" and not hit("currency", SM, "rows", r): cur = "EUR"
        add("Sales & Marketing", kind, cents(money(amount) * rate[cur]))
    return units, parties, found, names

units, parties, found, names = month()
total = sum(units.values())
same = lambda a, b: {k: D(str(v)) for k, v in a.items()} == {k: v for k, v in b.items()}
check(D(str(key["total"])) == total, f"total {total}")
check(same(key["units"], units), f"units {dict(units)}")
check(same(key["parties"], parties) and sum(parties.values()) == total, "parties")
check({k: D(str(v)) for k, v in key["rates"].items()} == {k: v for k, v in rate.items() if k != "EUR"}, "rates")
before, group_total = defaultdict(D), None
for r, row in cells(OC).items():
    a, b, _, x, *_ = [c.value for c in row]
    if r > 4 and b: before[a] += money(x); check(b in key["parties"], f"cost type {b}")
    elif r > 4 and a == "Total Group": group_total = money(x)
    elif r > 4 and a: check(money(x) == before[a[6:]], a)
prev = key["previous"]
check(same(prev["units"], before) and D(str(prev["total"])) == sum(before.values()) == group_total, "October")
check(D(str(prev["like_for_like_total"])) == sum(v for k, v in before.items() if k in units), "October like for like")
check(key["missing_units"] == [k for k in before if k not in units] and set(key["expected_units"]) == set(before), "missing units")
check(sum(money(row[12].value) for r, row in cells(RG).items() if r > 5 and row[2].value) * 1000 == before["Regensburg"], "October column in Regensburg")

for p in key["planted"]:
    label = (p["kind"], p["file"], p["scope"])
    if p["kind"] == "missing_file": check(p["effect_on_total"] == 0, "missing_file"); continue
    effect = sum(month(label)[0].values()) - total
    check(effect.quantize(D("0.01"), ROUND_HALF_UP) == D(str(p["effect_on_total"])), f"{p['id']} effect {effect}")
    check(p["changes"] == ("total" if effect else "split"), f"{p['id']} changes")
    check(set(p["rows"]) == found[label], f"{p['id']} rows {sorted(found[label])}")
check(len({(p["kind"], p["file"], p["scope"]) for p in key["planted"]}) == len(key["planted"]) and 12 <= len(key["planted"]) <= 20 and 4 <= len(key["traps"]) <= 8, "number of problems")
check({n for g, v in key["aliases"].items() for n in v} == {n for n in names if n != group[n]} and all(group[n] == g for g, v in key["aliases"].items() for n in v), "aliases")
text = " ".join(str(c.value) for n in (SH, RG, WI, SM, OC) for t in openpyxl.load_workbook(FILES / n).sheetnames for row in cells(n, t).values() for c in row if c.value) + (FILES / AD).read_text(encoding="utf-8")
check(all(a in text for v in key["unit_aliases"].values() for a in v), "unit aliases")
for n in (SH, RG, WI, SM, OC):
    for t in openpyxl.load_workbook(FILES / n).sheetnames:
        for (r, a), b in zip(cells(n, t, False).items(), cells(n, t).values()):
            check(all(y.value is not None for x, y in zip(a, b) if x.data_type == "f"), f"{n} {t} row {r}: no cached value")
    p = openpyxl.load_workbook(FILES / n).properties
    check(p.created < p.modified and p.modified.year == 2025, f"{n}: dates in the properties")
wb = openpyxl.load_workbook(FILES / SH)
check(wb["draft 18 Nov"].sheet_state == "hidden" and wb["Nov-25"].sheet_state == "visible", "hidden sheet")
for t in key["ordinary_total_rows"]: check(re.match("Total|Gesamt", str(next(c.value for c in cells(t["file"], t["sheet"])[t["row"]] if c.value))), f"total row {t}")
print("set-11:", "all checks passed" if not errors else "FAILED\n" + "\n".join(dict.fromkeys(errors)))
sys.exit(bool(errors))
