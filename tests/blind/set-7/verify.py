#!/usr/bin/env python3
"""Second, independent look at set-7: reads the finished files, applies human.md and compares everything with key.json."""
import csv, datetime as dt, json, re, sys
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
KEY = json.loads((HERE / "key.json").read_text(encoding="utf-8"))
HUMAN = (HERE / "human.md").read_text(encoding="utf-8")
KS, UL, OLD, NEW = "Rechnungsausgang Kassel März 2026.xlsx", "Ulm 03-26.xlsx", "Umsatz_Rostock_Maerz_final.xlsx", "Umsatz_Rostock_Maerz_final_NEU.xlsx"
CH, MS, FEB = "export_chemnitz_202603.csv", "Auftragsliste MS März.xlsx", "Umsatzbericht Februar 2026.xlsx"
# decisions from human.md
CHF, VAT, IN_MARCH = D("1.0645"), D("1.19"), {"HRO-2603-037"}
SAME = {"VSG": "Vossbeck & Söhne Getränkevertrieb GmbH", "Fa. Kaltenmoor": "Kaltenmoor Frischdienst GmbH", "Kaltenmoor Frischd.": "Kaltenmoor Frischdienst GmbH",
        "Hinrichsen Verpackungen": "Verpackungen Hinrichsen GmbH", "Ohlrogge Spedition": "Spedition Ohlrogge GmbH & Co. KG",
        "Futtermittel Averbrok GmbH": "Futtermittel Averbrock GmbH", "Elektrogroßh. Tiemeier": "Elektrogroßhandel Tiemeier GmbH",
        "Baustoffz. Rennefeld": "Baustoffzentrum Rennefeld GmbH"}
PROPER = ["Gießerei Rabenlohe GmbH", "Textilveredlung Mehnert GmbH", "Getriebebau Lauterwald GmbH", "Getränke Siebenhaar oHG", "Stahlhandel Krummenacker GmbH",
          "Vossbeck & Söhne Getränkevertrieb GmbH", "Autoteile Pankratz GmbH", "Kaltenmoor Frischdienst GmbH", "Spedition Ohlrogge GmbH & Co. KG", "Lagerhaus Wilhelmsaue GmbH"]
errors, books = [], {}


def check(ok, *msg):
    if not ok:
        errors.append(" ".join(map(str, msg)))


