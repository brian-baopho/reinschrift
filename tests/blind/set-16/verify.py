#!/usr/bin/env python3
"""Reads files/ again without make.py, applies the decisions from the files and human.md, and compares everything with key.json."""
import csv, datetime as dt, json, re, sys, unicodedata, zipfile
from collections import Counter, defaultdict
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
FILES, human = HERE / "files", (HERE / "human.md").read_text(encoding="utf-8")
key = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
G, H, HO, K, P, S, SEP = ("Umsatzliste GÖ Oktober 2025.xlsx", "Halle Rechnungsausgang 10-25.xlsx", "Halle Rechnungsausgang 10-25_final.xlsx", "KN_Umsatz_Okt.xlsx",
                          "Rechnungen Passau Oktober.xlsx", "SI_Fakturaexport_202510.csv", "Monatsbericht September 2025.xlsx")
cent = lambda x: D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)
RATE = D(re.search(r"1 CHF = ([\d.]+) EUR", human)[1])
MAIL = dict(re.findall(r"- (HAL/25/\d+) .*? is ([\d,.]+) EUR net", human))
ALIAS = dict(re.findall(r'- "([^"]+)" is ([^\n]+)\.\n', human))
problems = []


def check(ok, *text):
    if not ok:
        problems.append(" ".join(map(str, text)))


def sheet(file, tab=0):
    wb = load_workbook(FILES / file, data_only=True)
    ws = wb[tab] if isinstance(tab, str) else wb.worksheets[tab]
    return ws, [[c.value for c in row] for row in ws.iter_rows()]


# customers of the September report are the canonical names
_, cust = sheet(SEP, "Kunden")
canon = sorted({r[0] for r in cust[1:]})
flat = lambda s: re.sub(r"[^a-z0-9&]", "", s.lower().replace("ä", "ae").replace("ö", "oe").replace("ü", "ue").replace("ß", "ss"))
bare = {flat(c): c for c in canon}


def customer(name):
    hit = name if name in canon else ALIAS.get(name) or bare.get(flat(name))
    check(hit in canon, "unknown customer", name)
    return hit


names, asked = defaultdict(set), set()


