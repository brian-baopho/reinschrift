#!/usr/bin/env python3
"""Set 10: revenue per rental station, September 2026. Creates files/ and key.json, always the same result."""
import csv, datetime as dt, json, random, subprocess, tempfile, zipfile
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
OUT.mkdir(exist_ok=True)
R = random.Random(1009)
r2 = lambda x: D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)
sep = lambda d: dt.date(2026, 9, d)
de = lambda x: f"{x:,.2f}".translate(str.maketrans(",.", ".,"))
BOLD, THIN = Font(bold=True), Side(style="thin", color="999999")

CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        '<dc:creator>{0}</dc:creator><cp:lastModifiedBy>{1}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">{2}Z</dcterms:created>'
        '<dcterms:modified xsi:type="dcterms:W3CDTF">{3}Z</dcterms:modified></cp:coreProperties>')
APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
       '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')

def finish(jobs):
    """LibreOffice calculates the formulas, afterwards author and dates are put into the document properties."""
    with tempfile.TemporaryDirectory(prefix="blind4-") as t:
        t = Path(t)
        (t / "in").mkdir(), (t / "out").mkdir()
        for i, j in enumerate(jobs):
            j[1].save(t / "in" / f"{i}.xlsx")
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind4", "--headless", "--convert-to", "xlsx",
                        "--outdir", str(t / "out"), *map(str, sorted((t / "in").iterdir()))], check=True, capture_output=True)
        for i, (name, _, by, last, created, modified) in enumerate(jobs):
            when = dt.datetime.fromisoformat(modified).timetuple()[:6]
            with zipfile.ZipFile(t / "out" / f"{i}.xlsx") as a, zipfile.ZipFile(OUT / name, "w") as b:
                for n in a.namelist():
                    data = {"docProps/core.xml": CORE.format(by, last, created, modified).encode(), "docProps/app.xml": APP.encode()}.get(n) or a.read(n)
                    b.writestr(zipfile.ZipInfo(n, when), data, zipfile.ZIP_DEFLATED)

def look(ws, row, cols, fill=None, font=BOLD, line=True):
    for c in range(1, cols + 1):
        x = ws.cell(row, c)
        x.font, x.alignment = font, Alignment(vertical="center", wrap_text=True)
        if fill: x.fill = PatternFill("solid", start_color=fill)
        if line: x.border = Border(bottom=THIN, top=THIN)

def widths(ws, *w):
    for i, x in enumerate(w): ws.column_dimensions["ABCDEFGHIJKLMNOP"[i]].width = x

