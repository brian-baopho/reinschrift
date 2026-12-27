#!/usr/bin/env python3
"""Independent check of set 10: reads the finished files again, applies human.md and compares with key.json."""
import csv, datetime as dt, json, re, sys
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
import openpyxl

HERE = Path(__file__).resolve().parent
FILES = HERE / "files"
key = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
PB, KS, FD, OLD, SI, EF, AUG = ("Paderborn_Umsatz_09-2026.xlsx", "Kassel Sept 26.xlsx", "Fulda_Faktura_2026_09.xlsx", "Fulda_Faktura_2026_09_vorab.xlsx",
                                "siegen_export_0926.csv", "Erfurt_Rechnungen_September.xlsx", "Monatsübersicht_August_2026.xlsx")
errors = []
def check(ok, text):
    if not ok: errors.append(text)
cents = lambda x: x.quantize(D("0.01"), ROUND_HALF_UP)
def sheet(name, title=None, data_only=True):
    wb = openpyxl.load_workbook(FILES / name, data_only=data_only)
    ws = wb[title] if title else wb.worksheets[0]
    return [(r[0].row, [c.value for c in r]) for r in ws.iter_rows()]
def money(v):
    """number or German text -> Decimal; None if there is no readable amount"""
    if isinstance(v, (int, float)): return D(str(round(v, 6)))
    if not v or v.startswith("#"): return None
    t = re.sub(r"EUR|€|\s", "", v)
    t = re.sub(r",--?$", "", t)
    minus = t.endswith("-")
    return D(t.rstrip("-").replace(".", "").replace(",", ".")) * (-1 if minus else 1)
def when(v):
    if isinstance(v, dt.datetime): return v.date()
    if isinstance(v, int): return dt.date(1899, 12, 30) + dt.timedelta(v)
    m = re.search(r"(\d+)\.\s*(\d+|Sept)\.", v)
    return dt.date(2026, 9 if m[2] == "Sept" else int(m[2]), int(m[1]))

# names as a colleague would settle them with human.md and the customer sheet of the August report
report = {r[0]: r[1:8] for n, r in sheet(AUG, "Kunden") if n > 3 and r[0] and r[0] != "Summe"}
SHORT = {"htb": "Hoch- und Tiefbau Brandis GmbH", "brandis": "Hoch- und Tiefbau Brandis GmbH", "südhang": "PV Südhang Solartechnik GmbH", "eggetal": "Stadtwerke Eggetal", "steigerblick": "Wohnungsgenossenschaft Steigerblick eG",
         "hohenwedel": "Bauhof der Gemeinde Hohenwedel", "hartung & sohn": "Elektro Hartung & Sohn", "kilian": "Kath. Kirchengemeinde St. Kilian", "wilnsberg": "Logistikpark Wilnsberg GmbH", "dahlkamp": "Möbelhaus Dahlkamp KG", "querfurth": "Obsthof Querfurth"}
def customer(name):
    t = name.lower().replace("ß", "ss")
    for a, b in (("suedhang", "südhang"), ("toerner", "törner"), ("rhoenland", "rhönland"), ("kaeltebau", "kältebau"), ("saegewerk", "sägewerk")): t = t.replace(a, b)
    for k, v in SHORT.items():
        if k in t: return v
    hits = [c for c in report if any(w in t.replace("+", " ").split() for w in re.findall(r"[a-zäöüß]{6,}", c.lower()) if w not in ("elektro", "schreinerei", "zimmerei", "spedition", "metallbau", "tiefbau", "autohaus", "glasbau", "landschaftsbau", "innenausbau", "dachtechnik", "fassadenbau", "malerbetrieb", "gebäudereinigung", "veranstaltungstechnik", "stuckateurbetrieb", "baugesellschaft", "sägewerk", "kältebau", "landmaschinen", "garten"))]
    hits = [h for h in hits if h != "Elektro Hartung & Sohn"]
    assert len(hits) == 1, (name, hits)
    return hits[0]

