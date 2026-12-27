#!/usr/bin/env python3
"""Set 4: equipment rental, revenue by branch. Writes files/, key.json and human.md (deterministic)."""
import csv, datetime as dt, io, json, random, shutil, subprocess, tempfile, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
rnd = random.Random(40926)
JOBS, MARKS, LEDGER, SEEN, ALIASES = [], {}, [], set(), {}


def q(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def de(x):  # 1234.5 -> 1.234,50
    return f"{q(x):,.2f}".replace(",", "#").replace(".", ",").replace("#", ".")


def mark(tags, file, sheet, row, col=None):
    for t in (tags or "").split():
        m = MARKS.setdefault(t, {"file": file, "sheet": sheet, "rows": [], "cells": []})
        m["rows"].append(row)
        if col:
            m["cells"].append(f"{col}{row}")


def put(ws, r, vals, fmt=None, **style):
    for c, v in enumerate(vals, 1):
        if v is None or v == "":
            continue
        x = ws.cell(r, c, v)
        if fmt and c in fmt:
            x.number_format = fmt[c]
        for k, s in style.items():
            setattr(x, k, s)


def widths(ws, *w):
    for i, x in enumerate(w):
        ws.column_dimensions["ABCDEFGHIJKLMNOP"[i]].width = x


def book(name, title, author, editor, created, modified):
    wb = Workbook()
    wb.active.title = title
    JOBS.append((wb, name, author, editor, created, modified))
    return wb, wb.active


def finish():
    """Recalculate all workbooks in LibreOffice, then set the document properties."""
    with tempfile.TemporaryDirectory() as t:
        src, dst = Path(t, "in"), Path(t, "out")
        src.mkdir()
        for wb, name, *_ in JOBS:
            wb.save(src / name)
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind2", "--headless", "--convert-to",
                        "xlsx:Calc MS Excel 2007 XML", "--outdir", str(dst), *[str(src / j[1]) for j in JOBS]],
                       check=True, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _, name, author, editor, created, modified in JOBS:
            core = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties '
                    'xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
                    'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
                    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
                    f'<dc:creator>{escape(author)}</dc:creator><cp:lastModifiedBy>{escape(editor)}</cp:lastModifiedBy>'
                    f'<dcterms:created xsi:type="dcterms:W3CDTF">{created}:00Z</dcterms:created>'
                    f'<dcterms:modified xsi:type="dcterms:W3CDTF">{modified}:00Z</dcterms:modified></cp:coreProperties>')
            app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxml'
                   'formats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application>'
                   '<AppVersion>16.0300</AppVersion></Properties>')
            stamp = dt.datetime.fromisoformat(modified).timetuple()[:6]
            with zipfile.ZipFile(dst / name) as a, zipfile.ZipFile(OUT / name, "w", zipfile.ZIP_DEFLATED) as b:
                for n in a.namelist():
                    data = {"docProps/core.xml": core.encode(), "docProps/app.xml": app.encode()}.get(n) or a.read(n)
                    b.writestr(zipfile.ZipInfo(n, stamp), data, zipfile.ZIP_DEFLATED)


# ---------------------------------------------------------------- master data
RATE = {"Scherenbühne 8 m": 58.9, "Scherenbühne 12 m": 97.5, "Gelenkbühne 16 m": 164.8, "Teleskopbühne 20 m": 214.5,
        "LKW-Bühne 27 m": 344, "Anhängerbühne 17 m": 128.7, "Minibagger 1,8 t": 118.6, "Minibagger 3,5 t": 154.9,
        "Radlader 4 t": 184.5, "Dumper 1 t": 83.8, "Rüttelplatte 90 kg": 31.9, "Stampfer 65 kg": 29.4,
        "Frontstapler 2,5 t": 75.6, "Teleskopstapler 13 m": 234.5, "Bautrockner 50 l": 18.4, "Bauheizer 40 kW": 35.7,
        "Stromerzeuger 30 kVA": 87.8, "Lichtmast 9 m": 63.9, "Kompressor 5 m³": 57.3}
