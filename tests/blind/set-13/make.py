#!/usr/bin/env python3
"""set-13: revenue by branch of a German fire-protection company, March 2026. Creates files/ and key.json."""
import csv, json, os, random, subprocess, tempfile, zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
R = random.Random(1303)
D = date
THIN = Side(style="thin", color="808080")
NUM, DAY = "#,##0.00", "DD.MM.YYYY"

# ---------- helpers ----------
def workdays(y, m):
    d, out = D(y, m, 1), []
    while d.month == m:
        if d.weekday() < 5: out.append(d)
        d += timedelta(1)
    return out

def e(cents): return round(cents / 100, 2)
def de(cents): return f"{cents / 100:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")

def line(ws, r, values, bold=False, fill=None, color=None, fmt=None, top=False, font="Calibri", size=11, wrap=False):
    for c, v in enumerate(values, 1):
        x = ws.cell(r, c, v)
        x.font = Font(name=font, size=size, bold=bold, color=color)
        if fill: x.fill = PatternFill("solid", fgColor=fill)
        if top: x.border = Border(top=THIN)
        if wrap: x.alignment = Alignment(wrap_text=True, vertical="center")
        if fmt and c in fmt: x.number_format = fmt[c]

def widths(ws, ws_widths):
    for i, w in enumerate(ws_widths): ws.column_dimensions["ABCDEFGHIJKLMN"[i]].width = w

def recalc(names):
    """LibreOffice computes the formulas so that cached values exist."""
    with tempfile.TemporaryDirectory() as t:
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind5", "--headless", "--convert-to", "xlsx",
                        "--outdir", t, *[str(OUT / n) for n in names]], check=True, capture_output=True, timeout=300)
        for n in names: (OUT / n).write_bytes((Path(t) / n).read_bytes())

def finish(name, who, by, created, modified):
    """Document properties as the colleague's Excel would have left them."""
    ns = ('xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" '
          'xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"')
    core = (f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties {ns}><dc:creator>{who}</dc:creator>'
            f'<cp:lastModifiedBy>{by}</cp:lastModifiedBy><dcterms:created xsi:type="dcterms:W3CDTF">{created}Z</dcterms:created>'
            f'<dcterms:modified xsi:type="dcterms:W3CDTF">{modified}Z</dcterms:modified></cp:coreProperties>')
    app = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/'
           '2006/extended-properties"><Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')
    p, new = OUT / name, {"docProps/core.xml": core, "docProps/app.xml": app}
    with zipfile.ZipFile(p) as z: parts = [(n, new.get(n) or z.read(n)) for n in z.namelist()]
    with zipfile.ZipFile(p, "w", zipfile.ZIP_DEFLATED) as z:
        for n, data in parts:
            i = zipfile.ZipInfo(n, (1980, 1, 1, 0, 0, 0)); i.compress_type = zipfile.ZIP_DEFLATED
            z.writestr(i, data)
    stamp(name, modified)

def stamp(name, modified):
    t = datetime.fromisoformat(modified).replace(tzinfo=timezone.utc).timestamp()
    os.utime(OUT / name, (t, t))

# ---------- the business ----------
LW, KOW, HS, HB = "Leinetal Wohnbau eG", "Klinikum Oberwesertal gGmbH", "Spedition Harkenrath GmbH & Co. KG", "Harkenrath Baustoffe GmbH"
MT, AW, EK, AD = "Möbelwerk Tessendorf AG", "Autohaus Wennigmann GmbH", "Hotel Eschenkrug", "Seniorenstift Adalarhof gGmbH"
DI, SWF, SF, KB = "Druckzentrum Ilmesaue GmbH", "Stadtwerke Falkenrode GmbH", "Stadt Falkenrode", "Kunststofftechnik Brüggenolte GmbH"
WK, NR, BST, AF = "Landhandel Wittekopp KG", "Nordhelm Rechenzentrum GmbH", "Bäckerei Stuckenbrok KG", "Kulturverein Alte Färberei e. V."
GH, ZV, RC, TA = "Gießerei Hohmeister GmbH", "Zahnarztpraxis Dr. Vennebusch", "Rosskamp Catering GmbH", "Textilpflege Andresen & Sohn"
LS, HQ, KS, MA = "Logistikpark Salzbeck GmbH", "Hausverwaltung Quaritsch", "Ev. Kindertagesstätte Sollberg", "Maschinenbau Averdiek GmbH"
PS, WH, MI, GB = "Papierfabrik Sehlbach GmbH", "Werkstätten Heidebruch gGmbH", "Molkerei Immenthal eG", "Gesamtschule Birkental"
CUST = {"BS": [LW, KOW, MT, AW, EK, NR, LS, HB, TA, SWF, AF, PS, ZV], "KS": [KOW, LW, BST, GH, RC, PS, DI, AW, HQ, WH],
        "MD": [GH, SWF, SF, MI, WH, KB, WK, KS, AD, RC], "PB": [GB, HS, HB, MT, AD, EK, DI, MA, TA, KB, WK],
        "HI": [LW, KOW, HS, HB, AD, BST, KB, LS, HQ, GB, MI, SWF], "CE": [AW, BST, LW, HQ, ZV], "GÖ": [KOW, DI, GH, RC, AF, MA, WH]}