def run(skip=None):
    """All decisions, except the one that is skipped: (kind, file). Returns counted rows and the rows every decision touched."""
    rows, hit = [], defaultdict(set)

    def do(*decision):
        asked.add(decision)
        return decision != skip

    def add(file, r, unit, name, amount):
        names[customer(name)].add(name)
        rows.append((file, r, unit, customer(name), amount))

    # Göttingen
    _, g = sheet(G)
    goe = {}
    for r, (no, date, name, _, hours, rate, mat, net, note) in enumerate(g[4:], 5):
        if not no and net is not None:
            hit["total_row", G].add(r)
            if not do("total_row", G) and isinstance(net, (int, float)):
                rows.append((G, r, "Göttingen", "?", cent(net)))
        if not str(no).startswith("GÖ-"):
            continue
        parts = cent(D(str(hours)) * D(str(rate)) + D(str(mat)))
        goe[no] = parts
        check(date.month == 10 and date.year == 2025, "GÖ date", r)
        if net == "#REF!":
            hit["broken_cell", G].add(r)
            net = parts if do("broken_cell", G) else 0
        check(net == 0 or cent(net) == parts, "GÖ amount", r)
        if "hinfällig" in (note or ""):
            hit["cancelled", G].add(r)
            if do("cancelled", G):
                continue
        if "Umsatz erst mit Schlussrechnung im November" in (note or ""):
            hit["text_note", G].add(r)
            if do("text_note", G):
                continue
        add(G, r, "Göttingen", name, cent(net))

    # Halle, valid list and old list
    ws, h = sheet(H)
    _, o = sheet(HO)
    stand = lambda t: dt.datetime.strptime(t[1][0][7:], "%d.%m.%Y")
    check(stand(h) > stand(o) and f'"{H}"' in human, "valid Halle file")
    old, new = {x[1]: x for x in o[4:]}, {x[1]: x for x in h[4:]}
    check(set(old) < set(new) and sum(old[n][5] != new[n][5] for n in old) == 2, "old list is not contained in the new one")
    if not do("old_version", HO):
        rows += [(HO, 0, "Halle", customer(x[3]), cent(x[5])) for x in old.values()]
    for r, (_, no, date, name, what, net, note) in enumerate(h[4:], 5):
        if ws.row_dimensions[r].hidden:
            check(no.startswith("KV") and "Kostenvoranschlag" in what, "hidden row", r)
            hit["hidden", H].add(r)
            if do("hidden", H):
                continue
        if no in goe:
            check(cent(net) == goe[no], "shared invoice", no)
            hit["duplicate", H].add(r)
            if do("duplicate", H):
                continue
        if isinstance(date, (int, float)):
            hit["date_format", H].add(r)
            if not do("date_format", H):
                continue
            date = dt.datetime(1899, 12, 30) + dt.timedelta(date)
        check(date.month == 10 and date.year == 2025, "Halle date", r)
        if not isinstance(net, (int, float)):
            hit["broken_cell", H].add(r)
            net = MAIL[no].replace(",", "") if do("broken_cell", H) else 0
        if name in ALIAS:
            hit["name_variant", H].add(r)
        add(H, r, "Halle", name, cent(net))

    # Konstanz
    _, k = sheet(K)
    for r, (no, date, name, _, _, hours, rate, mat, net, cur, note) in enumerate(k[3:], 4):
        if not hours:
            continue
        check(re.fullmatch(r"\d\d\.10\.25", date), "KN date", r)
        text = isinstance(net, str)
        amount, mat = (D(str(v).replace("'", "")) for v in (net, mat))
        check(text == (cur == "CHF"), "KN text amount", r)
        if text:
            hit["number_format", K].add(r)
        if amount != D(str(hours)) * D(str(rate)) + mat:
            hit["typo_amount", K].add(r)
            check(amount == 10 * (D(str(hours)) * D(str(rate)) + mat), "KN typo", r)
            if do("typo_amount", K):
                amount /= 10
        if cur == "CHF":
            hit["currency", K].add(r)
            exact = amount * (RATE if do("currency", K) else 1)
            check(exact * 100 % 1 != D("0.5"), "rounding tie", r)
            amount = cent(exact)
        add(K, r, "Konstanz", name, amount if do("number_format", K) or not text else D(0))

    # Passau
    _, p = sheet(P)
    check(any("brutto" in str(x[0]) for x in p[-3:]), "note about VAT")
    for r, (no, date, name, town, _, vat, gross, _, _) in enumerate(p[3:], 4):
        if not date:
            continue
        check((vat == 0) == ("(AT)" in town), "Passau VAT", r)
        net = cent(D(str(gross)) / (1 + D(vat) / 100)) if do("gross_net", P) else cent(gross)
        if (date.year, date.month) != (2025, 10):
            hit["other_month", P].add(r)
            if do("other_month", P):
                continue
        add(P, r, "Passau", name, net)

    # Siegen
    s = list(csv.reader((FILES / S).read_text(encoding="utf-8-sig").splitlines(), delimiter=";"))
    count, done = Counter(x[0] for x in s[1:]), {}
    for r, (no, art, date, _, name, _, net, note) in enumerate(s[1:], 2):
        amount, unit = D(net.replace(".", "").replace(",", ".")), "Siegen"
        check(re.fullmatch(r"\d\d\.10\.2025", date), "SI date", r)
        if name not in canon:
            hit["name_variant", S].add(r)
        if count[no] > 1:
            hit["duplicate", S].add(r)
            if no in done:
                check(done[no] == s[r - 1], "SI duplicate differs", r)
                if do("duplicate", S):
                    continue
            done[no] = s[r - 1]
        if art == "GS":
            hit["sign", S].add(r)
            amount = -amount if do("sign", S) else amount
        if "Umsatz bitte dort" in note:
            hit["text_note", S].add(r)
            unit = "Göttingen" if do("text_note", S) else unit
        add(S, r, unit, name, amount)
    return rows, hit


def total(rows):
    return sum(x[4] for x in rows)