D_ = list(RATE)
GROUP = {"H": D_[:6], "E": D_[6:12], "S": D_[12:14], "T": D_[14:]}
CUSTOMERS = [z.split("|") for z in """20114|Strathbeck Bau GmbH|HEST|KS GOE
20127|Ohlmersen Dachtechnik GmbH|HS|KS GOE
20131|Ohlmersen Gerüstbau GmbH & Co. KG|HS|GOE BS
20145|Malerbetrieb Quindeler|H|KS
20152|Hallenbau Riekenberg GmbH|HS|MD BS
20160|Elektro Samthoff GmbH|H|KS EF
20178|Gemeinde Hasselvörde|EH|GOE
20183|Wohnbaugenossenschaft Ellerngrund eG|HT|EF MD
20196|Garten- und Landschaftsbau Imhorst GmbH|E|MD BS
20204|Zimmerei Dreyerholt|HS|GOE
20219|Grießinger Klimatechnik KG|HS|EF MD
20223|Messebau Lindqvist & Partner|HS|KS BS
20237|Solarmontage Brenkamp GmbH|HS|EF MD GOE
20241|Industrieservice Kolbatz GmbH|HST|MD
20258|Stuckateur Meerboth|H|KS
20262|Fensterbau Elligsen GmbH|HS|BS GOE
20276|Gebäudereinigung Hövelkamp GmbH|H|KS EF BS
20280|Abbruch Kretzmar GmbH|ES|MD EF
20299|Tiefbau Rosendorn GmbH & Co. KG|ET|EF MD
20303|Baumpflege Wiesegart|H|GOE KS
20317|Metallbau Schierhoop GmbH|HS|BS
20325|Ev. Kirchengemeinde Lütgenrain|HT|KS
20332|Zweckverband Wasser Oberes Lohtal|ET|EF
20348|Eventtechnik Falkenreh GmbH|ST|BS KS
20351|Restaurierung Althaver GmbH|HT|KS
20366|Trockenbau Zscherner|HT|MD EF
20370|Hausverwaltung Bergolt KG|HT|GOE KS
20384|Stahlhandel Overmöhle GmbH|S|MD
20392|Freilichtbühne Krähenstein e. V.|HT|EF GOE
20407|Quindeler Innenausbau GmbH|HT|KS BS
20415|Glasbau Tönsfeld GmbH|HS|KS GOE
20426|Dachdeckerei Harmsdorfer|HS|EF MD
20433|Autohaus Pellworth GmbH|HT|MD
20449|Lagerhaus Nettebrock GmbH|S|BS GOE
20458|Schreinerei Ungerath|HS|KS""".split("\n")]
KDNR = {c[1]: int(c[0]) for c in CUSTOMERS}
UNIT = {"KS": "Kassel", "GOE": "Göttingen", "EF": "Erfurt", "MD": "Magdeburg", "BS": "Braunschweig"}
SEPT = [dt.date(2026, 9, d) for d in range(1, 31) if dt.date(2026, 9, d).weekday() < 5]
REMARKS = ["Selbstabholer", "mit Einweisung", "Anlieferung 7:00 Uhr", "Rechnung per E-Mail", "Bestell-Nr. 7731",
           "Baustelle Nordring", "Ansprechpartner Hr. Wiemann", "Abholung Freitagnachmittag", "Dauerkunde", "Schlüssel beim Pförtner"]


def random_invoice(code, date):
    while True:
        _, name, groups, _ = rnd.choice([c for c in CUSTOMERS if code in c[3].split()])
        dev = rnd.choice([x for g in groups for x in GROUP[g]])
        days = rnd.choice([1, 2, 2, 3, 3, 4, 5, 5, 6, 7, 8, 9, 10, 12, 14, 15, 18, 21])
        tr = rnd.choice([0, 45, 60, 60, 85, 110, 140])
        rent = q(days * RATE[dev])
        if not SEEN & {rent + tr, (name, date, tr)} | (SEEN & {rent} if code in ("MD", "BS") else set()):  # no equal amounts by accident
            return dict(kunde=name, dev=dev, tage=days, tr=tr, note=rnd.choice(REMARKS) if rnd.random() < .16 else "")


def series(code, first, dates, special):
    """One invoice per date, consecutive numbers; special[offset] sets the fields of a planned row."""
    out, dates = [], sorted(dates)
    for i, r in special.items():  # planned rows first, so that no filler row repeats them
        SEEN.update([q(r["tage"] * (RATE.get(r["dev"]) or r["satz"] or 0) + r.get("tr", 0)), (r["kunde"], dates[i], r.get("tr", 0))])
    for i, d in enumerate(dates):
        r = {"note": "", "tr": 0, **special[i]} if i in special else random_invoice(code, d)
        r = {"nr": f"{code}-26-{first + i:04d}", "datum": d, "unit": UNIT[code], "tag": "", "count": True, **r}
        r["satz"] = RATE.get(r["dev"], r.get("satz"))
        if r["satz"] is not None:
            right = q(r["tage"] * r["satz"] + r["tr"])
            r["netto"] = q(right * r.get("faktor", 1))  # as written in the file
            r["wahr"] = r["netto"] * r.get("vorzeichen", 1) if "p18" not in r["tag"] else right
            SEEN.update([right, (r["kunde"], d, r["tr"])] + [right - r["tr"]] * (code == "MD"))
        out.append(r)
    return out


def ledger(rows):
    LEDGER.extend((r["unit"], r["kunde"], r["wahr"]) for r in rows if r["count"])


def pick(n, days=SEPT):
    return [rnd.choice(days) for _ in range(n)]


BOLD, WHITE = Font(bold=True), Font(bold=True, color="FFFFFF")
TOP = Border(top=Side(style="thin"))
EUR, DATE = "#,##0.00", "DD.MM.YYYY"