SERV = [("Wartung Feuerlöscher", 1695, 6, 90), ("Feuerlöscher 6 kg ABC, neu", 6850, 2, 24), ("Rauchwarnmelder mit Montage", 2145, 20, 160),
        ("Unterweisung Brandschutzhelfer", 7400, 6, 20), ("Flucht- und Rettungsplan", 9650, 2, 14), ("Akkutausch Sicherheitsbeleuchtung", 3485, 8, 60),
        ("Schaumlöscher 6 l, neu", 8990, 2, 16), ("Prüfung RWA-Anlage", 24500, 1, 5), ("Wartung Feststellanlage", 6240, 4, 38),
        ("Brandschutzordnung Teil A bis C", 38500, 1, 2), ("Prüfung Wandhydrant", 4875, 3, 22), ("Instandsetzung Brandmeldezentrale", 148000, 1, 2),
        ("Prüfung Steigleitung trocken", 16800, 1, 4), ("Brandschutztür T30 mit Einbau", 118000, 1, 4), ("Jahresinspektion Sprinkleranlage", 235000, 1, 1)]
SMALL = {ZV, AF, KS, TA}                       # small customers only get the first six services, in small numbers
FACTOR = {"BS": 1, "KS": 1.03, "MD": 0.95, "PB": 1.02, "HI": 0.98}
NOTES = ["Protokoll liegt bei", "Rechnung per Mail", "Zugang über Hausmeister", "Ansprechpartnerin Frau Lohse", "Prüfplaketten erneuert",
         "Termin war um 7 Uhr", "nächste Prüfung in 12 Monaten", "Schlüssel beim Pförtner"]
seen = set()

def job(d, cust, text, qty, price, note="", tag="", shown=None, count=True, unit=None):
    return dict(d=d, cust=cust, text=text, qty=qty, price=price, net=qty * price, note=note, tag=tag, shown=shown or cust, count=count, unit=unit)

def price(b, text): return round(next(s[1] for s in SERV if s[0] == text) * FACTOR[b] / 5) * 5

def jobs(b, n, days):
    out = []
    while len(out) < n:
        c = R.choice(CUST[b])
        text, _, lo, hi = R.choice(SERV[:6] if c in SMALL else SERV)
        if c in SMALL: hi = lo + (hi - lo) // 4
        j = job(R.choice(days), c, text, R.randint(lo, hi), price(b, text), R.choice(NOTES) if R.random() < .22 else "", unit=b)
        if (j["cust"], j["net"]) in seen: continue
        seen.add((j["cust"], j["net"])); out.append(j)
    return out

def number(rows, pattern, start):
    rows.sort(key=lambda j: j["d"])          # stable: specials keep their place inside a day
    for j in rows:
        start += 1 if R.random() < .93 else 2
        j["nr"] = pattern % start
    return rows

MAR, FEB, JAN = workdays(2026, 3), workdays(2026, 2), workdays(2026, 1)[1:]
pos, books = {}, {}                           # pos[file][tag] = rows, books[file] = bookings
def note_row(f, tag, r): pos.setdefault(f, {}).setdefault(tag, []).append(r)

# ---------- Braunschweig ----------
FA = "Umsatz_Braunschweig_März_2026.xlsx"
bs = [job(D(2026, 3, 5), LW, "Wartung Feuerlöscher", 24, 1695, "Objekt Nordring 14", "t01"),
      job(D(2026, 3, 5), LW, "Wartung Feuerlöscher", 24, 1695, "Objekt Nordring 18", "t01"),
      job(D(2026, 3, 9), MT, "Brandschutztür T30 mit Einbau", 3, 118000, "", "dup"),
      job(D(2026, 3, 12), NR, "Wartung Feststellanlage", 18, 6240, "Protokoll liegt bei", "typo"),
      job(D(2026, 3, 17), PS, "Wartung Feststellanlage", 40, 6240, "zusammen mit Kassel ausgeführt", "cross"),
      job(D(2026, 3, 19), LS, "Nachrüstung Brandmeldeanlage, Hallen 1 bis 3", 1, 8640000, "lt. Angebot vom 12.01., abgenommen am 19.03.", "t02"),
      job(D(2026, 3, 24), AW, "Gutschrift zu 26-BS-0198, 4 Löscher zurück", -4, 6850, "", "t04")]