def month(off=None):
    """the correct month; off = one planted problem (kind, file) that is ignored on purpose"""
    units, parties, found, spelled = defaultdict(D), defaultdict(D), defaultdict(set), set()
    def hit(kind, file, *rows):
        found[kind, file].update(rows)
        return off != (kind, file)
    def add(unit, name, x):
        units[unit] += cents(x); parties[customer(name)] += cents(x); spelled.add(name)
    seen, pb = {}, set()
    for r, (no, d, who, what, n, price, net, note) in sheet(PB):
        if not isinstance(d, dt.datetime): continue
        x = money(net); check(x == money(n) * money(price), f"{PB} row {r}: days x rate"); pb.add(no)
        if d.month != 9 and hit("other_month", PB, r): continue
        if note and note.startswith("storniert") and hit("cancelled", PB, r): continue
        if no in seen and hit("duplicate", PB, seen[no], r): continue
        seen[no] = r; add("Paderborn", who, x)
    block = D(0)
    for r, (no, d, who, what, net, note) in sheet(KS)[1:]:
        if not no:
            if net and not what:
                check(money(net) == block, f"{KS} row {r}: subtotal"); block = D(0)
                if not hit("total_row", KS, r): units["Kassel"] += money(net)
            continue
        x = money(net); block += x
        if when(d).month != 9: errors.append(f"{KS} row {r}: month")
        if not isinstance(d, dt.datetime): hit("date_format", KS, r)
        if customer(who) != who: hit("name_variant", KS, r)
        if what.startswith("Kaution") and hit("other", KS, r): continue
        if no in pb and hit("duplicate", KS, r): continue
        if isinstance(net, str) and not hit("number_format", KS, r): continue
        add("Kassel", who, x)
    for name in (FD, OLD):
        for r, (no, d, who, what, a, b, n, price, net, note) in sheet(name):
            if not isinstance(d, dt.datetime): 
                if no == "Summe netto" and net == "#REF!": hit("broken_cell", FD, r)
                continue
            check((b - a).days + 1 == n and d.month == 9, f"{name} row {r}: period")
            x, right = money(net), money(n) * money(price)
            if name == OLD:
                if not hit("old_version", FD): add("Fulda", who, x)
                continue
            if x is None and not hit("broken_cell", FD, r): continue
            if x is not None and x != right and not hit("typo_amount", FD, r): right = x
            add("Fulda", who, right)
    with open(FILES / SI, encoding="utf-8-sig", newline="") as f: si = list(csv.DictReader(f, delimiter=";"))
    for r, z in enumerate(si, 2):
        x, unit = money(z["NTO"]), "Siegen"
        check(x == money(z["MGE"]) * money(z["EP"]) and cents(x * D("1.19")) == money(z["BTO"]), f"{SI} row {r}: amounts")
        if customer(z["NAME1"]).endswith("Brandis GmbH"): hit("name_variant", SI, r)
        if z["BELDAT"][:6] != "202609" and hit("other_month", SI, r): continue
        if z["KZ"] == "GS" and hit("sign", SI, r): x = -x
        if "UMSATZ BITTE DORT" in z["TXT"] and hit("text_note", SI, r): unit = "Fulda"
        add(unit, z["NAME1"], x)
    for r, (no, d, who, what, gross, paid) in sheet(EF):
        if not isinstance(d, dt.datetime): continue
        check(d.month == 9, f"{EF} row {r}: month")
        add("Erfurt", who, money(gross) / D("1.19") if hit("gross_net", EF, r) else money(gross))
    return units, parties, found, spelled