# ---------------------------------------------------------------- Göttingen (two versions)
G = series("GOE", 398, pick(44), {
    5: dict(kunde="Ohlmersen Dachtechnik GmbH", dev="Gelenkbühne 16 m", tage=4, tr=85),
    12: dict(kunde="Solarmontage Brenkamp GmbH", dev="Scherenbühne 12 m", tage=12, tr=110, note="Nebenkosten korrigiert"),
    17: dict(kunde="Lagerhaus Nettebrock GmbH", dev="Teleskopstapler 13 m", tage=8, tr=140, tag="p04"),
    23: dict(kunde="Ohlmersen Gerüstbau GmbH & Co. KG", name="Ohlmersen", dev="Scherenbühne 8 m", tage=9, tr=45, tag="p15"),
    30: dict(kunde="Hausverwaltung Bergolt KG", dev="Bautrockner 50 l", tage=15, tr=60, tag="t05",
             note="Kunde wollte erst stornieren, hat dann doch gemietet"),
    35: dict(kunde="Ohlmersen Gerüstbau GmbH & Co. KG", dev="Teleskopstapler 13 m", tage=6, tr=110)})
late = series("GOE", 442, [dt.date(2026, 9, 30)] * 3, {
    0: dict(kunde="Zimmerei Dreyerholt", dev="Teleskopbühne 20 m", tage=4, tr=85, tag="p16"),
    1: dict(kunde="Gemeinde Hasselvörde", dev="Radlader 4 t", tage=3, tr=60, tag="p16"),
    2: dict(kunde="Glasbau Tönsfeld GmbH", dev="Gelenkbühne 16 m", tage=7, tr=0, tag="p16")})
ledger(G + late)
ALIASES["Ohlmersen Gerüstbau GmbH & Co. KG"] = ["Ohlmersen"]
F_OLD, F_NEW = "Umsatz Göttingen 09-2026.xlsx", "Umsatz Göttingen 09-2026 (neu).xlsx"
for name, new, stand, mod in ((F_OLD, False, "01.10.2026", "2026-10-01T14:42"), (F_NEW, True, "06.10.2026", "2026-10-06T07:15")):
    wb, ws = book(name, "Sept 26", "Sabine Wittkopp", "Sabine Wittkopp", "2026-10-01T06:55", mod)
    put(ws, 1, ["NL Göttingen – Umsätze September 2026", "", "", "", "", "", "", f"Stand: {stand}"], font=BOLD)
    put(ws, 3, ["Nr.", "Rechnung", "vom", "Kunde", "Gerät", "Miete", "Nebenkosten", "Gesamt netto", "Notiz"], font=BOLD,
        fill=PatternFill("solid", fgColor="D9D9D9"))
    rows = G + (late if new else [])
    for i, r in enumerate(rows):
        n, tr = 4 + i, r["tr"]
        note = r["note"]
        if not new and r["nr"] == "GOE-26-0410":
            tr, note = 45, ""
        vals = [i + 1, r["nr"], r["datum"].strftime("%d.%m.%Y"), r.get("name", r["kunde"]), f"{r['dev']}, {r['tage']} T.",
                float(r["netto"]) - r["tr"], tr, f"=F{n}+G{n}", note]
        if r in late:  # typed in by hand later: amounts are text
            vals[5:8] = [f"{de(r['netto'] - r['tr'])} €", f"{de(r['tr'])} €", f"{de(r['netto'])} €"]
        put(ws, n, vals, {6: EUR, 7: EUR, 8: EUR})
        if new:
            mark(r["tag"], name, ws.title, n, "D" if r["tag"] == "p15" else None if r["tag"] in ("p04", "t05") else "H")
    end = 3 + len(rows)
    put(ws, end + 1, ["", "", "", "Summe", "", f"=SUM(F4:F{end})", f"=SUM(G4:G{end})", f"=SUM(H4:H{end})"],
        {6: EUR, 7: EUR, 8: EUR}, font=BOLD, border=TOP)
    if new:
        put(ws, end + 3, ["Nachträge Nr. 45–47 ergänzt, Nr. 13 korrigiert. S. Wittkopp"])
    widths(ws, 5, 14, 12, 36, 27, 11, 13, 14, 48)
    ws.freeze_panes = "A4"
OLD_SUM = sum(r["netto"] for r in G) - 65  # old version: 45 instead of 110 euros in one row
del MARKS["p04"]  # for this one the rows in the Kassel file count

# ---------------------------------------------------------------- Kassel
goe17 = {**G[17], "count": False, "tag": "p04", "note": "Auslieferung über Kassel"}
kd = pick(62)
kd.sort()
kd[22] = kd[21]
K = series("KS", 871, kd, {
    3: dict(kunde="Elektro Samthoff GmbH", dev="Scherenbühne 12 m", tage=6, tr=60),
    7: dict(kunde="Malerbetrieb Quindeler", dev="Scherenbühne 8 m", tage=10, tr=45, tag="t03"),
    11: dict(kunde="Elektro Samthoff GmbH", dev="Scherenbühne 12 m", tage=-1, note="Gutschrift zu KS-26-0874, 1 Tag Ausfall (Akku)", tag="t04"),
    16: dict(kunde="Glasbau Tönsfeld GmbH", dev="Gelenkbühne 16 m", tage=10, tr=110),
    21: dict(kunde="Restaurierung Althaver GmbH", dev="Bautrockner 50 l", tage=14, tr=45, note="1. Trockner (Keller)", tag="t01"),
    22: dict(kunde="Restaurierung Althaver GmbH", dev="Bautrockner 50 l", tage=14, tr=45, note="2. Trockner (Dachgeschoss)", tag="t01"),
    26: dict(kunde="Messebau Lindqvist & Partner", dev="Frontstapler 2,5 t", tage=9, tr=85, tag="p03"),
    33: dict(kunde="Glasbau Tönsfeld GmbH", dev="Gelenkbühne 16 m", tage=2, note="Gutschrift zu KS-26-0887, 2 Tage Hydraulik defekt",
             tag="p05", vorzeichen=-1),
    40: dict(kunde="Grießinger Klimatechnik KG", dev="Teleskopbühne 20 m", tage=5, tr=140, unit="Erfurt", tag="p06",
             note="Auftrag der NL Erfurt, hier nur fakturiert – bitte Erfurt zurechnen"),
    44: dict(kunde="Quindeler Innenausbau GmbH", dev="Bauheizer 40 kW", tage=8, tr=45, tag="t03")})