bs = number(jobs("BS", 55, MAR) + bs, "26-BS-%04d", 230)
for j in bs: j["unit"] = "BS"
for j in [j for j in bs if j["cust"] == SWF][::2]: j["shown"] = "Stadtwerke Falkenrode"
first = next(j for j in bs if j["tag"] == "dup")
at = next(i for i, j in enumerate(bs) if j["d"] >= D(2026, 3, 26))
bs.insert(at, {**first, "shown": "Tessendorf Möbelwerk", "tag": "dup", "count": False})
cross = next(j for j in bs if j["tag"] == "cross")

wb = Workbook(); ws = wb.active; ws.title = "März 2026"
line(ws, 1, ["Ohlendiek Brandschutz GmbH"], bold=True, size=14); ws.merge_cells("A1:J1")
line(ws, 2, ["Niederlassung Braunschweig – Ausgangsrechnungen März 2026"], bold=True); ws.merge_cells("A2:J2")
line(ws, 3, ["Stand 01.04.2026, S. Burmeister"])
line(ws, 5, ["Rg.-Nr.", "Datum", "Kunde", "Leistung", "Menge", "EP netto", "Netto €", "USt 19 %", "Brutto €", "Bemerkung"], bold=True, fill="1F4E78", color="FFFFFF")
F = {2: DAY, 6: NUM, 7: NUM, 8: NUM, 9: NUM}
r, carry = 6, None
for i, j in enumerate(bs):
    if i == 34:
        line(ws, r, [None, None, None, "Übertrag", None, None] + [f"=SUM({c}6:{c}{r-1})" for c in "GHI"], bold=True, fmt=F, top=True)
        carry = r; note_row(FA, "total", r); r += 1
    typed = 1123200 if j["tag"] == "typo" else None
    line(ws, r, [j["nr"], j["d"], j["shown"], j["text"], j["qty"], e(j["price"]), e(typed) if typed else f"=E{r}*F{r}",
                 f"=ROUND(G{r}*0.19,2)", f"=G{r}+H{r}", j["note"] or None], fmt=F)
    j["row"], j["printed"] = r, typed or j["net"]
    if j["tag"]: note_row(FA, j["tag"], r)
    r += 1
line(ws, r, [None, None, None, "Summe", None, None] + [f"={c}{carry}+SUM({c}{carry+1}:{c}{r-1})" for c in "GHI"], bold=True, fmt=F, top=True)
note_row(FA, "total", r)
line(ws, r + 2, ["Rückfragen bitte an Frau Burmeister, Durchwahl 214"], size=9)
widths(ws, [13, 11.5, 34, 44, 8, 11, 13, 12, 13, 40]); ws.freeze_panes = "A6"
wb.save(OUT / FA); books[FA] = bs
bs_total = [sum(j["printed"] for j in bs[:34]), sum(j["printed"] for j in bs)]

# ---------- Kassel (gross, typed by hand) ----------
FB = "Kassel 03-26.xlsx"
ks = [job(D(2026, 3, 5), LW, SERV[2][0], 64, price("KS", SERV[2][0]), shown="Wohnbau Leinetal"), job(D(2026, 3, 4), RC, "Unterweisung Brandschutzhelfer", 20, 7500, "", "text"),
      job(D(2026, 3, 11), HQ, "Flucht- und Rettungsplan", 8, 10000, "", "text"),
      job(D(2026, 3, 13), PS, "Brandschutztür T30 mit Einbau", 2, 121500, "Auftrag kam doch nicht zustande, Rg. zurückgezogen", "off", count=False),
      job(D(2026, 3, 18), DI, "Prüfung Wandhydrant", 21, 5000, "", "year"),
      job(D(2026, 3, 20), BST, "Unterweisung Brandschutzhelfer", 13, 7600, "2. Mahnung storniert, Geld ist inzwischen da", "t05"),
      job(D(2026, 3, 25), GH, "Wartung Feststellanlage", 25, 7600, "", "text")]