# ---------------------------------------------------------------- customers (real name -> spelling per station) and machines
CUST = {
    "Hoch- und Tiefbau Brandis GmbH": dict(PB="Hoch- und Tiefbau Brandis GmbH", KS="HTB Brandis", FD="Brandis Hoch- u. Tiefbau GmbH", SI="HTB GMBH", WÜ=1),
    "Malerbetrieb Kessling GmbH": dict(PB="Malerbetrieb Kessling GmbH", KS="Fa. Kessling", EF="Malerbetrieb Keßling GmbH"),
    "Fassadenbau Rhönland GmbH": dict(KS="Rhönland Fassadenbau", FD="Fassadenbau Rhönland GmbH", SI="FASSADENBAU RHOENLAND GMBH", WÜ=1),
    "PV Südhang Solartechnik GmbH": dict(PB="PV Südhang", FD="Südhang Solartechnik", EF="PV Südhang Solartechnik GmbH", WÜ=1),
    "Garten- und Landschaftsbau Immerath": dict(PB="Garten- und Landschaftsbau Immerath", KS="GaLaBau Immerath"),
    "Stadtwerke Eggetal": dict(PB="Stadtwerke Eggetal", SI="SW EGGETAL"),
    "Dachtechnik Wiegold GmbH & Co. KG": dict(PB="Dachtechnik Wiegold GmbH & Co. KG", KS="Dachtechnik Wiegold", FD="Wiegold Dachtechnik"),
    "Elektro Hartung GmbH": dict(KS="Elektro Hartung"),
    "Elektro Hartung & Sohn": dict(EF="Elektro Hartung & Sohn"),
    "Zimmerei Oberdiek": dict(PB="Zimmerei Oberdiek"),
    "Möbelhaus Dahlkamp KG": dict(PB="Möbelhaus Dahlkamp KG"),
    "Baugesellschaft Thorwesten mbH": dict(PB="Baugesellschaft Thorwesten mbH", SI="THORWESTEN BAU"),
    "Metallbau Törner": dict(PB="Metallbau Törner", SI="METALLBAU TOERNER"),
    "Landmaschinen Wessendorf": dict(PB="Landmaschinen Wessendorf"),
    "Gebäudereinigung Lauxen GmbH": dict(KS="Lauxen Gebäudereinigung", SI="GEBAEUDEREINIGUNG LAUXEN"),
    "Veranstaltungstechnik Lumenau GmbH": dict(KS="VT Lumenau", FD="Veranstaltungstechnik Lumenau", EF="Veranstaltungstechnik Lumenau GmbH", WÜ=1),
    "Innenausbau Cordes + Mehring GbR": dict(KS="Cordes+Mehring"),
    "Tiefbau Reuschling GmbH": dict(KS="Tiefbau Reuschling", FD="Tiefbau Reuschling GmbH"),
    "Schreinerei Achterfeld": dict(KS="Schreinerei Achterfeld"),
    "Bauhof der Gemeinde Hohenwedel": dict(KS="Bauhof Hohenwedel"),
    "Kath. Kirchengemeinde St. Kilian": dict(FD="Kirchengemeinde St. Kilian"),
    "Spedition Allenberg": dict(FD="Spedition Allenberg", SI="SPEDITION ALLENBERG"),
    "Stuckateurbetrieb Pfaffrath": dict(FD="Stuckateurbetrieb Pfaffrath", EF="Stuckateur Pfaffrath"),
    "Kältebau Dornseif GmbH": dict(SI="KAELTEBAU DORNSEIF GMBH"),
    "Sägewerk Kottsieper": dict(SI="SAEGEWERK KOTTSIEPER"),
    "Logistikpark Wilnsberg GmbH": dict(SI="LOGISTIKPARK WILNSBERG GMBH"),
    "Autohaus Bremmer GmbH": dict(SI="AUTOHAUS BREMMER GMBH", EF="Autohaus Bremmer"),
    "Wohnungsgenossenschaft Steigerblick eG": dict(EF="WG Steigerblick eG"),
    "Glasbau Herzberger": dict(EF="Glasbau Herzberger"),
    "Obsthof Querfurth": dict(EF="Obsthof Querfurth"),
    "Weingut Rebenhall": dict(WÜ=1),
    "Brückenbau Ebersmain GmbH": dict(WÜ=1),
}
DEV = {  # machine: daily rate, days from-to, short form Kassel, short form Siegen
    "Scherenbühne 8 m elektro": (68, 2, 10, "Schere 8 m", "SCHERENBUEHNE 8M EL."),
    "Scherenbühne 12 m Diesel": (112, 2, 8, "Schere 12 m Diesel", "SCHERENBUEHNE 12M DIESEL"),
    "Gelenkteleskopbühne 16 m": (145, 1, 8, "GTB 16 m", "GELENKTELESKOP 16M"),
    "Teleskopbühne 20 m": (178, 1, 7, "Teleskop 20 m", "TELESKOPBUEHNE 20M"),
    "Anhängerbühne 18 m": (132, 1, 6, "Anhängerbühne 18 m", "ANHAENGERBUEHNE 18M"),
    "Minibagger 1,8 t": (98, 1, 9, "Minibagger", "MINIBAGGER 1,8T"),
    "Kompaktbagger 5 t": (165, 1, 8, "Bagger 5 t", "KOMPAKTBAGGER 5T"),
    "Radlader 0,8 m³": (124, 1, 7, "Radlader", "RADLADER 0,8CBM"),
    "Teleskopstapler 14 m": (189, 1, 7, "Telestapler 14 m", "TELESKOPSTAPLER 14M"),
    "Rüttelplatte 90 kg": (32.5, 1, 7, "Rüttelplatte", "RUETTELPLATTE 90KG"),
    "Bauaufzug 200 kg": (54, 3, 12, "Bauaufzug", "BAUAUFZUG 200KG"),
    "Stromerzeuger 20 kVA": (76, 1, 8, "Aggregat 20 kVA", "STROMERZEUGER 20KVA"),
    "Bautrockner": (18.5, 7, 21, "Bautrockner", "BAUTROCKNER"),
    "Lichtmast 9 m": (48.5, 2, 9, "Lichtmast", "LICHTMAST 9M"),
    "LKW-Bühne 27 m mit Fahrer": (465, 1, 3, "LKW-Bühne m. Fahrer", "LKW-BUEHNE 27M M.FAHRER"),
}
UNIT = dict(PB="Paderborn", KS="Kassel", FD="Fulda", SI="Siegen", EF="Erfurt", WÜ="Würzburg")
used = set()   # (customer, amount) is never repeated by chance, only where it is planted

def rental(st, date, who=None, dev=None, n=None, note="", tag=None, room=99):
    for _ in range(999):
        c = who or R.choice([k for k, v in CUST.items() if st in v and k != "Logistikpark Wilnsberg GmbH"])
        g = dev or R.choice(list(DEV))
        rate, lo, hi = DEV[g][:3]
        k = n or R.randint(lo, hi)
        if (n is None and k > room) or (tag is None and (c, k * rate) in used): continue
        used.add((c, k * rate))
        return dict(date=date, c=c, g=g, n=k, rate=rate, net=r2(k * rate), note=note, tag=tag)
    raise SystemExit("no free rental found")

def workdays(count, first=1):
    days = [sep(d) for d in range(first, 31) if sep(d).weekday() < 5]
    return sorted(R.choice(days) for _ in range(count))

units, parties, aliases = {n: D(0) for n in list(UNIT.values())[:5]}, defaultdict(D), defaultdict(set)
def book(st, x):
    units[UNIT[st]] += x["net"]
    parties[x["c"]] += x["net"]
def shown(st, x):
    s = CUST[x["c"]][st]
    if s != x["c"]: aliases[x["c"]].add(s)
    return s