rows = K[:30] + [goe17] + K[30:36] + [{**K[26], "count": False, "copy": True}] + K[36:]
ledger(rows)
wb, ws = book("Umsatz_Kassel_2026-09.xlsx", "September 2026", "Karin Ellerbrook", "Karin Ellerbrook", "2026-10-02T06:20", "2026-10-05T09:31")
for r, text in ((1, "Vahlbrock Mietgeräte GmbH – Niederlassung Kassel"), (2, "Rechnungsausgang September 2026, Beträge netto in EUR")):
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=9)
    put(ws, r, [text], font=Font(bold=True, size=14 if r == 1 else 11), alignment=Alignment(horizontal="center"))
put(ws, 4, ["Re.-Nr.", "Datum", "Kunde", "Gerät", "Tage", "Preis/Tag", "An-/Abfahrt", "Netto", "Bemerkung"], font=WHITE,
    fill=PatternFill("solid", fgColor="1F4E78"))
for n, r in enumerate(rows, 5):
    put(ws, n, [r["nr"], r["datum"], r["kunde"], r["dev"], r["tage"], r["satz"], r["tr"], f"=E{n}*F{n}+G{n}", r["note"]],
        {2: DATE, 6: EUR, 7: EUR, 8: EUR})
    mark(r["tag"], "Umsatz_Kassel_2026-09.xlsx", ws.title, n, "H" if r["tag"] in ("p04", "p05", "p06") or r.get("copy") else None)
n = 4 + len(rows)
put(ws, n + 1, ["Summe", "", "", "", "", "", "", f"=SUM(H5:H{n})"], {8: EUR}, font=BOLD, border=TOP)
put(ws, n + 3, ["Erstellt: K. Ellerbrook, 05.10.2026"])
widths(ws, 14, 12, 34, 24, 7, 11, 12, 13, 58)
ws.freeze_panes = "A5"

# ---------------------------------------------------------------- Erfurt: weekly journal, two header lines, sums without a label
days = {36: pick(12, SEPT[:4]), 37: pick(15, SEPT[4:9]), 38: pick(14, SEPT[9:14]), 39: pick(15, SEPT[14:19]), 40: pick(9, SEPT[19:])}
dates = [dt.date(2026, 8, 31)] * 2 + sum((sorted(days[w]) for w in days), []) + [dt.date(2026, 10, 1)] * 2 + [dt.date(2026, 10, 2)]
E = series("EF", 641, dates, {
    31: dict(kunde="Tiefbau Rosendorn GmbH & Co. KG", dev="Radlader 4 t", tage=8, tr=110, count=False, tag="p11",
             note="Mietdauer falsch, ersetzt durch EF-26-0691"),
    50: dict(kunde="Tiefbau Rosendorn GmbH & Co. KG", dev="Radlader 4 t", tage=6, tr=110, note="Ersatz für EF-26-0672"),
    67: dict(kunde="Dachdeckerei Harmsdorfer", dev="Gelenkbühne 16 m", tage=15, tr=85, tag="p10",
             note="Mietzeit 16.–30.09., Rechnung erst am 01.10. geschrieben")})
for r in E:
    if r["datum"].month != 9 and r["tag"] != "p10":
        r.update(count=False, tag="p09", note="")
ledger(E)
SHORT = {"Wohnbaugenossenschaft Ellerngrund eG": "WBG Ellerngrund", "Zweckverband Wasser Oberes Lohtal": "ZV Wasser Oberes Lohtal"}
for k, v in SHORT.items():
    ALIASES.setdefault(k, []).append(v)
F_EF = "EF_Erlösjournal_KW36-40.xlsx"
wb, ws = book(F_EF, "Journal", "NL Erfurt", "Torsten Heidrich", "2026-10-05T05:48", "2026-10-05T06:02")
put(ws, 1, ["Erlösjournal KW 36 bis KW 40 / 2026", "", "", "", "", "", "", "", "Druck 05.10.2026"], font=BOLD)
put(ws, 3, ["Beleg", "", "Debitor", "", "Leistung", "Erlöse", "", "", "Vermerk"], font=BOLD, alignment=Alignment(horizontal="center"))
put(ws, 4, ["Nr.", "Dat.", "Kto.", "Name", "", "o. St.", "St.", "m. St."], font=BOLD, border=Border(bottom=Side(style="medium")))
for a in ("A3:B3", "C3:D3", "F3:H3"):
    ws.merge_cells(a)