ks = number(jobs("KS", 36, MAR) + ks, "26-KS-%04d", 141)
for j in ks:
    j["unit"] = "KS"
    if j["cust"] == KOW: j["shown"] = "KOW"; j["tag"] = j["tag"] or "kow"
for j in [j for j in ks if j["cust"] == BST and not j["tag"]][:1]: j["shown"] = "Bäckerei Stuckenbrock"
at = next(i for i, j in enumerate(ks) if j["d"] >= D(2026, 3, 18))
ks.insert(at, {**cross, "text": "Feststellanlagen", "note": "läuft über BS", "tag": "cross", "count": False})
GROSS = {"text": iter(["1.785,-", "952,00 €", "2.261,00"])}
wb = Workbook(); ws = wb.active; ws.title = "Tabelle1"
line(ws, 1, ["Rechnungen NL Kassel, März 2026"], bold=True, font="Arial", size=12)
line(ws, 2, ["Rechnungsbeträge incl. 19% MwSt."], font="Arial", size=10)
line(ws, 4, ["Nr.", "Datum", "Kunde", "Was", "Betrag", "Notiz"], bold=True, font="Arial", size=10)
for r, j in enumerate(ks, 5):
    gross = (j["net"] * 119 + 50) // 100
    assert (gross * 200 + 119) // 238 == j["net"]          # gross / 1.19, rounded to cents, gives the net amount back
    d = j["d"].strftime("%d.%m.%y") if j["tag"] != "year" else j["d"].strftime("%d.%m.25")
    what = j["text"] if j["qty"] == 1 or j["tag"] == "cross" else f'{j["text"]}, {j["qty"]} {"Pers." if "helfer" in j["text"] else "Stk."}'
    value = e(gross)
    if j["tag"] == "text":
        value = next(GROSS["text"]); assert value.strip(" €").replace(".", "").replace(",-", ",00") == de(gross).replace(".", "")
    line(ws, r, [j["nr"], d, j["shown"], what, value, j["note"] or None], font="Arial", size=10, fmt={5: NUM})
    if isinstance(value, str): ws.cell(r, 5).alignment = Alignment(horizontal="right")
    j["row"], j["gross"] = r, gross
    if j["tag"]: note_row(FB, j["tag"], r)
    if j["shown"] == "KOW": note_row(FB, "kowall", r)
widths(ws, [12, 10, 32, 44, 12, 46])
wb.save(OUT / FB); books[FB] = ks

# ---------- Magdeburg (running book for the year, older months folded away) ----------
FC = "RA-Buch_Magdeburg_2026.xlsx"
mar = [job(D(2026, 3, 26), WH, "Brandschutztür T30 mit Einbau", 0, 0, "Aufmaß fehlt noch, Betrag kommt nach", "open"),
       job(D(2026, 3, 31), SWF, "Wartungsvertrag 2. Quartal 2026", 1, 189000, "im Voraus berechnet", "t07"),
       job(D(2026, 4, 1), MI, "Prüfung Steigleitung trocken", 9, 16000, "Arbeiten noch im März ausgeführt", "april", count=False)]
md = number(jobs("MD", 24, JAN) + jobs("MD", 25, FEB) + jobs("MD", 32, MAR) + mar, "26-MD-%04d", 0)
for j in md:
    j["unit"] = "MD"
    if j["d"].month < 3: j["count"] = False; j["tag"] = "old"
    j["shown"] = {GH: "Giesserei Hohmeister", SWF: "SW Falkenrode", KB: "Brueggenolte Kunststofftechnik"}.get(j["cust"], j["cust"])
wb = Workbook(); ws = wb.active; ws.title = "RA 2026"
line(ws, 1, ["Rechnungsausgangsbuch 2026 – Magdeburg"], bold=True, size=13)
line(ws, 3, ["lfd.", "RE-Datum", "RE-Nr.", "Debitor", "Text", "Nettoerlös", "bezahlt am", "Bem."], bold=True, fill="D9D9D9")
r, start, sums, md_sums = 4, 4, [], []
F = {2: DAY, 6: NUM, 7: DAY}
for i, j in enumerate(md):
    what = j["text"] if j["qty"] < 2 else f'{j["qty"]} x {j["text"]}'
    paid = j["d"] + timedelta(R.randint(9, 34)) if R.random() < .8 and j["net"] else None
    if paid and (paid > D(2026, 4, 2) or paid.weekday() > 4): paid = None
    line(ws, r, [i + 1, j["d"], j["nr"], j["shown"], what, e(j["net"]) if j["net"] else None, paid, j["note"] or None], fmt=F)
    j["row"] = r
    if j["d"].month < 3: ws.row_dimensions[r].hidden = True; ws.row_dimensions[r].outlineLevel = 1
    if j["tag"]: note_row(FC, j["tag"], r)
    r += 1
    m = min(j["d"].month, 3)
    if i == len(md) - 1 or min(md[i + 1]["d"].month, 3) != m:
        line(ws, r, [None, None, None, None, {1: "Summe Januar", 2: "Summe Februar", 3: None}[m], f"=SUM(F{start}:F{r-1})"], bold=True, fmt=F, top=True)
        sums.append(r); note_row(FC, "total", r); md_sums.append(sum(x["net"] for x in md if min(x["d"].month, 3) == m))
        r += 1; start = r
