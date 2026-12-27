#!/usr/bin/env python3
"""set-13: reads the finished files again, applies the decisions of human.md and compares everything with key.json."""
import csv, json, re, sys
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import Decimal as Dec, ROUND_HALF_UP
from pathlib import Path
from openpyxl import load_workbook

HERE = Path(__file__).resolve().parent
KEY = json.loads((HERE / "key.json").read_text("utf-8"))
A, B, C, PB, PBO, HI, REP = ("Umsatz_Braunschweig_März_2026.xlsx", "Kassel 03-26.xlsx", "RA-Buch_Magdeburg_2026.xlsx", "Umsatzliste_Paderborn_Mrz26.xlsx",
                             "Umsatzliste_Paderborn_Mrz26_final.xlsx", "export_hildesheim_202603.csv", "Monatsbericht_Februar_2026.xlsx")
bad = []
def check(ok, *what):
    if not ok: bad.append(" ".join(map(str, what)))
def r2(x): return x.quantize(Dec("0.01"), ROUND_HALF_UP)
def dec(v): return Dec(repr(v)) if isinstance(v, (int, float)) else None
def german(t):
    t = t.replace("€", "").strip().replace(",-", ",00").replace(".", "").replace(",", ".")
    return -Dec(t[:-1]) if t.endswith("-") else Dec(t)
BOOK = {f: load_workbook(HERE / "files" / f, data_only=True) for f in (A, B, C, PB, PBO, REP)}
def table(f, sheet, first):
    """(row number, {column title: value}) for every row below the line whose first cell is `first`."""
    rows = [[c.value for c in r] for r in BOOK[f][sheet].iter_rows()]
    top = next(i for i, r in enumerate(rows) if r[0] == first)
    return [(i + 1, dict(zip(rows[top], r))) for i, r in enumerate(rows) if i > top and any(v is not None for v in r)]
LIST = [(i, dict(r)) for i, r in enumerate(csv.DictReader(open(HERE / "files" / HI, encoding="utf-8-sig", newline=""), delimiter=";"), 2)]

# customers: the February report has the full names, the rest is known from human.md
FULL = [r["Kunde"] for _, r in table(REP, "Kunden", "Kunde") if r["Kunde"] != "Gesamt"]
SAME = {"KOW": "Klinikum Oberwesertal gGmbH", "SW Falkenrode": "Stadtwerke Falkenrode GmbH", "Stadtwerke Falkenrode": "Stadtwerke Falkenrode GmbH",
        "Tessendorf Möbelwerk": "Möbelwerk Tessendorf AG", "Wohnbau Leinetal": "Leinetal Wohnbau eG", "Bäckerei Stuckenbrock": "Bäckerei Stuckenbrok KG",
        "Giesserei Hohmeister": "Gießerei Hohmeister GmbH", "Brueggenolte Kunststofftechnik": "Kunststofftechnik Brüggenolte GmbH",
        "Harkenrath Spedition": "Spedition Harkenrath GmbH & Co. KG", "Kunststofftechnik Brüggenolte": "Kunststofftechnik Brüggenolte GmbH"}
def customer(name, cut=False):
    if name in FULL: return name
    if cut:
        hit = [f for f in FULL if f[:20].strip() == name]; check(len(hit) == 1, "cut name", name, hit); return hit[0]
    return SAME[name]
HARMLESS = {"Protokoll liegt bei", "Rechnung per Mail", "Zugang über Hausmeister", "Ansprechpartnerin Frau Lohse", "Prüfplaketten erneuert", "Termin war um 7 Uhr",
            "nächste Prüfung in 12 Monaten", "Schlüssel beim Pförtner", "Objekt Nordring 14", "Objekt Nordring 18", "zusammen mit Kassel ausgeführt",
            "lt. Angebot vom 12.01., abgenommen am 19.03.", "2. Mahnung storniert, Geld ist inzwischen da", "im Voraus berechnet", "Kollegium, zwei Gruppen", None}