rows, hit = run()
units, parties = defaultdict(D), defaultdict(D)
for _, _, u, c, a in rows:
    units[u] += a
    parties[c] += a
num = lambda x: cent(x)
check(total(rows) == num(key["total"]), "total", total(rows), key["total"])
check({u: num(v) for u, v in key["units"].items()} == units, "units", dict(units))
check({u: num(v) for u, v in key["parties"].items()} == parties, "parties", dict(parties))
check({c: sorted(v - {c}) for c, v in names.items() if v - {c}} == key["aliases"], "aliases", dict(names))

# previous month
_, n = sheet(SEP, "Niederlassungen")
prev = {re.sub(r"^NL |/Saale", "", r[0]): cent(r[2]) for r in n[4:10]}
check(prev == {u: num(v) for u, v in key["previous"]["units"].items()} and sum(prev.values()) == num(key["previous"]["total"]) == cent(n[10][2]), "previous", prev)
check(sum(v for u, v in prev.items() if u in units) == num(key["previous"]["like_for_like_total"]), "like for like")
check(all(sum(cent(r[2]) for r in cust[1:] if r[1] == u) == v for u, v in prev.items()), "September customers")
check(sorted(set(prev) - set(units)) == key["missing_units"] and sorted(prev) == sorted(key["expected_units"]), "missing units")
check(key["rates"] == {"CHF": float(RATE)}, "rates")

# every planted problem: rows and effect; ignoring it must change the total exactly as the key says
for p in key["planted"]:
    k = (p["kind"], p["file"])
    if p["scope"] == "rows":
        check(sorted(hit[k]) == p["rows"], p["id"], "rows", sorted(hit[k]), p["rows"])
        check(all(int(re.sub(r"\D", "", c)) in p["rows"] for c in p["cells"]), p["id"], "cells")
    effect = total(run(k)[0]) - total(rows)
    check(effect == cent(p["effect_on_total"]) and (effect != 0) == (p["changes"] == "total"), p["id"], "effect", effect, p["effect_on_total"])
planted = {(p["kind"], p["file"]) for p in key["planted"]}
check(asked | set(hit) == {k for k in planted if k[1]}, "the key does not list exactly the decisions", planted ^ (asked | set(hit)))
check(("missing_file" in {k for k, _ in planted}) == bool(key["missing_units"]), "missing unit is not listed")

# traps count with exactly the amount in the file
counted = {(f, r): a for f, r, _, _, a in rows}
for t in key["traps"]:
    check(all((t["file"], r) in counted for r in t["rows"]), t["id"], "is not counted")
same = Counter((f, c, a) for f, _, _, c, a in rows)
twins = [k for k, v in same.items() if v > 1]
check(len(twins) == 1 and twins[0][0] == G, "identical amounts", twins)

# condition of the files: calculated values, properties, sizes, names in human.md
saved = {}
for f in sorted(FILES.glob("*.xlsx")):
    a, b = load_workbook(f, data_only=True), load_workbook(f)
    for ws in b:
        for row in ws.iter_rows():
            for c in row:
                check(c.data_type != "f" or a[ws.title][c.coordinate].value is not None, f.name, c.coordinate, "has no calculated value")
    saved[f.name] = re.search(r"<dcterms:modified[^>]*>([^<]+)", zipfile.ZipFile(f).read("docProps/core.xml").decode())[1]
    check("2025-10-08" <= saved[f.name] < "2025-11-06" and a.properties.creator != "openpyxl", f.name, "properties")
    check(unicodedata.is_normalized("NFC", f.name), f.name, "file name")
check(saved[HO] < saved[H], "the older Halle file must have the older date")
for no in re.findall(r"(?:GÖ-25-|HAL/25/|KN )[\d/]+|\b251\d{5}\b", human):
    check(any(no == str(x[0]) or no == str(x[1]) for f in (G, H, K) for x in sheet(f)[1]) or no in (FILES / S).read_text(encoding="utf-8-sig"), "human.md:", no)
print("set-16:", f"total {total(rows):,.2f}", "- OK, everything agrees with key.json" if not problems else "- NOT OK")
print("\n".join(problems))
sys.exit(bool(problems))