line(ws, r, [None, None, None, None, "kumuliert 01-03/2026", "=" + "+".join(f"F{s}" for s in sums)], bold=True, fmt=F)
note_row(FC, "total", r)
widths(ws, [6, 11.5, 13, 34, 44, 13, 11.5, 40]); ws.freeze_panes = "A4"
wb.save(OUT / FC); books[FC] = md

# ---------- Paderborn (two versions) ----------
FD, FE = "Umsatzliste_Paderborn_Mrz26.xlsx", "Umsatzliste_Paderborn_Mrz26_final.xlsx"
pb = number(jobs("PB", 41, [d for d in MAR if d.day < 30]) + [
    job(D(2026, 3, 10), HS, "Feuerlöscher 6 kg ABC, neu", 8, price("PB", SERV[1][0]), "", "changed"), job(D(2026, 3, 16), HB, "Wartung Feuerlöscher", 31, price("PB", SERV[0][0])),
    job(D(2026, 3, 18), GB, "Unterweisung Brandschutzhelfer", 16, price("PB", SERV[3][0]), "Kollegium, zwei Gruppen"),
    job(D(2026, 3, 19), MA, "Gutschrift zu 26-PB-0061, 2 Schaumlöscher zurück", -2, price("PB", SERV[6][0])),
    job(D(2026, 3, 24), EK, "Brandschutztür T30 mit Einbau", 5, price("PB", SERV[13][0]), "", "doors")], "26-PB-%04d", 83)
late = number([job(D(2026, 3, 30), GB, SERV[5][0], 44, price("PB", SERV[5][0])), job(D(2026, 3, 31), DI, SERV[4][0], 12, price("PB", SERV[4][0])),
               job(D(2026, 3, 31), EK, f'Gutschrift zu {next(j["nr"] for j in pb if j["tag"] == "doors")}, 2 Türen nicht geliefert', -2, price("PB", SERV[13][0]), "", "sign")],
              "26-PB-%04d", int(pb[-1]["nr"][-4:]))
for j in pb + late: j["unit"] = "PB"
for j in [j for j in pb if j["cust"] == HS and j["tag"] != "changed"][:1]: j["shown"] = "Harkenrath Spedition"
for j in [j for j in pb if j["cust"] == KB][:1]: j["shown"] = "Kunststofftechnik Brüggenolte"
def paderborn(name, rows, last_in_sum):
    wb = Workbook(); ws = wb.active; ws.title = "Umsatzliste"
    line(ws, 1, ["Umsatzliste NL Paderborn"], bold=True, size=14, color="375623"); ws.merge_cells("A1:D1")
    line(ws, 2, ["Monat: März 2026"])
    line(ws, 4, ["Rechnung", "vom", "Kunde", "Beschreibung", "Anz.", "Einzelpr.", "Gesamtpr.", "Anmerkung"], bold=True, fill="C6E0B4")
    F, place = {2: DAY, 6: NUM, 7: NUM}, {}
    for r, j in enumerate(rows, 5):
        qty = -j["qty"] if j["tag"] == "sign" else j["qty"]
        line(ws, r, [j["nr"], j["d"], j["shown"], j["text"], qty, e(j["price"]), f"=E{r}*F{r}", j["note"] or None], fmt=F)
        place.setdefault(j["tag"], []).append(r); j["row"] = r
    line(ws, r + 1, [None, None, None, "Summe", None, None, f"=SUM(G5:G{4 + last_in_sum})"], bold=True, fmt=F, top=True)
    place["sum"] = [r + 1]
    widths(ws, [13, 11.5, 35, 46, 7, 10.5, 12.5, 30]); ws.freeze_panes = "A5"
    wb.save(OUT / name); return place
old = [dict(j, count=False) for j in pb]
for j in old:
    if j["tag"] == "changed": j["qty"], j["net"] = 6, 6 * j["price"]