n, start, sums, FMT = 4, 5, [], {2: DATE, 6: EUR, 7: EUR, 8: EUR}
for i, r in enumerate(E):
    n += 1
    put(ws, n, [r["nr"], r["datum"], KDNR[r["kunde"]], SHORT.get(r["kunde"], r["kunde"]),
                f"{r['dev']}, {r['tage']} Tag{'e' if r['tage'] > 1 else ''}", float(r["netto"]), f"=ROUND(F{n}*0.19,2)", f"=F{n}+G{n}", r["note"]], FMT)
    mark(r["tag"], F_EF, ws.title, n, "F")
    if r["kunde"] in SHORT:
        mark("p19", F_EF, ws.title, n, "D")
    if i + 1 == len(E) or E[i + 1]["datum"].isocalendar().week != r["datum"].isocalendar().week:
        n += 1
        put(ws, n, [""] * 5 + [f"=SUM({c}{start}:{c}{n - 1})" for c in "FGH"], FMT, font=BOLD, border=TOP)
        mark("p08", F_EF, ws.title, n, "F")
        sums.append(n)
        start = n + 1
n += 1
put(ws, n, [""] * 5 + ["=" + "+".join(f"{c}{s}" for s in sums) for c in "FGH"], FMT, font=BOLD,
    border=Border(top=Side(style="thin"), bottom=Side(style="double")))
mark("p08", F_EF, ws.title, n, "F")
widths(ws, 13, 11, 8, 33, 31, 12, 11, 12, 52)
E_NET = sum(r["netto"] for r in E)
E_TAX = sum(q(r["netto"] * D("0.19")) for r in E if r["count"])

# ---------------------------------------------------------------- Magdeburg: CSV export, one line per invoice position, names cut after 28 characters
M = series("MD", 1203, pick(58), {
    9: dict(kunde="Hallenbau Riekenberg GmbH", dev="Teleskopstapler 13 m", tage=110, note="5 Geräte je 22 Tage, Neubau Logistikhalle", tag="t02"),
    14: dict(kunde="Trockenbau Zscherner", dev="Scherenbühne 12 m", tage=7, tr=85, tag="t08"),
    20: dict(kunde="Abbruch Kretzmar GmbH", dev="Dumper 1 t", tage=12, tr=60, status="storniert", count=False, tag="p12"),
    37: dict(kunde="Autohaus Pellworth GmbH", dev="Zeltheizung 110 kW", tage=6, satz=None, tag="p13", count=False,
             note="Sonderpreis noch offen, Klärung mit Vertrieb"),
    46: dict(kunde="Stahlhandel Overmöhle GmbH", dev="Frontstapler 2,5 t", tage=11, status="storniert", count=False, tag="p12")})
ledger(M)
F_MD = "umsatz_md_092026.csv"
buf, line = [["RgNr", "RgDatum", "KdNr", "Kunde", "Pos", "Artikel", "Menge", "EH", "EP", "Betrag netto", "Status", "Info"]], 1
for r in M:
    status, d = r.get("status") or ("bezahlt" if r["datum"].day < 12 else "offen"), r["datum"].strftime("%d.%m.%Y")
    kurz = r["kunde"][:28].strip()
    if kurz != r["kunde"] and kurz not in ALIASES.setdefault(r["kunde"], []):
        ALIASES[r["kunde"]].append(kurz)
    p = [("1", r["dev"], r["tage"], "Tag", r["satz"])] + ([("2", "Transportpauschale", 1, "Psch", r["tr"])] if r["tr"] else [])
    for pos, art, menge, eh, ep in p:
        line += 1
        buf.append([r["nr"], d, KDNR[r["kunde"]], kurz, pos, art, menge, eh, *([de(ep), de(menge * ep)] if ep is not None else ["", ""]), status,
                    r["note"] if pos == "1" else ""])
        mark(r["tag"], F_MD, None, line, None if r["tag"][:1] == "t" else "J")
MD_CANCELLED = sum(r["netto"] for r in M if "p12" in r["tag"])

# ---------------------------------------------------------------- Braunschweig
B = series("BS", 755, pick(42), {
    4: dict(kunde="Garten- und Landschaftsbau Imhorst GmbH", dev="Kaution Minibagger 1,8 t", tage=1, satz=500, count=False, tag="p14"),
    8: dict(kunde="Metallbau Schierhoop GmbH", dev="Trennscheiben 230 mm (25 St.)", tage=1, satz=58.9, note="*", tag="p17"),
    13: dict(kunde="Eventtechnik Falkenreh GmbH", dev="Rückzahlung Kaution Lichtmast 9 m", tage=1, satz=-300, count=False, tag="p14"),
    15: dict(kunde="Garten- und Landschaftsbau Imhorst GmbH", dev="Kettensägenöl 5 l", tage=2, satz=23.7, note="*", tag="p17"),
    19: dict(kunde="Fensterbau Elligsen GmbH", dev="Anhängerbühne 17 m", tage=9, tr=85, faktor=10, tag="p18"),
    24: dict(kunde="Metallbau Schierhoop GmbH", dev="Diamantscheibe Beton", tage=2, satz=141.5, note="*", tag="p17"),
    28: dict(kunde="Quindeler Innenausbau GmbH", dev="Kaution Anhängerbühne 17 m", tage=1, satz=750, count=False, tag="p14"),
    30: dict(kunde="Hallenbau Riekenberg GmbH", dev="Teleskopstapler 13 m", tage=20, tr=110, faktor=D("0.9"),
             note="abzgl. 10 % Rahmenvertrag", tag="t07"),
    36: dict(kunde="Eventtechnik Falkenreh GmbH", dev="Schutzplane 8 x 10 m", tage=3, satz=41.9, note="*", tag="p17")})