planted, traps, totals = [], [], []
def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    planted.append(dict(id=f"p{len(planted) + 1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                        effect_on_total=float(effect), changes=changes, needs_human=human, what=what))
def trap(file, sheet, rows, what): traps.append(dict(id=f"t{len(traps) + 1:02d}", file=file, sheet=sheet, rows=rows, what=what))
row = {}       # tag -> sheet row

# ---------------------------------------------------------------- planted rentals of all stations first, random ones never repeat them
pb = [
    rental("PB", dt.date(2026, 8, 28), "Zimmerei Oberdiek", "Anhängerbühne 18 m", 3, "", "aug") | dict(no="PB-26-1098"),
    rental("PB", sep(9), "Malerbetrieb Kessling GmbH", "Scherenbühne 12 m Diesel", 7, tag="ref"),
    rental("PB", sep(11), "Baugesellschaft Thorwesten mbH", "Kompaktbagger 5 t", 5, "storniert, Baustelle verschoben - neue Re. kommt im Oktober", "storno"),
    rental("PB", sep(14), "Hoch- und Tiefbau Brandis GmbH", "Teleskopstapler 14 m", 4, "", "dup"),
    rental("PB", sep(15), "Metallbau Törner", "Scherenbühne 12 m Diesel", 4, "Storno zurückgenommen, Rechnung bleibt so", "back"),
    rental("PB", sep(16), "Möbelhaus Dahlkamp KG", "Scherenbühne 8 m elektro", 5, "", "twin1"),
    rental("PB", sep(16), "Möbelhaus Dahlkamp KG", "Scherenbühne 8 m elektro", 5, "2. Bühne, gleiche Baustelle", "twin2"),
    rental("PB", sep(17), "Dachtechnik Wiegold GmbH & Co. KG", "Teleskopbühne 20 m", 6, "", "cross"),
    rental("PB", sep(21), "Malerbetrieb Kessling GmbH", "Scherenbühne 12 m Diesel", -2, "", "credit"),
]
ks = [
    rental("KS", sep(10), "Innenausbau Cordes + Mehring GbR", "Minibagger 1,8 t", 1, "gibt es bei Rückgabe zurück", "kaution") | dict(net=D("500.00"), text="Kaution Minibagger"),
    rental("KS", sep(15), "Innenausbau Cordes + Mehring GbR", "Minibagger 1,8 t", 4, "", "rent"),
    rental("KS", sep(18), "Hoch- und Tiefbau Brandis GmbH", "LKW-Bühne 27 m mit Fahrer", 3, "", "ks_big"),
    rental("KS", sep(22), "Malerbetrieb Kessling GmbH", "Scherenbühne 12 m Diesel", -1, "", "ks_credit") | dict(text="Gutschrift Schere 12 m, 1 Tag zu viel berechnet"),
    rental("KS", sep(24), "Gebäudereinigung Lauxen GmbH", "LKW-Bühne 27 m mit Fahrer", 2, "Re. ging 2x raus (Post + Mail)", "twice"),
]
fd = [
    rental("FD", sep(7), "Tiefbau Reuschling GmbH", "Kompaktbagger 5 t", 12, "", "over") | dict(to=sep(4)),
    rental("FD", sep(15), "Fassadenbau Rhönland GmbH", "Gelenkteleskopbühne 16 m", 7, "Tage berichtigt, Rückgabe erst am 14.09.", "longer") | dict(to=sep(14)),
    rental("FD", sep(18), "Spedition Allenberg", "Teleskopstapler 14 m", 5, "", "ref_error") | dict(to=sep(17)),
    rental("FD", sep(21), "Kath. Kirchengemeinde St. Kilian", "Gelenkteleskopbühne 16 m", 6, "", "typo") | dict(to=sep(19)),
]
si = [
    rental("SI", sep(8), "Kältebau Dornseif GmbH", "Teleskopbühne 20 m", 5, "", "si_ref1"),
    rental("SI", sep(17), "Sägewerk Kottsieper", "Radlader 0,8 m³", 6, "", "si_ref2"),
    rental("SI", sep(16), "Logistikpark Wilnsberg GmbH", "Scherenbühne 8 m elektro", 420, "RAHMENVERTRAG REGALMONTAGE", "big"),
    rental("SI", sep(15), "Kältebau Dornseif GmbH", "Teleskopbühne 20 m", 2, "", "gs1"),
    rental("SI", sep(25), "Sägewerk Kottsieper", "Radlader 0,8 m³", 1, "", "gs2"),
    rental("SI", sep(22), "Spedition Allenberg", "Teleskopbühne 20 m", 4, "GERAET AUS FULDA, UMSATZ BITTE DORT", "to_fd"),
    rental("SI", dt.date(2026, 10, 1), "Stadtwerke Eggetal", "Stromerzeuger 20 kVA", 3, "LEISTUNG 28.-30.09., RE ERST AM 01.10. GESCHRIEBEN", "oct"),
]

# ---------------------------------------------------------------- Paderborn
F_PB, S_PB = "Paderborn_Umsatz_09-2026.xlsx", "Sept 2026"
aug = pb.pop(0)
pb = sorted(pb + [rental("PB", d) for d in workdays(48)], key=lambda x: x["date"])
for i, x in enumerate(pb): x["no"] = f"PB-26-{1103 + i}"
by = {x["tag"]: x for x in pb if x["tag"]}
by["credit"]["note"] = f"Gutschrift zu {by['ref']['no']}, 2 Tage früher zurück"
for x in R.sample([x for x in pb if not x["tag"]], 15):
    x["note"] = R.choice(["Abholung durch Kunde", "Lieferung 7:00 Uhr", "Ansprechpartner Hr. Volmer", "Gerät verschmutzt zurück", "Kostenstelle 220 angeben", "vollgetankt zurück", "Zufahrt über Hof"])
listed = [aug] + pb
listed.insert(listed.index(by["dup"]) + 17, dict(by["dup"], tag="dup2"))
wb = Workbook(); ws = wb.active; ws.title = S_PB
ws["A1"], ws["A2"], ws["A3"] = "Ludgerhaus Miettechnik GmbH", "Mietstation Paderborn - Rechnungsausgang September 2026", "erstellt: S. Rottkamp, 05.10.2026"
ws.merge_cells("A1:H1"), ws.merge_cells("A2:H2")
ws["A1"].font, ws["A2"].font, ws["A3"].font = Font(bold=True, size=14), Font(bold=True, size=12), Font(italic=True, size=9)
for c, h in enumerate(["Re.-Nr.", "Re.-Datum", "Kunde", "Gerät / Leistung", "Tage", "Satz €/Tag", "Netto €", "Bemerkung"], 1): ws.cell(5, c, h)
look(ws, 5, 8, "D9D9D9")
for r, x in enumerate(listed, 6):
    for c, v in enumerate([x["no"], x["date"], shown("PB", x), ("Gutschrift " if x["tag"] == "credit" else "") + x["g"], x["n"], x["rate"], f"=E{r}*F{r}", x["note"] or None], 1): ws.cell(r, c, v)
    ws.cell(r, 2).number_format, ws.cell(r, 6).number_format, ws.cell(r, 7).number_format = "DD.MM.YYYY", "#,##0.00", "#,##0.00"
    row[x["tag"] or x["no"]] = r
    if x["tag"] not in ("aug", "dup2", "storno"): book("PB", x)
end = 5 + len(listed)
ws.cell(end + 1, 1, "Summe"), ws.cell(end + 1, 7, f"=SUM(G6:G{end})").number_format
ws.cell(end + 1, 7).number_format = "#,##0.00"
look(ws, end + 1, 8)
ws.cell(end + 3, 1, "Rückfragen an S. Rottkamp, Durchwahl 214")
widths(ws, 13, 12, 38, 34, 7, 11, 13, 52); ws.freeze_panes = "A6"
totals.append(dict(file=F_PB, sheet=S_PB, row=end + 1))
job_pb = (F_PB, wb, "Silke Rottkamp", "Silke Rottkamp", "2026-10-01T07:41:00", "2026-10-05T09:22:00")
plant("other_month", F_PB, S_PB, [row["aug"]], [f"B{row['aug']}"], "rows", aug["net"], "total", False, "Invoice PB-26-1098 is dated 28 August 2026 and sits in the September list; it belongs to August.")
plant("duplicate", F_PB, S_PB, [row["dup"], row["dup2"]], [f"A{row['dup']}", f"A{row['dup2']}"], "rows", by["dup"]["net"], "total", False, f"Invoice {by['dup']['no']} is in the list twice with identical contents; it counts once.")
plant("cancelled", F_PB, S_PB, [row["storno"]], [f"H{row['storno']}"], "rows", by["storno"]["net"], "total", False, "The remark says the invoice was cancelled because the building site was postponed, but the amount is still in the list.")
trap(F_PB, S_PB, [row["twin1"], row["twin2"]], "Two lifts for the same site on the same day: same customer, machine and amount, but two invoices. Both count.")
trap(F_PB, S_PB, [row["back"]], "The remark says that the cancellation was withdrawn, so the invoice counts.")
trap(F_PB, S_PB, [row["credit"]], "A genuine credit note with a correct negative amount.")

# ---------------------------------------------------------------- Kassel
F_KS, S_KS = "Kassel Sept 26.xlsx", "Tabelle1"
ks = sorted(ks + [dict(by["cross"], note="Bühne von uns, Rechnung hat PB geschrieben", tag="ks_cross")] + [rental("KS", d) for d in workdays(39)], key=lambda x: x["date"])
n = 871
for x in ks:
    if x["tag"] != "ks_cross": x["no"], n = f"KS26/{n:04d}", n + 1
plain = [x for x in ks if not x["tag"]]
for x in R.sample(plain, 10): x["note"] = R.choice(["Abholung", "Hr. Siebert", "bar bezahlt", "Schlüssel im Kasten", "mit Anhänger", "Baustelle Harleshausen"])
textual = R.sample([x for x in plain if 90 < x["net"] < 1000], 8) + [x for x in ks if x["tag"] in ("ks_big", "ks_credit")]
whole = [x for x in textual[:8] if x["net"] % 1 == 0]
def as_text(x):
    if x["net"] < 0: return de(-x["net"]) + "-"
    if x["tag"]: return de(x["net"]) + " €"
    if x in whole[:2]: return f"{int(x['net']):,}".replace(",", ".") + ",- €"
    if x in whole[2:3]: return f"{int(x['net']):,}".replace(",", ".") + ",--"
    if x in whole[3:5]: return "EUR " + de(x["net"])
    return de(x["net"]) + " €"
def odd_date(d, how):
    return [f"{d.day}.{d.month}.", f"{d:%d.%m.%y}", f"{'Mo Di Mi Do Fr'.split()[d.weekday()]} {d.day}.{d.month}.{d:%y}", f"{d.day}. Sept.", (d - dt.date(1899, 12, 30)).days][how]
odd = {id(x): i % 5 for i, x in enumerate(R.sample(ks, 19))}
wb = Workbook(); ws = wb.active; ws.title = S_KS
for c, h in enumerate(["Beleg", "Datum", "Firma", "Was", "Betrag", "Anm."], 1): ws.cell(1, c, h).font = BOLD
r, sums, text_rows, date_rows, typed, short_rows = 1, [], [], [], [], []
for week in sorted({x["date"].isocalendar()[1] for x in ks}):
    block = [x for x in ks if x["date"].isocalendar()[1] == week]
    for x in block:
        r += 1
        short = DEV[x["g"]][3]
        for c, v in enumerate([x["no"], x["date"], shown("KS", x), x.get("text") or f"{short}, {x['n']} " + ("Tag" if x["n"] == 1 else "Tg."), float(x["net"]), x["note"] or None], 1): ws.cell(r, c, v)
        ws.cell(r, 2).number_format, ws.cell(r, 5).number_format = "DD.MM.YYYY", "#,##0.00"
        if id(x) in odd:
            ws.cell(r, 2, odd_date(x["date"], odd[id(x)])).number_format = "General"; date_rows.append(r)
        if x in textual:
            ws.cell(r, 5, as_text(x)).alignment = Alignment(horizontal="right"); text_rows.append(r); typed.append(as_text(x))
        row[x["tag"] or x["no"]] = r
        if shown("KS", x) != x["c"]: short_rows.append(r)
        if x["tag"] not in ("kaution", "ks_cross"): book("KS", x)
    r += 1
    sums.append((r, sum(x["net"] for x in block)))
    ws.cell(r, 5, float(sums[-1][1])).font = BOLD; ws.cell(r, 5).number_format = "#,##0.00"
    r += 1
ws.cell(r, 4, "Gesamt").font = BOLD
ws.cell(r, 5, float(sum(s for _, s in sums))).font = BOLD; ws.cell(r, 5).number_format = "#,##0.00"
widths(ws, 12, 13, 25, 46, 13, 42)
totals.append(dict(file=F_KS, sheet=S_KS, row=r))
job_ks = (F_KS, wb, "Jens Holtkemper", "Jens Holtkemper", "2026-09-04T14:02:00", "2026-10-02T11:48:00")
plant("total_row", F_KS, S_KS, [a for a, _ in sums], [f"E{a}" for a, _ in sums], "rows", sum(s for _, s in sums), "total", False, "After every week there is a subtotal without any label in the amount column; these rows are not invoices.")
plant("number_format", F_KS, S_KS, text_rows, [f"E{a}" for a in text_rows], "rows", -sum(x["net"] for x in textual), "total", False, f"Some amounts are text in German notation ({' / '.join(typed)}); effect: they are skipped.")
plant("date_format", F_KS, S_KS, date_rows, [f"B{a}" for a in date_rows], "rows", 0, "nothing", False, "Some dates are typed text (3.9., Do 3.9.26, 14. Sept.) or bare Excel serial numbers; all of them are in September 2026.")
plant("duplicate", F_KS, S_KS, [row["ks_cross"]], [f"A{row['ks_cross']}"], "rows", by["cross"]["net"], "total", False, f"Invoice {by['cross']['no']} was written by Paderborn and is in the Paderborn list (row {row['cross']}); Kassel lists it again because the machine was theirs.")
plant("other", F_KS, S_KS, [row["kaution"]], [f"D{row['kaution']}"], "rows", 500, "total", True, "The row is a deposit (Kaution) that is paid back when the machine is returned; it is not revenue.")
trap(F_KS, S_KS, [row["twice"]], "The remark only says that the invoice was sent twice, by post and by mail; it is in the list once and counts.")

# ---------------------------------------------------------------- Fulda: valid list and the earlier copy
F_FD, F_OLD, S_FD = "Fulda_Faktura_2026_09.xlsx", "Fulda_Faktura_2026_09_vorab.xlsx", "Faktura"
for d in workdays(33, 3):
    back = d - dt.timedelta(R.randint(0, 2))
    fd.append(rental("FD", d, room=back.day) | dict(to=back))
fd.sort(key=lambda x: x["date"])
for i, x in enumerate(fd):
    x["no"], x["from"] = f"FD-2609-{i + 1:03d}", x["to"] - dt.timedelta(x["n"] - 1)
for x in R.sample([x for x in fd if not x["tag"]], 8): x["note"] = R.choice(["Haftungsbegrenzung abgelehnt", "Schlüssel beim Pförtner", "Reifen gewechselt", "Einweisung vor Ort", "holt Hr. Möllers ab"])
def fulda(rows, stand, old):
    wb = Workbook(); ws = wb.active; ws.title = S_FD
    ws["A1"], ws["A2"] = "Faktura Station Fulda 09/2026", f"Stand: {stand}"
    ws.merge_cells("A1:J1"); ws["A1"].font = Font(bold=True, size=14)
    for a, b, v in (("A4", "B4", "Rechnung"), ("C4", "C5", "Kunde"), ("D4", "H4", "Miete"), ("I4", "I5", "Betrag netto"), ("J4", "J5", "Hinweis")): ws[a] = v; ws.merge_cells(f"{a}:{b}")
    for c, h in zip("ABDEFGH", ["Nr.", "Datum", "Gerät", "von", "bis", "Tage", "Satz"]): ws[f"{c}5"] = h
    for k in (4, 5): look(ws, k, 10, "1F4E78", Font(bold=True, color="FFFFFF"))
    for r, x in enumerate(rows, 6):
        for c, v in enumerate([x["no"], x["date"], shown("FD", x), x["g"], x["from"], x["to"], f"=F{r}-E{r}+1", x["rate"], f"=G{r}*H{r}", x["note"] or None], 1): ws.cell(r, c, v)
        for c in (2, 5, 6): ws.cell(r, c).number_format = "DD.MM.YYYY"
        ws.cell(r, 7).number_format, ws.cell(r, 8).number_format, ws.cell(r, 9).number_format = "0", '#,##0.00 "€"', '#,##0.00 "€"'
        if not old:
            row[x["tag"] or x["no"]] = r
            if x["tag"] == "typo": ws.cell(r, 9, float(x["net"] * 10))
            if x["tag"] == "ref_error": ws.cell(r, 9, "=#REF!*H%d" % r)
    last = 5 + len(rows)
    ws.cell(last + 1, 1, "Summe netto"), ws.cell(last + 1, 9, f"=SUM(I6:I{last})")
    ws.cell(last + 1, 9).number_format = '#,##0.00 "€"'; look(ws, last + 1, 10)
    widths(ws, 14, 12, 34, 28, 12, 12, 7, 11, 14, 42); ws.freeze_panes = "A6"
    totals.append(dict(file=F_OLD if old else F_FD, sheet=S_FD, row=last + 1))
    return wb, last
early = [x if x["tag"] != "longer" else x | dict(n=4, net=r2(4 * 145), to=sep(11), note="") for x in fd if x["date"] <= sep(24)]
wb_old, _ = fulda(early, "25.09.2026", True)
wb_fd, last = fulda(fd, "06.10.2026", False)
for x in fd: book("FD", x)
job_old = (F_OLD, wb_old, "Birgit Aschenbrand", "Birgit Aschenbrand", "2026-09-25T15:37:00", "2026-09-25T16:12:00")
job_fd = (F_FD, wb_fd, "Birgit Aschenbrand", "Birgit Aschenbrand", "2026-09-25T15:37:00", "2026-10-06T08:55:00")
plant("old_version", F_OLD, S_FD, [], [], "file", sum(x["net"] for x in early), "total", False, "The file marked 'vorab' (state 25 September) is an earlier, incomplete copy of the Fulda list of 6 October; only the later one counts.")
typo, broken = next(x for x in fd if x["tag"] == "typo"), next(x for x in fd if x["tag"] == "ref_error")
plant("typo_amount", F_FD, S_FD, [row["typo"]], [f"I{row['typo']}"], "rows", typo["net"] * 9, "total", False, "6 days at 145.00 are 870.00, but 8,700.00 was typed over the formula; the earlier copy still has 870.00.")
plant("broken_cell", F_FD, S_FD, [row["ref_error"], last + 1], [f"I{row['ref_error']}", f"I{last + 1}"], "rows", -broken["net"], "total", False, "The amount shows #REF! (and so does the sum line); days times rate give 5 x 189.00 = 945.00.")
plant("header", F_FD, S_FD, [4, 5], ["A4", "C4", "D4", "I4", "J4"], "column", 0, "nothing", False, "The header has two lines with merged cells (Rechnung: Nr., Datum / Miete: Gerät, von, bis, Tage, Satz).")
trap(F_FD, S_FD, [row["over"]], "The rental ran from 24 August to 4 September, but the invoice is dated 7 September, so all of it counts in September.")

# ---------------------------------------------------------------- Siegen (export of the rental software)
F_SI = "siegen_export_0926.csv"
si = sorted(si + [rental("SI", d) for d in workdays(66)], key=lambda x: x["date"])
for i, x in enumerate(si): x["no"] = str(2670401 + i)
by = {x["tag"]: x for x in si if x["tag"]}
for a, b, t in (("gs1", "si_ref1", "GERAET DEFEKT"), ("gs2", "si_ref2", "FRUEHER ABGEHOLT")): by[a]["note"] = f"GUTSCHRIFT ZU {by[b]['no']}, {t}"
for x in R.sample([x for x in si if not x["tag"]], 18): x["note"] = R.choice(["SELBSTABHOLER", "BAUST. WEIDENAU", "BEST.-NR. 88412", "ANLIEFERUNG 6 UHR", "HR. STENDER", "BAUST. KREUZTAL"])
kdnr = {c: str(30110 + 7 * i) for i, c in enumerate(CUST)}
with open(OUT / F_SI, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f, delimiter=";", lineterminator="\r\n")
    w.writerow("BELNR;BELDAT;KDNR;NAME1;BEZ;MGE;EP;NTO;UST;BTO;KZ;TXT".split(";"))
    for r, x in enumerate(si, 2):
        vat = r2(x["net"] * D("0.19"))
        w.writerow([x["no"], f"{x['date']:%Y%m%d}", kdnr[x["c"]], shown("SI", x), DEV[x["g"]][4] + (" 14 STK X 30 TAGE" if x["tag"] == "big" else ""), x["n"],
                    *[f"{v:.2f}".replace(".", ",") for v in (x["rate"], x["net"], vat, x["net"] + vat)], "GS" if x["tag"] in ("gs1", "gs2") else "RE", x["note"]])
        row[x["tag"] or x["no"]] = r
        if x["tag"] in ("gs1", "gs2"): book("SI", x | dict(net=-x["net"]))
        elif x["tag"] != "oct": book("FD" if x["tag"] == "to_fd" else "SI", x)
plant("sign", F_SI, None, [row["gs1"], row["gs2"]], [], "rows", 2 * (by["gs1"]["net"] + by["gs2"]["net"]), "total", False, "Two credit notes (KZ = GS, text GUTSCHRIFT) are exported with positive amounts; they must be subtracted.")
plant("text_note", F_SI, None, [row["to_fd"]], [], "rows", 0, "split", False, "The text says the machine came from Fulda and the revenue should go there; the amount moves from Siegen to Fulda.")
plant("other_month", F_SI, None, [row["oct"]], [], "rows", by["oct"]["net"], "total", True, "The invoice is dated 1 October 2026 for work done at the end of September; by the rule of the person in charge the invoice date decides, so it belongs to October.")
plant("header", F_SI, None, [1], [], "column", 0, "nothing", False, "The export uses abbreviations as column names; NTO is the net amount, BTO includes VAT, BELDAT is year-month-day, KZ is the document type.")
trap(F_SI, None, [row["big"]], "A really large order: 14 lifts for 30 days are 420 days at 68.00; quantity times price fits.")

# ---------------------------------------------------------------- Erfurt (amounts include VAT)
F_EF, S_EF = "Erfurt_Rechnungen_September.xlsx", "Rechnungen"
ef = [rental("EF", d) for d in workdays(33)]
wb = Workbook(); ws = wb.active; ws.title = S_EF
ws["A1"], ws["A2"] = "Mietstation Erfurt", "Rechnungen September 2026"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=13, color="375623"), Font(size=12)
for c, h in enumerate(["Rechnung", "vom", "Kunde", "Mietgerät / Dauer", "Rechnungsbetrag", "bezahlt am"], 1): ws.cell(4, c, h)
look(ws, 4, 6, "C6E0B4")
paid_late, gross = [], D(0)
for r, x in enumerate(ef, 5):
    g = r2(x["net"] * D("1.19")); gross += g
    assert r2(g / D("1.19")) == x["net"]
    paid = x["date"] + dt.timedelta(R.randint(6, 24))
    if paid > dt.date(2026, 10, 7): paid = None
    if paid and paid.month == 10: paid_late.append(r)
    for c, v in enumerate([f"EF 26-{550 + r}", x["date"], shown("EF", x), f"{x['g']}, {x['n']} " + ("Tag" if x["n"] == 1 else "Tage"), float(g), paid], 1): ws.cell(r, c, v)
    ws.cell(r, 2).number_format = ws.cell(r, 6).number_format = "DD.MM.YYYY"; ws.cell(r, 5).number_format = '#,##0.00 "€"'
    row[f"EF{r}"] = r; book("EF", x)
last = 4 + len(ef)
ws.cell(last + 1, 4, "Summe"), ws.cell(last + 1, 5, f"=SUM(E5:E{last})"); ws.cell(last + 1, 5).number_format = '#,##0.00 "€"'; look(ws, last + 1, 6)
ws.cell(last + 3, 1, "Beträge wie auf der Rechnung, also einschließlich 19 % MwSt.").font = Font(italic=True)
widths(ws, 13, 12, 36, 40, 17, 13)
totals.append(dict(file=F_EF, sheet=S_EF, row=last + 1))
job_ef = (F_EF, wb, "Katrin Böttrich", "Katrin Böttrich", "2026-10-01T10:15:00", "2026-10-08T13:30:00")
plant("gross_net", F_EF, S_EF, list(range(5, last + 1)), ["E4", f"A{last + 3}"], "column", gross - units["Erfurt"], "total", False, "All amounts include 19 % VAT (note below the table); the other stations report net.")
trap(F_EF, S_EF, [r for r, x in enumerate(ef, 5) if x["c"] == "Elektro Hartung & Sohn"], "'Elektro Hartung & Sohn' (Erfurt) is a different company from 'Elektro Hartung' in the Kassel list; do not merge them.")
trap(F_EF, S_EF, paid_late, "Paid in October, but the invoice date is in September; the payment date does not matter.")

# ---------------------------------------------------------------- report of the previous month
F_AUG = "Monatsübersicht_August_2026.xlsx"
codes, names = list(UNIT), sorted(CUST)
wb = Workbook(); ws = wb.active; ws.title = "Stationen"; kd = wb.create_sheet("Kunden")
kd["A1"] = "Umsatz netto August 2026 nach Kunden (EUR)"; kd["A1"].font = Font(bold=True, size=12)
for c, h in enumerate(["Kunde", *codes, "Summe"], 1): kd.cell(3, c, h)
look(kd, 3, 8, "FFE699")
prev = {n: D(0) for n in UNIT.values()}
for r, c in enumerate(names, 4):
    kd.cell(r, 1, c)
    for k, st in enumerate(codes, 2):
        if st in CUST[c]:
            v = r2(R.randint(5, 32) * R.choice([54, 68, 76, 98, 112, 124, 132, 145]) + R.choice([0, 0, D("18.50"), D("32.50")]))
            kd.cell(r, k, float(v)); prev[UNIT[st]] += v
    kd.cell(r, 8, f"=SUM(B{r}:G{r})")
    for k in range(2, 9): kd.cell(r, k).number_format = "#,##0.00"
z = 4 + len(names)
kd.cell(z, 1, "Summe")
for k in range(2, 9): kd.cell(z, k, f"=SUM({'ABCDEFGH'[k - 1]}4:{'ABCDEFGH'[k - 1]}{z - 1})").number_format = "#,##0.00"
look(kd, z, 8); widths(kd, 40, 13, 13, 13, 13, 13, 13, 14)
ws["A1"], ws["A2"] = "Ludgerhaus Miettechnik GmbH", "Monatsübersicht August 2026 - Umsatz netto in EUR"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=14), BOLD
for c, h in enumerate(["Station", "Juli 2026", "August 2026", "Veränderung"], 1): ws.cell(4, c, h)
look(ws, 4, 4, "FFE699")
for r, st in enumerate(codes, 5):
    ws.cell(r, 1, st), ws.cell(r, 2, float(r2(prev[UNIT[st]] * D(R.randint(88, 109)) / 100))), ws.cell(r, 3, f"=Kunden!{'BCDEFG'[r - 5]}{z}"), ws.cell(r, 4, f"=C{r}/B{r}-1")