def cent(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def caps(name):
    return name.upper().translate(str.maketrans({"Ä": "AE", "Ö": "OE", "Ü": "UE", "ß": "SS"}))


def german(text):
    t = text.replace("€", "").strip()
    v = D(t.strip("-").replace(".", "").replace(",", "."))
    return -v if t.endswith("-") else v


def grid(name, sheet, head):
    """Rows below the header as (row number, {column title: value})."""
    if name not in books:
        books[name] = load_workbook(HERE / "files" / name, data_only=True)
    ws = books[name][sheet]
    titles = [c.value for c in ws[head]]
    return [(r[0].row, dict(zip(titles, (c.value for c in r)))) for r in ws.iter_rows(min_row=head + 1)]


def bookings(skip=None):
    """All counting rows as (unit, party, euros). skip = id of the one problem that is ignored. hits = rows each rule touched."""
    out, hits = [], defaultdict(list)

    def hit(pid, row):
        hits[pid].append(row)
        return pid != skip

    seen, kassel = {}, {}
    for i, r in grid(KS, "März 2026", 5):
        no = r["Rechnungs-Nr."]
        if not str(no).startswith("KS "):
            continue
        kassel[no] = i
        if no in seen and hit("p02", i):
            hits["p02"].append(seen[no])
            continue
        seen[no] = i
        if (r["Datum"].year, r["Datum"].month) != (2026, 3) and hit("p08", i):
            continue
        if r["Kunde"] == "VSG":
            hit("p11", i)
        check(cent(D(str(r["Menge"])) * D(str(r["Einzelpreis"]))) == cent(r["Netto"]), "Kassel row", i, "quantity x price")
        out.append(("Kassel", r["Kunde"], cent(r["Netto"])))

    rows = [(i, r) for i, r in grid(UL, "Tabelle1", 3) if r["Beleg"]]
    replaced = {m.group(1): i for i, r in rows for m in [re.search(r"ersetzt (\S+)", r["Bem."] or "")] if m}
    for i, r in rows:
        if r["Beleg"] in replaced and hit("p20", i):
            hits["p20"].append(replaced[r["Beleg"]])
            continue
        check(r["Bel.-Dat."].strftime("%Y-%m") == "2026-03", "Ulm row", i, "date")
        amount, fits = cent(r["Betrag"]), cent(D(str(r["Stk/Std"])) * D(str(r["EP"])))
        if amount != fits and hit("p18", i):
            amount = fits
        if r["Whg"] == "CHF" and hit("p05", i):
            amount = cent(amount * CHF)
        out.append(("Ulm", r["Deb."], amount))

    for name in [NEW] + [OLD] * (skip == "p01"):
        for i, r in grid(name, "Umsatz", 4):
            if not str(r["RE-Nr."]).startswith("HRO-"):
                continue
            date = dt.datetime.strptime(r["RE-Datum"], "%d.%m.%y")
            if date.month != 3 and not (r["RE-Nr."] in IN_MARCH and hit("p09", i)):
                continue
            amount = r["Gesamt €"]
            if isinstance(amount, str):
                amount = german(amount) if hit("p06", i) else 0
            check(skip == "p06" or cent(amount) == cent(D(str(r["Anzahl"])) * D(str(r["Preis €"]))), name, "row", i, "quantity x price")
            out.append(("Rostock", r["Kunde"], cent(amount)))

    raw = (HERE / "files" / CH).read_bytes()
    check(raw[:3] == b"\xef\xbb\xbf", "Chemnitz: BOM")
    for i, r in enumerate(csv.DictReader(raw.decode("utf-8-sig").splitlines(), delimiter=";"), 2):
        if r["BELEGNR"] in kassel and hit("p03", i):
            continue
        if re.fullmatch(r"\d{5}", r["BUDAT"]):
            if not hit("p07", i):
                continue
            date = dt.date(1899, 12, 30) + dt.timedelta(int(r["BUDAT"]))
        else:
            date = dt.datetime.strptime(r["BUDAT"], "%d.%m.%Y")
        check((date.year, date.month) == (2026, 3), "Chemnitz row", i, "date")
        amount = german(r["NETTO"])
        if r["ART"] == "GS" and hit("p15", i):
            amount = -amount
        out.append(("Chemnitz", r["KDNAME"], amount))

    for i, r in grid(MS, "Aufträge", 4):
        if r["Summe"] is None or r["Auftr.-Nr."] == "gesamt":
            continue
        if r["Auftr.-Nr."] is None:
            if hit("p04", i):
                continue
        elif r["Status"].startswith("storn"):
            if hit("p16", i):
                continue
        elif r["Status"] == "offen":
            if hit("p17", i):
                continue
        else:
            check(r["Status"] == "berechnet" and r["vom"].strftime("%Y-%m") == "2026-03", "Münster row", i)
        if r["Kunde"] in SAME:
            hit("p10", i)
        out.append(("Münster", r["Kunde"], cent(cent(r["Summe"]) / VAT) if skip != "p14" else cent(r["Summe"])))
    return out, {k: sorted(set(v)) for k, v in hits.items()}


def total(rows):
    return sum((e for _, _, e in rows), D(0))


rows, hits = bookings()
units, parties, names = defaultdict(D), defaultdict(D), defaultdict(set)
for unit, name, euros in rows:
    proper = SAME.get(name) or next((p for p in PROPER if caps(p) == name), name)
    if proper != name:
        names[proper].add(name)
    units[unit] += euros
    parties[proper] += euros
names["Lagerhaus Wilhelmsaue GmbH"].add("LAGERHAUS WILHELMSAUE GMBH")          # only in the row that does not count
same = lambda a, b: {k: cent(v) for k, v in a.items()} == {k: cent(v) for k, v in b.items()}
check(total(rows) == cent(KEY["total"]), "total", total(rows), KEY["total"])
check(same(units, KEY["units"]), "units", dict(units))
check(same(parties, KEY["parties"]), "parties")
check({k: sorted(v) for k, v in names.items()} == KEY["aliases"], "aliases")
check(KEY["rates"] == {"CHF": float(CHF)}, "rates")
check(sum(map(cent, KEY["parties"].values())) == cent(KEY["total"]) == sum(map(cent, KEY["units"].values())), "sums of the key")

prev = defaultdict(D)
for i, r in grid(FEB, "Februar 2026", 4):
    if r["Bereich"]:
        prev[r["NL"]] += D(str(r["Ist Feb 26"])) * 1000
check(same(prev, KEY["previous"]["units"]) and sum(prev.values()) == cent(KEY["previous"]["total"]), "previous", dict(prev))
check(set(prev) - set(units) == {"Trier"} == set(KEY["missing_units"]) and set(prev) == set(KEY["expected_units"]), "missing unit")
check(sum(v for u, v in prev.items() if u in units) == cent(KEY["previous"]["like_for_like_total"]), "like for like")
check("T€" in books[FEB]["Februar 2026"]["A2"].value, "scale note")

for p in KEY["planted"]:
    effect = total(bookings(p["id"])[0]) - total(rows)
    check(effect == cent(p["effect_on_total"]), p["id"], "effect", effect, p["effect_on_total"])
    check((effect != 0) == (p["changes"] == "total"), p["id"], "changes")
    if p["id"] in hits:
        check(p["rows"] in (hits[p["id"]], []), p["id"], "rows", hits[p["id"]], p["rows"])
    check((HERE / "files" / p["file"]).exists() and (p["sheet"] is None or p["sheet"] in load_workbook(HERE / "files" / p["file"], read_only=True).sheetnames), p["id"], "place")
by = {p["id"]: p for p in KEY["planted"]}
COLUMN = dict(p02="G", p03="H", p04="G", p05="H", p06="G", p07="C", p08="B", p10="C", p11="C", p15="H", p16="H", p17="H", p18="H", p20="I")
for pid, col in COLUMN.items():
    check(by[pid]["cells"] == [f"{col}{i}" for i in (hits[pid][-1:] if pid in ("p02", "p20") else hits[pid])], pid, "cells", by[pid]["cells"])
check([by[x]["cells"] for x in ("p01", "p09", "p12", "p13", "p14", "p19")] == [[], [f"{c}{hits['p09'][0]}" for c in "BH"], [], ["A2"], ["F4", "G4"], ["G59"]], "other cells")
check([by[x]["rows"] for x in ("p01", "p13", "p14", "p19")] == [[], [2], [], [59]], "other rows")
ks = books[KS]["März 2026"]
short = sum(cent(ks.cell(i, 7).value) for i in range(6, 59)) - cent(ks.cell(by["p19"]["rows"][0], 7).value)
check(ks.cell(by["p19"]["rows"][0], 1).value == "Summe" and f"{short}" in by["p19"]["what"], "p19", short)
check(by["p12"]["rows"] == [r[0].row for r in books[FEB]["Februar 2026"].iter_rows(min_row=5) if "Trier" in str(r[0].value)], "p12 rows")
check("inkl. 19 % MwSt." in books[MS]["Aufträge"].cell(books[MS]["Aufträge"].max_row, 1).value, "p14 note")

T = {t["id"]: t for t in KEY["traps"]}
cell = lambda t, c: [load_workbook(HERE / "files" / T[t]["file"], data_only=True)[T[t]["sheet"]][f"{c}{i}"].value for i in T[t]["rows"]]
check(cell("t01", "G") == [590, 590] and len(set(cell("t01", "A"))) == 2 and cell("t01", "J") == ["Gerät 1147", "Gerät 1152"], "t01")
check(cell("t02", "H") == [247050] and set(cell("t03", "C")) == {"Tegeler Metallbau GmbH"} and cell("t04", "G") == [-389], "t02-t04")
check(T["t03"]["rows"] == [i for i, r in grid(MS, "Aufträge", 4) if r["Kunde"] == "Tegeler Metallbau GmbH"] and "Möbelhaus Tegeler KG" in [r["Kunde"] for _, r in grid(KS, "März 2026", 5)], "t03 rows")
check((T["t08"]["file"], T["t08"]["sheet"], T["t08"]["rows"]) == (KS, "Preise 2026", []) and books[KS]["Preise 2026"].max_row > 5, "t08")
check("Stornofrist" in cell("t05", "I")[0] and cell("t06", "G") == [0] and "KW 16" in cell("t07", "H")[0], "t05-t07")

for name in (KS, UL, OLD, NEW, MS, FEB):
    f, v = load_workbook(HERE / "files" / name), load_workbook(HERE / "files" / name, data_only=True)
    check(f.properties.modified.year == 2026 and f.properties.creator, name, "properties")
    for ws in f:
        check(ws.column_dimensions["A"].width > 9 and ws.sheet_state == "visible", name, "layout")
        for c in (c for r in ws.iter_rows() for c in r if isinstance(c.value, str) and c.value.startswith("=")):
            check(v[ws.title][c.coordinate].value is not None, name, c.coordinate, "no cached value")
check(load_workbook(HERE / "files" / OLD).properties.modified < load_workbook(HERE / "files" / NEW).properties.modified, "old version is older")
# human.md: names and rate are there; every amount and invoice number named there is in the files (KS 26-0283 is the one that is missing)
check(all(x in HUMAN for x in ["1 CHF = 1.0645 EUR", "divided by 1.19", *(n for n in SAME if n != "Futtermittel Averbrok GmbH"), "Averbrok", *PROPER[:5]]), "names in human.md")
loaded = [books[n] for n in (KS, UL, NEW, MS, FEB)] + [load_workbook(HERE / "files" / OLD, data_only=True)]
values = [c for b in loaded for ws in b for r in ws.iter_rows(values_only=True) for c in r if c is not None]
told = {D(x.replace(",", "")) for x in re.findall(r"(?<![\d,.])\d[\d,]*\.\d\d(?!\d)", HUMAN)}
check(told - {cent(abs(c)) for c in values if isinstance(c, (int, float))} == {VAT, D("1008.00")} and D(6) * 168 == 1008, "amounts in human.md", told)
numbers = set(re.findall(r"KS 26-\d+|HRO-2603-\d+|26-U-\d+", HUMAN))
check(len(numbers) >= 11 and numbers - set(map(str, values)) == {"KS 26-0283"}, "invoice numbers in human.md", numbers)
places = " ".join([KS, UL, OLD, NEW, CH, MS, FEB, *map(str, values)])
check(all(a in places for v in KEY["unit_aliases"].values() for a in v), "unit aliases")
check(len(KEY["planted"]) in range(12, 21) and len(KEY["traps"]) in range(4, 9), "number of problems")

print("set-7:", "OK, everything agrees" if not errors else "\n  ".join(["DIFFERENCES"] + errors))
sys.exit(bool(errors))