for r in B:
    if r["tag"] == "p17":
        r["wahr"] = q(r["netto"] / D("1.19"))
ledger(B)
F_BS = "Rechnungsliste Braunschweig 09.2026.xlsx"
wb, ws = book(F_BS, "Rechnungen", "Jens Lohmüller", "Jens Lohmüller", "2025-02-03T08:10", "2026-10-02T11:26")
put(ws, 1, ["Vahlbrock Mietgeräte GmbH, NL Braunschweig"], font=BOLD)
put(ws, 2, ["Rechnungsliste 09.2026 (EUR ohne MwSt.)"])
put(ws, 4, ["Rg.-Nr.", "Datum", "Kunde", "Artikel", "Menge", "Preis", "Pauschale", "Betrag", "Hinweis"], font=BOLD,
    fill=PatternFill("solid", fgColor="FFE699"), border=Border(bottom=Side(style="thin")))
for n, r in enumerate(B, 5):
    put(ws, n, [r["nr"], r["datum"], r["kunde"], r["dev"], r["tage"], r["satz"], r["tr"] or None, float(r["netto"]), r["note"]],
        {2: DATE, 6: EUR, 7: EUR, 8: '#,##0.00 "€"'})
    mark(r["tag"], F_BS, ws.title, n, None if r["tag"][:1] == "t" else "H")
n = 4 + len(B)
put(ws, n + 1, ["Gesamt", "", "", "", "", "", "", f"=SUM(H5:H{n})"], {8: '#,##0.00 "€"'}, font=BOLD, border=TOP)
put(ws, n + 3, ["* Thekenverkauf, Preise inkl. 19 % MwSt."])
widths(ws, 13, 12, 41, 34, 8, 10, 11, 15, 28)

# ---------------------------------------------------------------- report of the previous month
PREV = {"Braunschweig": "41386.50", "Erfurt": "63917.00", "Göttingen": "44052.50", "Kassel": "58731.00", "Magdeburg": "74209.50", "Paderborn": "36548.00"}
JULY = {"Braunschweig": "43920.00", "Erfurt": "61204.50", "Göttingen": "46718.00", "Kassel": "60355.50", "Magdeburg": "69871.00", "Paderborn": "38102.50"}
JUNE = {"Braunschweig": "40117.50", "Erfurt": "58466.00", "Göttingen": "47230.50", "Kassel": "55948.00", "Magdeburg": "71552.00", "Paderborn": "35419.00"}
F_AUG = "Monatsbericht_2026-08.xlsx"
wb, ws = book(F_AUG, "Niederlassungen", "Controlling", "Miriam Askari", "2026-09-08T07:30", "2026-09-10T12:05")
ws.merge_cells("A1:E1")
put(ws, 1, ["Monatsbericht August 2026 – Umsatz netto in EUR nach Niederlassung"], font=Font(bold=True, size=13))
GREEN = PatternFill("solid", fgColor="E2EFDA")
put(ws, 3, ["Niederlassung", "Juni 2026", "Juli 2026", "August 2026", "Veränd. ggü. Juli"], font=BOLD, fill=GREEN)
n = 3
for u in sorted([*PREV, "Halle (Saale)"]):
    n += 1
    if u in PREV:
        put(ws, n, [u, float(JUNE[u]), float(JULY[u]), float(PREV[u]), f"=D{n}/C{n}-1"], {2: EUR, 3: EUR, 4: EUR, 5: "0.0%"})
    else:
        put(ws, n, [u, 12380.0, "–", "–"], {2: EUR})
        mark("t06", F_AUG, ws.title, n)
put(ws, n + 1, ["Gesamt", *[f"=SUM({c}4:{c}{n})" for c in "BCD"], f"=D{n + 1}/C{n + 1}-1"], {2: EUR, 3: EUR, 4: EUR, 5: "0.0%"}, font=BOLD, border=TOP)
put(ws, n + 3, ["Halle (Saale): Standort zum 30.06.2026 geschlossen, Kunden an Magdeburg übergeben."])
widths(ws, 24, 14, 14, 14, 18)
ws = wb.create_sheet("Kunden")
put(ws, 1, ["Umsatz netto nach Kunden, August 2026 (EUR)"], font=BOLD)
put(ws, 3, ["Kd.-Nr.", "Kunde", "August 2026"], font=BOLD, fill=GREEN)
total_prev, weights = sum(map(D, PREV.values())), [rnd.uniform(.3, 2.2) for _ in CUSTOMERS]
parts = [q(D(int(total_prev * D(w / sum(weights)) * 2)) / 2) for w in weights]
parts[0] += total_prev - sum(parts)
for i, ((kdnr, name, *_), v) in enumerate(zip(CUSTOMERS, parts), 4):
    put(ws, i, [int(kdnr), name, float(v)], {3: EUR})