def collect(skip=None):
    """Every amount that counts as (unit, customer, amount); `skip` is the one planted problem that is ignored."""
    out, hit, counted, names = [], defaultdict(list), Counter(), defaultdict(set)
    def add(unit, f, row, name, amount, cut=False):
        who = customer(name, cut) if name else None
        if name and name != who: names[who].add(name)
        if (skip == "p18" and name == "KOW") or (skip == "p19" and cut): who = name
        out.append((unit, who, amount)); counted[f, row] += 1
    def solved(p, *rows):
        hit[p] += rows; return skip != p
    seen = {}
    for i, r in table(A, "März 2026", "Rg.-Nr."):
        net = dec(r["Netto €"])
        if net is None: continue
        if not r["Datum"]:
            check(r["Leistung"] in ("Übertrag", "Summe"), A, i)
            if not solved("p02", i): add("Braunschweig", A, i, None, net)
            continue
        check(r["Bemerkung"] in HARMLESS, A, i, r["Bemerkung"]); check(r["Datum"].strftime("%Y-%m") == "2026-03", A, i, "date")
        customer(r["Kunde"]); names[customer(r["Kunde"])].add(r["Kunde"])
        if r["Rg.-Nr."] in seen and solved("p03", seen[r["Rg.-Nr."]], i): continue
        seen.setdefault(r["Rg.-Nr."], i)
        true = dec(r["Menge"]) * dec(r["EP netto"])
        if true != net and solved("p04", i): net = true
        add("Braunschweig", A, i, r["Kunde"], net)
    for i, r in table(B, "Tabelle1", "Nr."):
        note, v = r["Notiz"], r["Betrag"]
        names[customer(r["Kunde"])].add(r["Kunde"])
        if isinstance(v, str):
            if not solved("p06", i): continue
            v = german(v)
        else: v = dec(v)
        if note == "Auftrag kam doch nicht zustande, Rg. zurückgezogen":
            if solved("p07", i): continue
        elif note == "läuft über BS":
            check(r["Nr."] in seen, B, i, "not in Braunschweig")
            if solved("p08", i): continue
        else: check(note in HARMLESS, B, i, note)
        if not r["Datum"].endswith(".03.26"):
            check(r["Datum"].endswith(".03.25"), B, i, r["Datum"])
            if not solved("p09", i): continue
        if r["Kunde"] == "KOW": hit["p18"].append(i)
        add("Kassel", B, i, r["Kunde"], v if skip == "p05" else r2(v / Dec("1.19")))
    hit["p05"].append(4)
    block, feb = Dec(0), Dec(0)
    for i, r in table(C, "RA 2026", "lfd."):
        v = dec(r["Nettoerlös"])
        if not r["RE-Nr."]:
            if not solved("p11", i): add("Magdeburg", C, i, None, v)
            if r["Text"] != "kumuliert 01-03/2026": check(v == block, C, i, "sum of the block", v, block); block = Dec(0)
            continue
        names[customer(r["Debitor"])].add(r["Debitor"]); block += v or 0
        m = r["RE-Datum"].strftime("%Y-%m")
        hidden = BOOK[C]["RA 2026"].row_dimensions[i].hidden; check(hidden == (m < "2026-03"), C, i, "hidden")
        if m == "2026-02": feb += v
        if m in ("2026-01", "2026-02"):
            if solved("p10", i): continue
        elif m == "2026-04":
            check(r["Bem."] == "Arbeiten noch im März ausgeführt", C, i)
            if solved("p12", i): continue
        elif v is None:
            check(r["Bem."] == "Aufmaß fehlt noch, Betrag kommt nach", C, i); hit["p13"].append(i); counted[C, i] += 1; continue
        else: check(r["Bem."] in HARMLESS and m == "2026-03", C, i, r["Bem."])
        add("Magdeburg", C, i, r["Debitor"], v)
    for f in (PB, PBO):
        rows, total = table(f, "Umsatzliste", "Rechnung"), Dec(0)
        for i, r in rows:
            v = dec(r["Gesamtpr."])
            if not r["Rechnung"]:
                check(r["Beschreibung"] == "Summe", f, i)
                if v != total: hit["p14"].append(i)
                continue
            total += v; names[customer(r["Kunde"])].add(r["Kunde"])
            check(v == dec(r["Anz."]) * dec(r["Einzelpr."]) and r["Anmerkung"] in HARMLESS and r["vom"].strftime("%Y-%m") == "2026-03", f, i)
            if r["Beschreibung"].startswith("Gutschrift") and v > 0 and solved("p15", i): v = -v
            if f == PB or skip == "p01": add("Paderborn", f, i, r["Kunde"], v)
    cut = 0
    for i, r in LIST:
        v, unit = german(r["WRBTR"]), "Hildesheim"
        check(abs(v) == german(r["MENGE"]).copy_abs() * german(r["EPREIS"]) and r["BLDAT"].endswith(".03.2026") and r["WAERS"] == "EUR", HI, i)
        check((v < 0) == (r["BLART"] == "DG") == r["SGTXT"].startswith("Gutschrift"), HI, i, "credit note")
        if r["WRBTR"].endswith("-") and not solved("p16", i): continue
        if "Erlös steht NL Kassel zu" in r["SGTXT"]:
            if solved("p17", i): unit = "Kassel"
        else: check(re.fullmatch(r"[\w\-,. ]+", r["SGTXT"]), HI, i, r["SGTXT"])
        cut += customer(r["NAME1"], True) != r["NAME1"]
        add(unit, HI, i, r["NAME1"], v, True)
    if cut > 20: hit["p19"].append(1)          # most names are cut, so it is the column
    return out, hit, counted, names, feb