units, parties, found, spelled = month()
total = sum(units.values())
same = lambda a, b: {k: D(str(v)) for k, v in a.items()} == dict(b)
check(D(str(key["total"])) == total, f"total {total}")
check(same(key["units"], units), f"units {dict(units)}")
check(same(key["parties"], parties) and sum(parties.values()) == total, "parties")
aug = {n: money(r[2]) for r_, r in sheet(AUG, "Stationen") if r[0] in (code := {"PB": "Paderborn", "KS": "Kassel", "FD": "Fulda", "SI": "Siegen", "EF": "Erfurt", "WÜ": "Würzburg"}) for n in [code[r[0]]]}
prev = key["previous"]
check(same(prev["units"], aug) and D(str(prev["total"])) == sum(aug.values()), "August")
check(D(str(prev["like_for_like_total"])) == sum(v for k, v in aug.items() if k in units), "August like for like")
check(sorted(key["missing_units"]) == sorted(set(aug) - set(units)) and set(key["expected_units"]) == set(aug), "missing units")
for col, unit in enumerate(["Paderborn", "Kassel", "Fulda", "Siegen", "Erfurt", "Würzburg"]):
    check(sum(money(r[col]) or 0 for r in report.values()) == aug[unit], f"August customers {unit}")

for p in key["planted"]:
    label = (p["kind"], p["file"])
    if label == ("missing_file", None): check(p["effect_on_total"] == 0, "missing_file"); continue
    if p["kind"] == "old_version": label = ("old_version", FD)
    u = month(label)[0]
    check(cents(sum(u.values()) - total) == D(str(p["effect_on_total"])), f"{p['id']} effect {sum(u.values()) - total}")
    check(p["changes"] == ("total" if p["effect_on_total"] else p["changes"]) and (p["changes"] == "split") == (not p["effect_on_total"] and p["kind"] in ("text_note", "name_variant")), f"{p['id']} changes")
    if p["kind"] not in ("header", "old_version"): check(set(p["rows"]) == found[label], f"{p['id']} rows {sorted(found[label])}")
heads = {p["file"]: p["rows"] for p in key["planted"] if p["kind"] == "header"}
check(heads == {FD: [4, 5], SI: [1]} and dict(sheet(FD))[4][0] == "Rechnung" and dict(sheet(FD))[5][:2] == ["Nr.", "Datum"], "header rows")
check(re.search(r"PB-26-\d+ is in the Paderborn list twice", (HERE / "human.md").read_text(encoding="utf-8"))[0].split()[0] == dict(sheet(PB))[next(p for p in key["planted"] if p["kind"] == "duplicate" and p["file"] == PB)["rows"][0]][0], "invoice number in human.md")
check(len({(p["kind"], p["file"]) for p in key["planted"]}) == len(key["planted"]) and 12 <= len(key["planted"]) <= 20 and 4 <= len(key["traps"]) <= 8, "number of problems")
known = {n for c, v in key["aliases"].items() for n in v}
check(all(n in known and n in key["aliases"][customer(n)] for n in spelled if n not in report) and known <= spelled and all(customer(n) == n for n in report), "aliases")
check(set(key["parties"]) <= set(report), "canonical names")

text = " ".join(str(v) for n in (PB, KS, FD, EF, AUG) for t in openpyxl.load_workbook(FILES / n).sheetnames for _, r in sheet(n, t) for v in r if v) + SI
check(all(a in text for v in key["unit_aliases"].values() for a in v), "unit aliases")
for n in (PB, KS, FD, OLD, EF, AUG):
    for t in openpyxl.load_workbook(FILES / n).sheetnames:
        for (r, a), (_, b) in zip(sheet(n, t, False), sheet(n, t)):
            check(all(y is not None for x, y in zip(a, b) if isinstance(x, str) and x.startswith("=")), f"{n} {t} row {r}: no cached value")
stamp = {n: openpyxl.load_workbook(FILES / n).properties.modified for n in (FD, OLD)}
check(stamp[OLD] < stamp[FD] and stamp[FD].year == 2026, "modified dates")
for t in key["ordinary_total_rows"]: check("umme" in str(row := dict(sheet(t["file"], t["sheet"]))[t["row"]]) or "esamt" in str(row), f"total row {t}")
print("set-10:", "all checks passed" if not errors else "FAILED\n" + "\n".join(errors))
sys.exit(bool(errors))