put(ws, i + 1, ["", "Gesamt", f"=SUM(C4:C{i})"], {3: EUR}, font=BOLD, border=TOP)
widths(ws, 9, 42, 14)

# ---------------------------------------------------------------- answer key
units, parties = {}, {}
for u, p, a in LEDGER:
    units[u] = units.get(u, D(0)) + a
    parties[p] = parties.get(p, D(0)) + a


def tagsum(rows, tag, key="netto"):
    return sum((r[key] for r in rows if tag in r["tag"]), D(0))


rows_k = tagsum(K, "p03")
P = [  # id, kind, scope, effect, changes, needs_human, what
    ("p01", "old_version", "file", OLD_SUM, "total", 0, "First version of the Göttingen list, dated 1 October; the version of 6 October replaces it, and adding both would count Göttingen twice."),
    ("p02", "missing_file", "file", 0, "nothing", 1, "Paderborn is in the August report but has sent no September file."),
    ("p03", "duplicate", "rows", rows_k, "total", 0, "Invoice KS-26-0897 is in the Kassel list twice."),
    ("p04", "duplicate", "rows", goe17["netto"], "total", 0, "Göttingen invoice GOE-26-0415 is also in the Kassel list, although it belongs to Göttingen and is counted there."),
    ("p05", "sign", "rows", 2 * tagsum(K, "p05"), "total", 0, "A credit note was entered with a positive amount; it must be deducted."),
    ("p06", "text_note", "rows", 0, "split", 0, "The remark says that this invoice belongs to Erfurt and that Kassel only wrote it."),
    ("p07", "header", "column", E_TAX, "total", 0, "The header has two lines and short forms: 'Erlöse o. St.' is the net amount, and whoever takes 'm. St.' counts the VAT as revenue."),
    ("p08", "total_row", "rows", 2 * E_NET, "total", 0, "Weekly sums and a grand total stand in the journal without any label."),
    ("p09", "other_month", "rows", tagsum(E, "p09"), "total", 0, "Invoices of 31 August and of 1 and 2 October are in the weekly journal and do not belong to September."),
    ("p10", "other_month", "rows", -tagsum(E, "p10"), "total", 1, "Invoice dated 1 October for a rental that lay fully in September, so it counts for September, and dropping it by its date makes the total too low."),
    ("p11", "cancelled", "rows", tagsum(E, "p11"), "total", 0, "The note says that this invoice was wrong and was replaced by EF-26-0691, which is also in the list."),
    ("p12", "cancelled", "rows", MD_CANCELLED, "total", 0, "Two invoices (three lines) with the status 'storniert' still carry amounts."),
    ("p13", "broken_cell", "rows", 0, "nothing", 1, "Price and amount are empty because the special price is still open, so the line counts as 0 until the amount is known."),
    ("p14", "other", "rows", tagsum(B, "p14"), "total", 1, "Deposits taken and paid back (Kaution) stand among the invoices, but they are not revenue."),
    ("p15", "name_variant", "rows", 0, "split", 1, "The customer is only called 'Ohlmersen', but there are two companies with this name; it is Ohlmersen Gerüstbau GmbH & Co. KG."),
    ("p16", "number_format", "rows", -sum(r["netto"] for r in late), "total", 0, f"Three amounts added later are text such as '{de(late[0]['netto'])} €', which the sum line of the file leaves out as well."),
    ("p17", "gross_net", "rows", tagsum(B, "p17") - tagsum(B, "p17", "wahr"), "total", 0, "Rows marked with * include 19 % VAT, as the footnote says, while all other rows are net."),
    ("p18", "typo_amount", "rows", tagsum(B, "p18") - tagsum(B, "p18", "wahr"), "total", 0, f"The amount is ten times too high: 9 x 128.70 + 85.00 is {B[19]['wahr']:,}, not {B[19]['netto']:,}."),
    ("p19", "name_variant", "rows", 0, "split", 0, "Short forms of customer names: WBG = Wohnbaugenossenschaft, ZV = Zweckverband."),
    ("p20", "name_variant", "column", 0, "split", 0, "The Magdeburg export cuts customer names after 28 characters."),
]
PLACE = {"p01": (F_OLD, "Sept 26"), "p02": (None, None), "p07": (F_EF, "Journal"), "p20": (F_MD, None)}
CELLS = {"p07": ["F4"], "p20": ["D1"]}
planted = []
for pid, kind, scope, eff, changes, human, what in P:
    m = MARKS.get(pid) if pid not in PLACE else dict(zip(("file", "sheet"), PLACE[pid]), rows=[], cells=CELLS.get(pid, []))
    planted.append({"id": pid, "kind": kind, **m, "scope": scope, "effect_on_total": float(q(eff)), "changes": changes,
                    "needs_human": bool(human), "what": what})