def by(out, k):
    s = defaultdict(Dec)
    for o in out: s[o[k]] += o[2]
    return {a: float(b) for a, b in s.items()}
def total(out): return sum((o[2] for o in out), Dec(0))

base, hit, counted, names, feb = collect()
check(float(total(base)) == KEY["total"], "total", total(base), KEY["total"])
check(by(base, 0) == KEY["units"], "units", by(base, 0)); check(by(base, 1) == KEY["parties"], "parties", by(base, 1))
check({k: sorted(v - {k}) for k, v in names.items() if v - {k}} == KEY["aliases"], "aliases", names)
prev = {r["Niederlassung"]: dec(r["Februar 2026"]) for _, r in table(REP, "Bericht", "Niederlassung") if r["Februar 2026"] is not None}
summe = prev.pop("Gesamt"); prev = {k.replace("NL ", ""): v for k, v in prev.items()}
check(prev["Magdeburg"] == feb, "February of Magdeburg", feb); check(summe == sum(prev.values()), "report sum")
check(sum(dec(r["Umsatz"]) for _, r in table(REP, "Kunden", "Kunde") if r["Kunde"] != "Gesamt") == summe, "customers of February")
p = KEY["previous"]
check({k: float(v) for k, v in prev.items()} == p["units"] and float(summe) == p["total"], "previous", prev)
check(float(sum(prev[u] for u in KEY["units"])) == p["like_for_like_total"], "like for like")
check(sorted(set(KEY["expected_units"]) - set(KEY["units"])) == KEY["missing_units"] == ["Göttingen"], "missing units")
check(sorted(KEY["expected_units"]) == sorted(set(prev) - {"Celle"}), "expected units")

# every planted problem: ignore only this one and compare the difference; compare the rows
for q in KEY["planted"]:
    other = collect(q["id"])[0]
    check(float(total(other) - total(base)) == q["effect_on_total"], q["id"], "effect", total(other) - total(base), q["effect_on_total"])
    want = "total" if q["effect_on_total"] else "split" if by(other, 0) != by(base, 0) or by(other, 1) != by(base, 1) else "nothing"
    check(want == q["changes"], q["id"], "changes", want)
    if q["id"] not in ("p01", "p20"): check(sorted(hit[q["id"]]) == q["rows"], q["id"], "rows", hit[q["id"]], q["rows"])
for t in KEY["traps"][:-1]: check(all(counted[t["file"], r] == 1 for r in t["rows"]) and t["rows"], t["id"], "trap rows must count")
ws = BOOK[REP]["Bericht"]
check(ws.cell(KEY["planted"][19]["rows"][0], 1).value == "NL Göttingen" and ws.cell(KEY["traps"][7]["rows"][0], 1).value == "NL Celle", "report rows")

# form: files, cached values, properties, schema
KINDS = set("old_version duplicate total_row currency number_format date_format other_month name_variant missing_file unit_scale gross_net sign cancelled "
            "typo_amount hidden broken_cell checksum text_note header other".split())
files = sorted(x.name for x in (HERE / "files").iterdir()); check(len(files) == 7, files)
for f, wb in BOOK.items():
    raw = load_workbook(HERE / "files" / f); n = 0
    for s in raw:
        for row in s.iter_rows():
            n += sum(c.value is not None for c in row) >= 2
            for c in row:
                if isinstance(c.value, str) and c.value.startswith("="):
                    v = wb[s.title][c.coordinate].value; check(isinstance(v, (int, float)), f, c.coordinate, "no cached value", v)
    check(20 <= n <= 150, f, n, "rows")
check(20 <= len(LIST) <= 150, "csv rows")
check(BOOK[PB].properties.modified == datetime(2026, 4, 8, 16, 40) and BOOK[PBO].properties.modified == datetime(2026, 4, 1, 9, 12), "modified dates")
check(12 <= len(KEY["planted"]) <= 20 and 4 <= len(KEY["traps"]) <= 8, "numbers of problems and traps")
for q in KEY["planted"] + KEY["traps"]:
    check(q["file"] in files and (q["sheet"] is None if q["file"].endswith("csv") else q["sheet"] in BOOK[q["file"]].sheetnames), q["id"], "place")
    if "kind" in q: check(q["kind"] in KINDS and q["scope"] in ("rows", "column", "sheet", "file"), q["id"], "kind")
print("\n".join(bad) if bad else f"set-13 OK: total {total(base)}, {len(KEY['planted'])} problems and {len(KEY['traps'])} traps checked")
sys.exit(bool(bad))