ws.cell(11, 1, "gesamt"), ws.cell(11, 2, "=SUM(B5:B10)"), ws.cell(11, 3, "=SUM(C5:C10)"), ws.cell(11, 4, "=C11/B11-1")
for r in range(5, 12): ws.cell(r, 2).number_format = ws.cell(r, 3).number_format = "#,##0.00"; ws.cell(r, 4).number_format = "0.0%"
look(ws, 11, 4); widths(ws, 14, 15, 15, 13)
totals += [dict(file=F_AUG, sheet="Stationen", row=11), dict(file=F_AUG, sheet="Kunden", row=z)]
job_aug = (F_AUG, wb, "Volker Terhorst", "Volker Terhorst", "2026-09-08T09:10:00", "2026-09-09T15:26:00")
plant("missing_file", None, None, [], [], "file", 0, "nothing", True, "Würzburg (WÜ in the August report) sent no list for September; the total is incomplete and August must be compared without Würzburg.")
plant("name_variant", F_KS, S_KS, short_rows, [], "rows", 0, "split", False, "Kassel writes customers in short form (GaLaBau Immerath, Fa. Kessling, VT Lumenau, Rhönland Fassadenbau ...); the other lists have variants too, see aliases.")
plant("name_variant", F_SI, None, [r for r, x in enumerate(si, 2) if x["c"].startswith("Hoch- und")], [], "rows", 0, "split", True, "HTB GMBH in the Siegen export is Hoch- und Tiefbau Brandis GmbH.")

finish([job_pb, job_ks, job_old, job_fd, job_ef, job_aug])
fl = lambda d: {k: float(v) for k, v in d.items()}
key = dict(month="2026-09", measure="revenue", currency="EUR", party_type="customer", total=float(sum(units.values())), units=fl(units),
           parties=fl(dict(sorted(parties.items()))), aliases={k: sorted(v) for k, v in sorted(aliases.items())},
           unit_aliases={n: [c, f"Mietstation {n}"] if n in ("Paderborn", "Erfurt") else [c, f"Station {n}"] if n == "Fulda" else [c] for c, n in UNIT.items()},
           expected_units=list(UNIT.values()), missing_units=["Würzburg"],
           previous=dict(month="2026-08", total=float(sum(prev.values())), units=fl(prev), like_for_like_total=float(sum(prev.values()) - prev["Würzburg"])),
           rates={}, planted=planted, traps=traps, ordinary_total_rows=totals)
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(planted), "planted,", len(traps), "traps, total", key["total"])