T = {"t01": "Two dryers for the same customer on the same day: two invoices with the same amount, both right.",
     "t02": "Very large invoice, but 110 rental days x 234.50 is right (5 machines for 22 days each).",
     "t03": "Malerbetrieb Quindeler and Quindeler Innenausbau GmbH are two different customers.",
     "t04": "Credit note with a negative amount, entered correctly.",
     "t05": "The remark speaks of cancelling, but the customer did rent; the invoice counts.",
     "t06": "Halle (Saale) was closed in June; no September file is expected.",
     "t07": "Amount is lower than quantity x price because of the 10 % discount named in the note.",
     "t08": "The same invoice number on two lines is right: position 1 is the rental, position 2 the transport (as in many other invoices of this file)."}
traps = [{"id": t, **{k: MARKS[t][k] for k in ("file", "sheet", "rows")}, "what": w} for t, w in T.items()]
f2 = lambda d: {k: float(q(v)) for k, v in sorted(d.items())}
key = {"month": "2026-09", "measure": "revenue", "currency": "EUR", "party_type": "customer", "total": float(q(sum(units.values()))),
       "units": f2(units), "parties": f2(parties), "aliases": dict(sorted(ALIASES.items())),
       "unit_aliases": {"Kassel": ["Niederlassung Kassel", "KS"], "Göttingen": ["NL Göttingen", "GOE"], "Erfurt": ["NL Erfurt", "EF"],
                        "Magdeburg": ["MD", "md"], "Braunschweig": ["NL Braunschweig", "BS"]},
       "expected_units": sorted(PREV), "missing_units": ["Paderborn"],
       "previous": {"month": "2026-08", "total": float(total_prev), "units": f2(PREV), "like_for_like_total": float(total_prev - D(PREV["Paderborn"]))},
       "rates": {}, "planted": planted, "traps": traps}

HUMAN = f"""# What the person in charge knows (set 4)

Vahlbrock Mietgeräte GmbH rents out lifting platforms, forklifts and construction machines. The report shows net revenue in euros, without VAT, by branch and by customer.

## Month and files
- The report is for September 2026. It is compared with the August report, which is final.
- Six branches should send a list: Braunschweig, Erfurt, Göttingen, Kassel, Magdeburg and Paderborn.
- The short codes in invoice numbers and file names are KS = Kassel, GOE = Göttingen, EF = Erfurt, MD = Magdeburg, BS = Braunschweig.
- Paderborn has not sent its list. I do not know their September figure. Leave Paderborn out and compare with August without Paderborn.
- Halle (Saale) was closed on 30 June 2026. No file is expected and nothing is missing there.
- Göttingen sent two lists. The one of 6 October, with "(neu)" in its name, is the valid one. The one of 1 October is out of date.

## Which month
- The invoice date decides the month. Invoices of 31 August are already in the August report. Invoices of October belong to October.
- One exception: invoice EF-26-0708 is dated 1 October, but the rental ran from 16 to 30 September. It counts for September.

## What counts
- Cancelled and replaced invoices do not count. That also holds when only the remark says so. EF-26-0672 was replaced by EF-26-0691.
- Credit notes always reduce the revenue. The credit note KS-26-0904 over {K[33]["netto"]} euros must be deducted.
- Deposits (Kaution) are not revenue. They do not count, neither when we receive them nor when we pay them back.
- Open invoices count like paid ones.
- An invoice belongs to the branch whose code is in its number. The only exception this month is KS-26-0911: it belongs to Erfurt, Kassel only wrote it.
- GOE-26-0415 is one invoice. It belongs to Göttingen and must not count in Kassel as well. KS-26-0897 is one invoice too.
- The two dryers for Restaurierung Althaver are two separate rentals. Both invoices count.
- The big order of Hallenbau Riekenberg in Magdeburg is right.
- BS-26-0774 (Fensterbau Elligsen) should be {B[19]["wahr"]:,} euros.
- Counter sales in Braunschweig, marked with *, include 19 % VAT. We need them without VAT.
- MD-26-1240 (Autohaus Pellworth): the price is not agreed yet. I do not know the amount. Count it as 0 for now and mention it as open.

## Customers
- WBG Ellerngrund is Wohnbaugenossenschaft Ellerngrund eG. ZV Wasser Oberes Lohtal is Zweckverband Wasser Oberes Lohtal.
- The Magdeburg system cuts customer names after 28 characters.
- Ohlmersen Dachtechnik GmbH and Ohlmersen Gerüstbau GmbH & Co. KG are two different companies. Where the Göttingen list only says "Ohlmersen", it is Ohlmersen Gerüstbau GmbH & Co. KG.
- Malerbetrieb Quindeler and Quindeler Innenausbau GmbH are two different companies.

## Rounding
- Where VAT is taken out, each row is divided by 1.19 and rounded to two decimals. Then the rows are added.
"""

if __name__ == "__main__":
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    s = io.StringIO()
    csv.writer(s, delimiter=";", lineterminator="\r\n").writerows(buf)
    (OUT / F_MD).write_bytes(b"\xef\xbb\xbf" + s.getvalue().encode("utf-8"))
    finish()
    (HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (HERE / "human.md").write_text(HUMAN, encoding="utf-8")
    print("set 4 written:", len(planted), "planted,", len(traps), "traps, total", key["total"])