pos[FE] = paderborn(FE, old, len(old))
pos[FD] = paderborn(FD, pb + late, len(pb))
books[FD], books[FE] = pb + late, old

# ---------- Hildesheim (export of the accounting system) ----------
FF = "export_hildesheim_202603.csv"
hi = number(jobs("HI", 47, MAR) + [
    job(D(2026, 3, 12), LS, "Gutschrift zu 1800004288", -3, price("HI", SERV[1][0]), "", "minus"), job(D(2026, 3, 20), HQ, "Gutschrift zu 1800004301", -10, price("HI", SERV[2][0]), "", "minus"),
    job(D(2026, 3, 27), BST, "Gutschrift zu 1800004296", -1, price("HI", SERV[7][0]), "", "minus"),
    job(D(2026, 3, 23), HQ, "Prüfung Wandhydrant - Erlös steht NL Kassel zu", 17, price("HI", SERV[10][0]), "", "moved", unit="KS")], "18%08d", 4309)
with open(OUT / FF, "w", encoding="utf-8-sig", newline="") as f:
    w = csv.writer(f, delimiter=";"); w.writerow("BELNR;BLDAT;BLART;KUNNR;NAME1;SGTXT;MENGE;EPREIS;WRBTR;WAERS".split(";"))
    for r, j in enumerate(hi, 2):
        j["unit"], j["shown"] = j["unit"] or "HI", j["cust"][:20].strip()
        neg = "-" if j["net"] < 0 else ""
        w.writerow([j["nr"], j["d"].strftime("%d.%m.%Y"), "DG" if neg else "RV", 104200 + 7 * sorted(CUST["HI"]).index(j["cust"]), j["shown"], j["text"],
                    f'{abs(j["qty"])}{neg}', de(j["price"]), de(abs(j["net"])) + neg, "EUR"])
        j["row"] = r
        if j["tag"]: note_row(FF, j["tag"], r)
stamp(FF, "2026-04-02T07:31:00"); books[FF] = hi

# ---------- report of February ----------
FG = "Monatsbericht_Februar_2026.xlsx"
UNIT = {"BS": "Braunschweig", "CE": "Celle", "GÖ": "Göttingen", "HI": "Hildesheim", "KS": "Kassel", "MD": "Magdeburg", "PB": "Paderborn"}
feb = {(b, c): R.randint(38000, 940000) for b in UNIT for c in CUST[b] if b != "MD"}
for j in md:
    if j["d"].month == 2: feb["MD", j["cust"]] = feb.get(("MD", j["cust"]), 0) + j["net"]
feb_unit = {b: sum(v for (x, _), v in feb.items() if x == b) for b in UNIT}
feb_cust = {c: sum(v for (_, x), v in feb.items() if x == c) for c in sorted({c for _, c in feb}, key=str.lower)}
jan_unit = {b: md_sums[0] if b == "MD" else round(v * R.uniform(.86, 1.12)) for b, v in feb_unit.items()}
wb = Workbook(); ws = wb.active; ws.title = "Bericht"
line(ws, 1, ["Ohlendiek Brandschutz GmbH"], bold=True, size=14); line(ws, 2, ["Monatsbericht Februar 2026 – Umsatz netto in EUR"], bold=True)
line(ws, 4, ["Niederlassung", "Januar 2026", "Februar 2026", "Veränderung"], bold=True, fill="BDD7EE")
F = {2: NUM, 3: NUM, 4: "0.0%"}
for r, b in enumerate(UNIT, 5):
    line(ws, r, [f"NL {UNIT[b]}", e(jan_unit[b]), e(feb_unit[b]), f"=C{r}/B{r}-1"], fmt=F); note_row(FG, b, r)
line(ws, 12, ["Gesamt", "=SUM(B5:B11)", "=SUM(C5:C11)", "=C12/B12-1"], bold=True, fmt=F, top=True)
line(ws, 14, ["NL Celle wurde zum 28.02.2026 geschlossen."], size=10)
widths(ws, [30, 16, 16, 13])
ws = wb.create_sheet("Kunden"); line(ws, 1, ["Umsatz nach Kunden, Februar 2026 (netto, EUR)"], bold=True); line(ws, 3, ["Kunde", "Umsatz"], bold=True, fill="BDD7EE")
for r, (c, v) in enumerate(feb_cust.items(), 4): line(ws, r, [c, e(v)], fmt={2: NUM})
line(ws, r + 1, ["Gesamt", f"=SUM(B4:B{r})"], bold=True, fmt={2: NUM}, top=True); widths(ws, [40, 15])
wb.save(OUT / FG)

recalc([FA, FC, FD, FE, FG])
finish(FA, "Sabine Burmeister", "Sabine Burmeister", "2026-03-02T07:05:00", "2026-04-01T13:42:00")
finish(FB, "NL Kassel", "NL Kassel", "2026-03-03T09:20:00", "2026-04-02T15:08:00")
finish(FC, "Jörg Teichgräber", "Jörg Teichgräber", "2026-01-07T06:50:00", "2026-04-02T06:58:00")
finish(FE, "Büro Paderborn", "Büro Paderborn", "2026-03-31T14:10:00", "2026-04-01T09:12:00")
finish(FD, "Büro Paderborn", "Anke Dirksmeier", "2026-03-31T14:10:00", "2026-04-08T16:40:00")
finish(FG, "Controlling", "Controlling", "2026-03-04T10:00:00", "2026-03-06T11:27:00")

# ---------- key ----------
live = [j for f in books for j in books[f] if j["count"]]
units, parties, alias = {}, {}, {}
for j in live:
    u = UNIT[j["unit"]]; units[u] = units.get(u, 0) + j["net"]
    if j["net"]: parties[j["cust"]] = parties.get(j["cust"], 0) + j["net"]
for f in books:
    for j in books[f]:
        if j["shown"] != j["cust"]: alias.setdefault(j["cust"], set()).add(j["shown"])
def one(f, tag): return next(j for j in books[f] if j["tag"] == tag)
def amount(f, tag, k="net"): return sum(j[k] for j in books[f] if j["tag"] == tag)
P = []
def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    P.append(dict(id=f"p{len(P)+1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope, effect_on_total=e(effect),
                  changes=changes, needs_human=human, what=what))
A, B, C, DD = pos[FA], pos[FB], pos[FC], pos[FD]
plant("old_version", FE, "Umsatzliste", [], [], "file", sum(j["net"] for j in old), "total", True,
      "Older copy of the Paderborn list: although it is called final it was saved on 1 April, the other one on 8 April with three more invoices and one corrected quantity; only the later one counts.")
plant("total_row", FA, "März 2026", A["total"], [f"G{x}" for x in A["total"]], "rows", sum(bs_total), "total", False,
      "A carried-forward line (Übertrag) in the middle of the list and the sum at the end are totals, not invoices.")
plant("duplicate", FA, "März 2026", A["dup"], [f"G{x}" for x in A["dup"]], "rows", one(FA, "dup")["net"], "total", False,
      f"Invoice {first['nr']} is entered twice, the second time with the customer name turned round.")
plant("typo_amount", FA, "März 2026", A["typo"], [f"G{A['typo'][0]}"], "rows", 1123200 - one(FA, "typo")["net"], "total", False,
      "The net amount was typed by hand and has one digit too many: 18 x 62.40 is 1,123.20 and not 11,232.00.")
ks_live = [j for j in ks if j["count"]]; hi_minus = one(FF, "minus")["net"]
plant("gross_net", FB, "Tabelle1", [4], ["E4"], "column", sum(j["gross"] - j["net"] for j in ks_live), "total", False,
      "All amounts of Kassel include 19 % VAT (said only in the line under the title); every other list is net.")
plant("number_format", FB, "Tabelle1", B["text"], [f"E{x}" for x in B["text"]], "rows", -amount(FB, "text"), "total", False,
      "Three amounts are text ('1.785,-', '952,00 €', '2.261,00') and would be skipped by a normal sum.")
plant("cancelled", FB, "Tabelle1", B["off"], [f"E{B['off'][0]}", f"F{B['off'][0]}"], "rows", amount(FB, "off"), "total", False,
      "The remark says the order fell through and the invoice was withdrawn, so the row does not count.")
plant("duplicate", FB, "Tabelle1", B["cross"], [f"A{B['cross'][0]}", f"E{B['cross'][0]}"], "rows", amount(FB, "cross"), "total", False,
      f"Invoice {cross['nr']} of Braunschweig ({FA}, row {A['cross'][0]}) is listed in Kassel as well, there with VAT and the remark that it runs through Braunschweig.")
plant("date_format", FB, "Tabelle1", B["year"], [f"B{B['year'][0]}"], "rows", -amount(FB, "year"), "total", True,
      "The year is mistyped (2025 instead of 2026) between two invoices of 2026; the invoice belongs to March 2026.")
plant("other_month", FC, "RA 2026", C["old"], [], "rows", amount(FC, "old"), "total", False,
      "The book runs since January: the folded-away rows are invoices of January and February.")
plant("total_row", FC, "RA 2026", C["total"], [f"F{x}" for x in C["total"]], "rows", 2 * sum(md_sums), "total", False,
      "Monthly sums stand between the invoices; the one for March has no label, and a cumulated total follows below it.")
plant("other_month", FC, "RA 2026", C["april"], [f"B{C['april'][0]}"], "rows", amount(FC, "april"), "total", True,
      "Invoice dated 1 April for work done in March: the invoice date decides, so it belongs to April.")
plant("broken_cell", FC, "RA 2026", C["open"], [f"F{C['open'][0]}"], "rows", 0, "nothing", True,
      "The amount is empty because the measurements are missing; nobody knows it yet, so the row counts as zero and is named as open.")
plant("checksum", FD, "Umsatzliste", DD["sum"], [f"G{DD['sum'][0]}"], "rows", 0, "nothing", False,
      "The printed sum does not include the last three rows, which were added later; the rows are right.")
plant("sign", FD, "Umsatzliste", DD["sign"], [f"E{DD['sign'][0]}", f"G{DD['sign'][0]}"], "rows", -2 * amount(FD, "sign"), "total", False,
      "A credit note (Gutschrift) is entered as a positive amount; it must be subtracted.")
plant("number_format", FF, None, pos[FF]["minus"], [], "rows", -amount(FF, "minus"), "total", False,
      f"The export writes the minus sign behind the number ({de(-hi_minus)}-); these are credit notes.")
plant("text_note", FF, None, pos[FF]["moved"], [], "rows", 0, "split", False,
      "The booking text says that this revenue belongs to the Kassel branch, so it moves from Hildesheim to Kassel.")
plant("name_variant", FB, "Tabelle1", B["kowall"], [f"C{x}" for x in B["kowall"]], "rows", 0, "split", True,
      "Kassel writes KOW, the in-house short name of Klinikum Oberwesertal gGmbH.")
plant("name_variant", FF, None, [1], [], "column", 0, "split", False,
      "The export cuts customer names after 20 characters.")
plant("missing_file", FG, "Bericht", pos[FG]["GÖ"], [], "file", 0, "nothing", True,
      "Göttingen is in the February report but has sent no list for March; the comparison must leave it out on both sides.")
def rows_of(f, *names): return sorted(j["row"] for j in books[f] if j["cust"] in names)
T = [(FA, "März 2026", A["t01"], "Two invoices of the same day, customer, service and amount, but for two different buildings and with two numbers: both count."),
     (FA, "März 2026", A["t02"], "By far the largest invoice, but quantity times price fits and the remark explains it: a real big order."),
     (FD, "Umsatzliste", rows_of(FD, HS, HB), "Spedition Harkenrath and Harkenrath Baustoffe are two different companies and must not be merged."),
     (FA, "März 2026", A["t04"], "A credit note that is correctly negative."),
     (FB, "Tabelle1", B["t05"], "Only the payment reminder was cancelled (Mahnung storniert); the invoice counts."),
     (FD, "Umsatzliste", rows_of(FD, GB), "Gesamtschule Birkental is a customer (a school), not a total line."),
     (FC, "RA 2026", C["t07"], "Contract for April to June, invoiced in advance on 31 March: the invoice date decides, so it counts in March."),
     (FG, "Bericht", pos[FG]["CE"], "Celle has no March file because the branch was closed at the end of February; it is not missing.")]
have = [b for b in UNIT if UNIT[b] in units]
key = dict(month="2026-03", measure="revenue", currency="EUR", party_type="customer", total=e(sum(units.values())),
           units={u: e(units[u]) for u in sorted(units)}, parties={p: e(parties[p]) for p in sorted(parties)},
           aliases={c: sorted(alias[c]) for c in sorted(alias)},
           unit_aliases={UNIT[b]: [f"NL {UNIT[b]}"] + ([f"Niederlassung {UNIT[b]}", "BS"] if b == "BS" else []) for b in UNIT},
           expected_units=[UNIT[b] for b in UNIT if b != "CE"], missing_units=["Göttingen"],
           previous=dict(month="2026-02", total=e(sum(feb_unit.values())), units={UNIT[b]: e(feb_unit[b]) for b in UNIT},
                         like_for_like_total=e(sum(feb_unit[b] for b in have))),
           rates={}, planted=P, traps=[dict(id=f"t{i:02d}", file=f, sheet=s, rows=r, what=w) for i, (f, s, r, w) in enumerate(T, 1)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("set-13 written:", len(P), "planted,", len(T), "traps, total", key["total"])
