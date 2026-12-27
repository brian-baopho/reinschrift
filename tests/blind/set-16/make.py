#!/usr/bin/env python3
"""Creates files/ and key.json of set-16. Deterministic: same seed, same files. Needs openpyxl and LibreOffice."""
import csv, datetime as dt, io, json, os, random, subprocess, tempfile, zipfile
from decimal import ROUND_HALF_UP, Decimal as D
from pathlib import Path
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
rnd = random.Random(1610)
CHF, VAT = D("1.0738"), D("1.19")

# ---------------------------------------------------------------- helpers
CORE = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
        'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:dcmitype="http://purl.org/dc/dcmitype/" '
        'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:creator>{}</dc:creator><cp:lastModifiedBy>{}</cp:lastModifiedBy>'
        '<dcterms:created xsi:type="dcterms:W3CDTF">{}Z</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">{}Z</dcterms:modified></cp:coreProperties>')
APP = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
       '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')


def cent(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def convert(x, factor):
    """x * factor in cents. Stops if the result would depend on the way of rounding."""
    y = x * factor
    assert abs(y * 100 % 1 - D("0.5")) > D("0.00001") or y == cent(y), (x, factor)
    return cent(y)


def de(x):
    return f"{x:,.2f}".translate(str.maketrans(",.", ".,"))


def finish(books):
    """Saves workbooks; those with formulas go through LibreOffice so that calculated values are stored; then sets the properties."""
    with tempfile.TemporaryDirectory() as t:
        t = Path(t)
        (t / "out").mkdir()
        for i, b in enumerate(books):
            b[0].save(t / f"{i}.xlsx")
        calc = [str(t / f"{i}.xlsx") for i, b in enumerate(books)
                if any(c.data_type == "f" for ws in b[0] for row in ws.iter_rows() for c in row)]
        subprocess.run(["soffice", "-env:UserInstallation=file:///tmp/lo-blind6", "--headless", "--convert-to", "xlsx",
                        "--outdir", str(t / "out"), *calc], check=True, capture_output=True)
        for i, (_, name, author, last, created, modified) in enumerate(books):
            src = t / "out" / f"{i}.xlsx" if str(t / f"{i}.xlsx") in calc else t / f"{i}.xlsx"
            with zipfile.ZipFile(src) as zi, zipfile.ZipFile(OUT / name, "w") as zo:
                for n in zi.namelist():
                    data = zi.read(n)
                    if n == "docProps/core.xml":
                        data = CORE.format(escape(author), escape(last), created.isoformat(), modified.isoformat()).encode()
                    elif n == "docProps/app.xml":
                        data = APP.encode()
                    zo.writestr(zipfile.ZipInfo(n, modified.timetuple()[:6]), data, zipfile.ZIP_DEFLATED)
            touch(name, modified)


def touch(name, when):
    s = when.replace(tzinfo=dt.timezone.utc).timestamp()
    os.utime(OUT / name, (s, s))


def table(ws, row, labels, widths, fill=None, color="000000", font="Calibri", size=11):
    for c, (label, w) in enumerate(zip(labels, widths), 1):
        x = ws.cell(row, c, label)
        x.font = Font(name=font, size=size, bold=True, color=color)
        x.border = Border(bottom=Side(style="thin"))
        x.alignment = Alignment(vertical="center", wrap_text=True)
        if fill:
            x.fill = PatternFill("solid", fgColor=fill)
        ws.column_dimensions[x.column_letter].width = w


units, parties, aliases, planted, traps = {}, {}, {}, [], []


def seen(canon, shown):
    if shown != canon:
        aliases.setdefault(canon, set()).add(shown)


def book(unit, canon, amount, shown):
    units[unit] = units.get(unit, D(0)) + amount
    parties[canon] = parties.get(canon, D(0)) + amount
    seen(canon, shown)


def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    planted.append(dict(id="", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                        effect_on_total=float(effect), changes=changes, needs_human=human, what=what))


def trap(file, sheet, rows, what):
    traps.append(dict(id="", file=file, sheet=sheet, rows=rows, what=what))


# ---------------------------------------------------------------- names, jobs, dates
HOLT, PERS, KLIN = "Bäckerei Holtgrewe GmbH", "Kühllogistik Perschau GmbH & Co. KG", "Klinikum Wiesengrund gGmbH"
TESS, MARQ, LIND = "Frischemarkt Tessmann e. K.", "Tiefkühlkost Marquering GmbH", "Pharmagroßhandel Lindtholz AG"
DATA, MOLK, DRUCK = "Rechenzentrum Nordhang GmbH", "Molkerei Oberried eG", "Druckhaus Pellmann GmbH"
RHEIN, SCHOOL = "Klinik Rheinhalde AG", "Gesamtschule am Eichgrund"
GOE = [HOLT, HOLT, PERS, KLIN, KLIN, "Hotel Drei Linden", "Hotel Drei Linden", TESS, MOLK, "Gärtnerei Sollhof", DRUCK, DATA,
       "Seniorenresidenz Ulmenhof", "Fleischerei Aldenrath"]
HAL = [LIND, PERS, PERS, HOLT, "Getränke Rautland GmbH", "Kantinenservice Walbrodt GmbH", "Eissporthalle am Ring Betriebs-GmbH",
       "Konditorei Sandmeier", "Autohaus Grevenkamp", "Großfleischerei Dornhagen GmbH", KLIN, "Fruchthof Merten GmbH"]
KNE = ["Obstlager Reichenhalde eG", "Weingut Hagenbucher", "Seehotel Kranich", MARQ, "Campingpark Hörnlesicht", "Fischerei Gebr. Stader"]
KNC = ["Käserei Tobelmatt AG", "Confiserie Brändliger AG", "Hotel Alpsteinblick AG", RHEIN, "Kühlhaus Thurfeld AG"]
PAS = ["Brauerei Zwieslinger KG", "Metzgerei Ostermair", "Metzgerei Obermair", "Landgasthof Drei Linden", "Kühlhaus Innstadt GmbH", MARQ,
       "Rehaklinik Sonnleiten GmbH", "Dorfladen Rothenau eG"]
PAT = ["Fleischwaren Haslacher GmbH", "Hotel Innbrücke GmbH"]
SIE = [PERS, PERS, HOLT, SCHOOL, "Blumengroßhandel Süßmilch GmbH", "Metallguss Weidenkamp GmbH", TESS, "Hotel Rothaarblick",
       "Seniorenzentrum Lahnhof GmbH", "Großküche Breitenbach GmbH & Co. KG", "Medizinlabor Fennhoff MVZ GmbH"]
BHV = ["Fischhandel Thomsen & Kröger", "Kühlhaus Lunedeich GmbH", "Schiffsausrüstung Behrmann GmbH", "Hotel Weserlicht", "Krabbenkontor Tadsen"]
SHORT = {PERS: "KL Perschau", HOLT: "Holtgrewe Backwaren"}                       # how Halle writes them
JOBS = {"Wartung Kühlzellen": (2, 6, 18, 140, 14), "Wartung Klimaanlage": (2, 8, 15, 160, 12), "Störung Kühltheke": (1.5, 5, 35, 420, 12),
        "Störung TK-Zelle": (2, 6, 60, 680, 9), "Austausch Verdichter": (7, 14, 980, 4200, 7), "Leckageprüfung": (1.5, 4, 12, 95, 9),
        "Montage Splitgerät": (9, 22, 1350, 5200, 6), "Tausch Verdampferlüfter": (2, 5, 180, 760, 8), "Reinigung Verflüssiger": (2, 4.5, 10, 60, 7),
        "Umbau Kühlraum": (24, 70, 2800, 12500, 2), "Dichtung Kühlraumtür": (1, 3, 85, 310, 6)}


def day(d, m=10):
    return dt.date(2025, m, d)


def days(*free):
    return [day(d) for d in range(1, 32) if day(d).weekday() < 5 and d not in (3, *free)]


used = set()


def job(date, cust, what, hours, rate, material, note=""):
    r = dict(date=date, cust=cust, job=what, h=D(str(hours)), rate=D(rate), mat=cent(material), note=note, no=None)
    r["net"] = r["h"] * r["rate"] + r["mat"]
    assert r["net"] == cent(r["net"])
    used.add((cust, r["net"]))
    return r


def ordinary(n, dates, pool, rate, notes, share):
    out, first = [], list(dict.fromkeys(pool)) if n >= len(pool) else []        # every customer at least once
    while len(out) < n:
        what = rnd.choices(list(JOBS), [v[4] for v in JOBS.values()])[0]
        a, b, c, d, _ = JOBS[what]
        h, m, cust = D(rnd.randint(int(a * 4), int(b * 4))) / 4, cent(rnd.uniform(c, d)), first[len(out)] if len(out) < len(first) else rnd.choice(pool)
        if (cust, h * rate + m) not in used:
            out.append(job(rnd.choice(dates), cust, what, h, rate, m, rnd.choice(notes) if rnd.random() < share else ""))
    return out


def number(rows, start, fmt):
    rows.sort(key=lambda r: r["date"])
    for r in rows:
        r["no"], start = fmt.format(start), start + rnd.choice([1, 1, 1, 2, 3])


# ---------------------------------------------------------------- Göttingen: hours x rate + material, weekly sums without a label
def goettingen():
    name, tab, unit = "Umsatzliste GÖ Oktober 2025.xlsx", "Okt 25", "Göttingen"
    rows = ordinary(41, days(31), GOE, D(78), ["Wartungsvertrag", "Monteur Falk", "Monteur Seidler", "per E-Mail verschickt", "Ersatzteil war auf Lager",
                                               "Zahlungsziel 14 Tage vereinbart", "Ansprechpartner Hr. Vogt", "Kältemittel R-449A"], .4)
    twins = [job(day(14), HOLT, "Wartung Kühltheke", 2.5, 78, "34.60", n) for n in ("Filiale Weststadt", "Filiale Am Markt")]
    big = job(day(22), PERS, "Neuanlage Tiefkühlhaus", 412, 78, "148650.00", "Abnahme am 21.10. erfolgt")
    broken = job(day(28), MOLK, "Austausch Verdichter", 11.5, 78, "2384.90")
    void = job(day(16), DRUCK, "Montage Splitgerät", 14, 78, "2960.00", "Kunde hat Auftrag zurückgezogen, RE hinfällig")
    later = job(day(29), DATA, "Umbau Serverraumkühlung", 60, 78, "9800.00", "Abschlag 1 – Umsatz erst mit Schlussrechnung im November")
    shared = job(day(9), KLIN, "Notdienst Kälteanlage Labor", 6, 117, "318.40", "Notdienst, Kollege aus Halle war vor Ort")
    rows += [*twins, big, broken, void, later, shared]
    number(rows, 1143, "GÖ-25-{}")
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"] = "Harmsdorf Kälte- und Klimatechnik GmbH – Niederlassung Göttingen"
    ws["A2"] = "Ausgangsrechnungen Oktober 2025 (netto, EUR)"
    ws.merge_cells("A1:I1")
    ws["A1"].font, ws["A2"].font = Font(bold=True, size=14), Font(italic=True, size=11)
    table(ws, 4, ["Rechnungs-Nr.", "Datum", "Kunde", "Auftrag", "Std.", "Satz €", "Material €", "Netto €", "Bemerkung"],
          [14, 12, 38, 30, 8, 9, 13, 14, 52], "1F4E78", "FFFFFF")
    ws.freeze_panes = "A5"
    r, start, sums, good = 5, 5, [], D(0)
    for i, x in enumerate(rows):
        x["row"] = r
        ws.append([x["no"], x["date"], x["cust"], x["job"], float(x["h"]), float(x["rate"]), float(x["mat"]),
                   f"=E{r}*F{r}+" + ("#REF!" if x is broken else f"G{r}"), x["note"] or None])
        ws.cell(r, 2).number_format = "DD.MM.YYYY"
        for c in (6, 7, 8):
            ws.cell(r, c).number_format = "#,##0.00"
        seen(x["cust"], x["cust"])
        if x is not void and x is not later:
            book(unit, x["cust"], x["net"], x["cust"])
        r += 1
        if i + 1 == len(rows) or rows[i + 1]["date"].isocalendar()[1] != x["date"].isocalendar()[1]:   # weekly sum, no label
            c = ws.cell(r, 8, f"=SUM(H{start}:H{r - 1})")
            c.font, c.border, c.number_format = Font(bold=True), Border(top=Side(style="thin")), "#,##0.00"
            week = [y for y in rows if start <= y.get("row", 0) < r]
            if broken not in week:
                good += sum(y["net"] for y in week)
            sums.append(r)
            r, start = r + 1, r + 1
    r += 1
    ws.cell(r, 7, "Gesamt").font = Font(bold=True)
    c = ws.cell(r, 8, "=" + "+".join(f"H{s}" for s in sums))
    c.font, c.border, c.number_format = Font(bold=True), Border(top=Side(style="thin"), bottom=Side(style="double")), "#,##0.00"
    sums.append(r)
    ws.cell(r + 2, 1, "Stand 03.11.2025, Brockmeier").font = Font(italic=True, size=9)
    plant("total_row", name, tab, sums, [f"H{s}" for s in sums], "rows", good, "total", False,
          "After every calendar week there is a sum without any label, and a grand total at the end; the last weekly sum and the grand total show #REF!, the other four would be added on top of the invoices.")
    plant("broken_cell", name, tab, [broken["row"]], [f"H{broken['row']}"], "rows", -broken["net"], "total", False,
          f"The net amount of {broken['no']} shows #REF!; hours 11.5 x rate 78.00 + material 2,384.90 give {broken['net']:,.2f}.")
    plant("cancelled", name, tab, [void["row"]], [f"H{void['row']}", f"I{void['row']}"], "rows", void["net"], "total", False,
          f"The remark on {void['no']} says that the customer withdrew the order and the invoice is void, so it must not count.")
    plant("text_note", name, tab, [later["row"]], [f"H{later['row']}", f"I{later['row']}"], "rows", later["net"], "total", False,
          f"{later['no']} is a down payment; the remark says that the revenue counts only with the final invoice in November.")
    trap(name, tab, [t["row"] for t in twins], "Same customer, same day, same amount, but two shops of the bakery with two invoice numbers; both count.")
    trap(name, tab, [big["row"]], "By far the largest invoice, but hours x rate + material fits and it is a new cold store; it counts in full.")
    return (wb, name, "S. Brockmeier", "S. Brockmeier", dt.datetime(2025, 10, 1, 7, 40), dt.datetime(2025, 11, 3, 8, 52)), shared


# ---------------------------------------------------------------- Halle: valid list and an older state that is called "final"
def halle(shared):
    unit, tab = "Halle", "RA-Buch"
    name, old = "Halle Rechnungsausgang 10-25.xlsx", "Halle Rechnungsausgang 10-25_final.xlsx"
    notes = ["Wartungsvertrag", "Bestellung per Mail", "Schlüssel beim Pförtner", "Bestell-Nr. 4500873", "Rückfrage Hr. Lorenz erledigt"]
    rows = ordinary(35, [d for d in days(31) if d.day <= 28], HAL, D(74), notes, .25) + ordinary(5, [day(29), day(30)], HAL, D(74), notes, .1)
    credit = dict(date=day(20), cust="Getränke Rautland GmbH", job="Gutschrift", net=D("-286.50"), note="Gutschrift zu HAL/25/0398 aus September, Material zurück", no=None)
    mail = dict(date=day(28), cust=LIND, job="Leckageprüfung Kühllager", net=D("1862.40"), note="", no=None)
    rows += [credit, mail, job(day(14), "Getränke Rautland GmbH", "Montage Splitgerät", 11, 74, "1890.00")]
    number(rows, 421, "HAL/25/{:04d}")
    double = dict(shared, note="Einsatz für NL Göttingen, dort berechnet", job="Notdienst Labor")
    kv = [dict(date=d, cust=c, job="Kostenvoranschlag " + j, net=D(n), note="KV, noch kein Auftrag", no=k) for d, c, j, n, k in (
        (day(13), "Großfleischerei Dornhagen GmbH", "Umbau Kühlraum", "8940.00", "KV-061"), (day(13), "Eissporthalle am Ring Betriebs-GmbH", "Verdichter", "12780.00", "KV-062"),
        (day(21), "Autohaus Grevenkamp", "Klimagerät Büro", "2315.00", "KV-064"))]
    listed = []
    for x in sorted(rows + [double], key=lambda r: r["date"]):
        listed.append(x)
    for k in kv:
        listed.insert(next(i for i, x in enumerate(listed) if x["date"] > k["date"]), k)
    fixed = rnd.sample([x for x in rows if x["date"].day <= 22 and x["net"] > 300 and x is not credit], 2)   # amounts corrected later
    before = {fixed[0]["no"]: fixed[0]["net"] + 90, fixed[1]["no"]: fixed[1]["net"] - D("120.00")}

    def write(items, stand, amounts):
        wb = Workbook()
        ws = wb.active
        ws.title = tab
        ws["A1"], ws["A2"] = "NL Halle (Saale) – Rechnungsausgangsbuch Oktober 2025", f"Stand: {stand}"
        ws["A1"].font, ws["A2"].font = Font(name="Arial", bold=True, size=12), Font(name="Arial", size=10)
        table(ws, 4, ["lfd. Nr.", "Rg-Nr.", "Rg-Datum", "Auftraggeber", "Leistung", "Betrag netto", "Hinweis"], [8, 14, 12, 40, 38, 16, 56], "D9D9D9", font="Arial", size=10)
        for i, x in enumerate(items, 1):
            r = 4 + i
            shown = SHORT.get(x["cust"], x["cust"])
            late = x["date"].day >= 29
            amount = "s. E-Mail" if x is mail else float(amounts.get(x["no"], x["net"]))
            ws.append([i, x["no"], (x["date"] - dt.date(1899, 12, 30)).days if late else x["date"], shown, x["job"], amount, x["note"] or None])
            for c in range(1, 8):
                ws.cell(r, c).font = Font(name="Arial", size=10)
            ws.cell(r, 3).number_format = "General" if late else "DD.MM.YYYY"
            ws.cell(r, 6).number_format = '#,##0.00" €"'
            ws.row_dimensions[r].hidden = x in kv
            seen(x["cust"], shown)
        ws.auto_filter.ref = f"A4:G{4 + len(items)}"
        ws.freeze_panes = "A5"
        return wb

    for i, x in enumerate(listed):
        x["row"] = 5 + i
    for x in rows:
        book(unit, x["cust"], x["net"], SHORT.get(x["cust"], x["cust"]))
    aged = [x for x in listed if x["date"].day <= 24 and x is not double and x not in kv]
    plant("old_version", old, None, [], [], "file", sum(before.get(x["no"], x["net"]) for x in aged), "total", False,
          f"In spite of its name '_final' this is the older state of the Halle list (Stand 27.10.2025, saved earlier, {len(aged)} rows); the other file (Stand 05.11.2025) contains all of them, two of them corrected, and more.")
    plant("duplicate", name, tab, [double["row"]], [f"B{double['row']}", f"F{double['row']}"], "rows", double["net"], "total", False,
          f"Invoice {double['no']} is already in the Göttingen list (row {shared['row']}) and the note says it was billed there; it counts once, in Göttingen.")
    plant("hidden", name, tab, [k["row"] for k in kv], [f"F{k['row']}" for k in kv], "rows", sum(k["net"] for k in kv), "total", False,
          "Three hidden rows are cost estimates (Kostenvoranschlag, KV) without an order; they are not invoices and must not count.")
    plant("broken_cell", name, tab, [mail["row"]], [f"F{mail['row']}"], "rows", -mail["net"], "total", True,
          f"The amount of {mail['no']} is missing, the cell says 's. E-Mail' (see e-mail); the person in charge knows it: 1,862.40.")
    late = [x for x in listed if x["date"].day >= 29]
    plant("date_format", name, tab, [x["row"] for x in late], [f"C{x['row']}" for x in late], "rows", -sum(x["net"] for x in late), "total", False,
          "The dates of the last rows are shown as Excel serial numbers (45959 = 29.10.2025, 45960 = 30.10.2025); the rows would be lost if the numbers are not recognised as October dates.")
    short = [x["row"] for x in listed if x["cust"] in SHORT]
    plant("name_variant", name, tab, short, [f"D{r}" for r in short], "rows", 0, "split", True,
          "Halle writes 'KL Perschau' for Kühllogistik Perschau GmbH & Co. KG and 'Holtgrewe Backwaren' for Bäckerei Holtgrewe GmbH.")
    trap(name, tab, [credit["row"]], "A real credit note with the right sign (negative) for an invoice from September; it reduces the revenue of October.")
    return [(write(listed, "05.11.2025", {}), name, "Torsten Wieland", "Torsten Wieland", dt.datetime(2025, 10, 2, 6, 58), dt.datetime(2025, 11, 5, 9, 18)),
            (write(aged, "27.10.2025", before), old, "Torsten Wieland", "Torsten Wieland", dt.datetime(2025, 10, 2, 6, 58), dt.datetime(2025, 10, 27, 15, 47))]


# ---------------------------------------------------------------- Konstanz: euros and francs, text dates
def konstanz():
    name, tab, unit = "KN_Umsatz_Okt.xlsx", "Tabelle1", "Konstanz"
    notes = ["Anfahrt inkl.", "Kunde zahlt bar", "Termin war verschoben", "Wartungsvertrag", "Rechnung an Zentrale geschickt"]
    town = dict(zip(KNE + KNC, ["Reichenau", "Meersburg", "Konstanz", "Singen", "Allensbach", "Radolfzell", "Weinfelden", "Frauenfeld", "Arbon", "Kreuzlingen", "Amriswil"]))
    rows = ordinary(22, days(), KNE, D(84), notes, .25) + ordinary(12, days(), KNC, D(118), ["Zollpapiere liegen bei", "Wartungsvertrag"], .3)
    for x in rows:
        x["cur"] = "CHF" if x["cust"] in KNC else "EUR"
    euro = dict(job(day(17), RHEIN, "Wartung Kühlzellen", 5, 84, "96.40", "auf Wunsch der Klinik in Euro berechnet"), cur="EUR")
    typo = dict(job(day(23), "Seehotel Kranich", "Störung TK-Zelle", 6.5, 84, "296.40", "2 Einsätze"), cur="EUR")
    kept = dict(job(day(8), "Weingut Hagenbucher", "Montage Splitgerät", 12, 84, "2140.80", "Storno vom 13.10. war ein Versehen, Rechnung gilt"), cur="EUR")
    rows += [euro, typo, kept]
    number(rows, 687, "KN {}/25")
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"] = "Umsatz NL Konstanz Oktober 2025"
    ws["A1"].font = Font(name="Verdana", bold=True, size=11)
    table(ws, 3, ["Rechnung", "Datum", "Kunde", "Ort", "Leistung", "Std.", "Satz", "Material", "Betrag netto", "Währung", "Bemerkung"],
          [12, 11, 32, 14, 27, 7, 9, 13, 15, 10, 48], font="Verdana", size=9)
    franc = []
    for i, x in enumerate(rows):
        r = x["row"] = 4 + i
        swiss = lambda v: f"{v:,.2f}".replace(",", "'")
        fr = x["cur"] == "CHF"
        shown = x["net"] * 10 if x is typo else x["net"]
        ws.append([x["no"], x["date"].strftime("%d.%m.%y"), x["cust"], town[x["cust"]], x["job"], float(x["h"]), float(x["rate"]),
                   swiss(x["mat"]) if fr else float(x["mat"]), swiss(x["net"]) if fr else float(shown), x["cur"], x["note"] or None])
        for c in range(1, 12):
            ws.cell(r, c).font = Font(name="Verdana", size=9)
        for c in (7, 8, 9):
            ws.cell(r, c).number_format = "#,##0.00"
            if fr and c > 7:
                ws.cell(r, c).alignment = Alignment(horizontal="right")
        x["eur"] = convert(x["net"], CHF) if fr else x["net"]
        franc += [x] if fr else []
        book(unit, x["cust"], x["eur"], x["cust"])
    end = 4 + len(rows) + 1
    ws.cell(end, 1, "CHF: Plankurs 2025 = 1,05").font = Font(name="Verdana", size=8, italic=True)
    ws.cell(end + 1, 1, "Satz Schweiz 118 CHF/Std.").font = Font(name="Verdana", size=8, italic=True)
    fr, net = [x["row"] for x in franc], sum(x["net"] for x in franc)
    plant("currency", name, tab, fr, [f"J{r}" for r in fr], "rows", net - sum(x["eur"] for x in franc), "total", True,
          "These invoices are in Swiss francs; the rate of the month (1 CHF = 1.0738 EUR) is only known to the person in charge, the plan rate 1.05 below the table is not the one to use.")
    plant("number_format", name, tab, fr, [f"I{r}" for r in fr], "rows", -sum(x["eur"] for x in franc), "total", False,
          "The franc amounts are text in Swiss style (1'284.60); a program that cannot read them loses these rows.")
    plant("typo_amount", name, tab, [typo["row"]], [f"I{typo['row']}"], "rows", typo["net"] * 9, "total", False,
          f"The decimal point of {typo['no']} slipped: 6.5 h x 84.00 + 296.40 = 842.40, but 8,424.00 was typed.")
    trap(name, tab, [euro["row"]], "A Swiss customer that was billed in euros as the currency column says; it must not be converted.")
    trap(name, tab, [kept["row"]], "The remark contains the word 'Storno' but says that the cancellation was a mistake and the invoice is valid; it counts.")
    return wb, name, "Carla Egger", "Carla Egger", dt.datetime(2025, 9, 30, 14, 5), dt.datetime(2025, 11, 4, 16, 21)


# ---------------------------------------------------------------- Passau: amounts with VAT, customers in Austria without
def passau():
    name, tab, unit = "Rechnungen Passau Oktober.xlsx", "Rechnungen", "Passau"
    notes = ["Termin mit Hausmeister", "Notdienst", "Lieferschein fehlt noch", "Stammkunde"]
    rows = ordinary(26, days(), PAS, D(76), notes, .25) + ordinary(7, days(), PAT, D(76), [""], 0)
    for d, m, c, h, mat in ((30, 9, "Kühlhaus Innstadt GmbH", 8, "644.20"), (3, 11, "Brauerei Zwieslinger KG", 4.5, "212.75")):
        rows.append(job(day(d, m), c, "Störung Kälteanlage", h, 76, mat))
    outside = rows[-2:]
    number(rows, 913, "2025-{:04d}")
    wb = Workbook()
    ws = wb.active
    ws.title = tab
    ws["A1"] = "Rechnungen NL Passau, Oktober 2025"
    ws.merge_cells("A1:I1")
    ws["A1"].font = Font(bold=True, size=13, color="375623")
    table(ws, 3, ["Nr.", "vom", "Kunde", "Ort", "Leistung", "USt", "Rechnungsbetrag", "bezahlt am", "Anmerkung"], [12, 12, 32, 16, 28, 8, 18, 12, 26], "E2EFDA")
    town = dict(zip(PAS + PAT, ["Freyung", "Passau", "Hauzenberg", "Vilshofen", "Passau", "Pocking", "Bad Füssing", "Rothenau", "Schärding (AT)", "Ried (AT)"]))
    vat = D(0)
    for i, x in enumerate(rows):
        r = x["row"] = 4 + i
        at = x["cust"] in PAT
        gross = x["net"] if at else cent(x["net"] * VAT)
        assert at or convert(gross, 1 / VAT) == x["net"]
        paid = x["date"] + dt.timedelta(rnd.randint(8, 24))
        paid += dt.timedelta(max(0, 7 - paid.weekday()) if paid.weekday() > 4 else 0)
        ws.append([x["no"], x["date"], x["cust"], town[x["cust"]], x["job"], 0 if at else 19, float(gross),
                   paid if paid <= day(5, 11) else None, x["note"] or None])
        for c, f in ((2, "DD.MM.YYYY"), (6, '0" %"'), (7, "#,##0.00"), (8, "DD.MM.YYYY")):
            ws.cell(r, c).number_format = f
        if x not in outside:
            vat += gross - x["net"]
            book(unit, x["cust"], x["net"], x["cust"])
    end = 4 + len(rows) + 1
    ws.cell(end, 1, "Rechnungsbeträge sind brutto, also inkl. USt.")
    ws.cell(end + 1, 1, "Kunden in Österreich: Reverse Charge, Rechnung ohne USt.")
    plant("gross_net", name, tab, [], ["G3"], "column", vat, "total", False,
          "The amounts include 19 % VAT (note below the table); the VAT has to be taken out, except for the customers in Austria whose VAT column says 0 %.")
    plant("other_month", name, tab, [x["row"] for x in outside], [f"B{x['row']}" for x in outside], "rows", sum(x["net"] for x in outside), "total", False,
          "The first row is dated 30.09.2025 and the last one 03.11.2025; both do not belong to October.")
    twin = [x["row"] for x in rows if x["cust"].startswith("Metzgerei O")]
    trap(name, tab, twin, "Metzgerei Ostermair and Metzgerei Obermair are two different butchers (two towns, both in the September report); they must not be merged.")
    trap(name, tab, [x["row"] for x in rows if "Drei Linden" in x["cust"]], "Landgasthof Drei Linden is not the Hotel Drei Linden from the Göttingen list; both are separate customers in the September report.")
    return wb, name, "Johannes Pillmeier", "Johannes Pillmeier", dt.datetime(2025, 10, 6, 9, 11), dt.datetime(2025, 11, 5, 11, 36)


# ---------------------------------------------------------------- Siegen: CSV export of the invoicing program, no umlauts
def siegen():
    name, unit = "SI_Fakturaexport_202510.csv", "Siegen"
    plain = lambda s: s.translate(str.maketrans({"ä": "ae", "ö": "oe", "ü": "ue", "Ä": "Ae", "Ö": "Oe", "Ü": "Ue", "ß": "ss", "–": "-"})).replace("e. K.", "e.K.")
    rows = ordinary(52, days(), SIE, D(72), ["Wartungsvertrag", "Notdienst", "Techniker 07", "Techniker 11", "Bestellnr. liegt vor", "Rechnung per Post"], .3)
    away = job(day(15), KLIN, "Störung Klimaanlage OP 2", 7.5, 72, "214.30", "Einsatz fuer NL Goettingen (Urlaubsvertretung), Umsatz bitte dort zaehlen")
    credits = [dict(job(day(d), c, "Gutschrift", 0, 72, n, t), back=True) for d, c, n, t in (
        (7, "Metallguss Weidenkamp GmbH", "284.60", "Gutschrift zu 25100362, Material zurueck"), (21, "Großküche Breitenbach GmbH & Co. KG", "1140.50", "Gutschrift zu 25100389, Preis falsch"),
        (27, "Hotel Rothaarblick", "96.80", "Gutschrift Kulanz"))]
    rows += [away, *credits]
    number(rows, 25100405, "{}")
    twice = [x for x in rows if x["cust"] == "Medizinlabor Fennhoff MVZ GmbH" and x["net"] > 400][0]
    first = rows.index(twice)
    rows.insert(max(first + 9, len(rows) - 6), dict(twice, again=True))
    kd = {c: 10200 + 17 * i for i, c in enumerate(dict.fromkeys(SIE + [KLIN]))}
    text = io.StringIO()
    w = csv.writer(text, delimiter=";", lineterminator="\r\n")
    w.writerow(["BELEGNR", "BELART", "BELDAT", "KDNR", "KDNAME", "LEISTUNG", "BETRAG_NETTO", "BEMERKUNG"])
    for i, x in enumerate(rows):
        x["row"] = i + 2
        w.writerow([x["no"], "GS" if x.get("back") else "RE", x["date"].strftime("%d.%m.%Y"), kd[x["cust"]], plain(x["cust"]), plain(x["job"]), de(x["net"]), plain(x["note"])])
        if not x.get("again"):
            book("Göttingen" if x is away else unit, x["cust"], -x["net"] if x.get("back") else x["net"], plain(x["cust"]))
    (OUT / name).write_bytes(text.getvalue().encode("utf-8-sig"))
    touch(name, dt.datetime(2025, 11, 3, 7, 5))
    back, again = [x for x in rows if x.get("back")], next(x for x in rows if x.get("again"))
    plant("sign", name, None, [x["row"] for x in back], [f"G{x['row']}" for x in back], "rows", 2 * sum(x["net"] for x in back), "total", False,
          "Rows with document type GS (Gutschrift) are credit notes but are written as positive amounts; they have to be deducted.")
    plant("duplicate", name, None, [twice["row"], again["row"]], [f"A{twice['row']}", f"A{again['row']}"], "rows", twice["net"], "total", False,
          f"Invoice {twice['no']} is in the export twice with identical data; it counts once.")
    plant("text_note", name, None, [away["row"]], [f"H{away['row']}"], "rows", 0, "split", False,
          f"The remark on {away['no']} says that the job was done for the Göttingen branch and the revenue belongs there; the total stays the same.")
    odd = [x["row"] for x in rows if plain(x["cust"]) != x["cust"]]
    plant("name_variant", name, None, odd, [f"E{r}" for r in odd], "rows", 0, "split", False,
          "The export has no umlauts: Baeckerei Holtgrewe, Kuehllogistik Perschau, Blumengrosshandel Suessmilch, Grosskueche Breitenbach (and 'Tessmann e.K.') are the customers known from the other lists and the September report.")
    trap(name, None, [x["row"] for x in rows if x["cust"] == SCHOOL], "'Gesamtschule am Eichgrund' is a school, not a row with a grand total ('Gesamt'); it counts as a customer.")


# ---------------------------------------------------------------- report of the previous month
def september():
    name = "Monatsbericht September 2025.xlsx"
    pools = {"Bremerhaven": BHV, "Göttingen": GOE, "Halle": HAL, "Konstanz": KNE + KNC, "Passau": PAS + PAT, "Siegen": SIE}
    goal = {"Bremerhaven": 41800, "Göttingen": 61200, "Halle": 46900, "Konstanz": 47300, "Passau": 28600, "Siegen": 52400}
    label = {"Halle": "NL Halle/Saale"}
    share = {u: {c: rnd.uniform(.25, 1.9) for c in dict.fromkeys(p)} for u, p in pools.items()}
    per = {u: {c: cent(goal[u] * x / sum(v.values()) + rnd.uniform(-20, 20)) for c, x in v.items()} for u, v in share.items()}
    sept = {u: sum(v.values()) for u, v in per.items()}
    wb = Workbook()
    ws = wb.active
    ws.title = "Niederlassungen"
    ws["A1"], ws["A2"] = "Umsatzbericht September 2025", "Nettoumsatz in EUR, alle Niederlassungen"
    ws.merge_cells("A1:D1")
    ws["A1"].font = Font(bold=True, size=16, color="1F3864")
    table(ws, 4, ["Niederlassung", "August 2025", "September 2025", "Veränderung"], [26, 18, 18, 14], "1F3864", "FFFFFF")
    for r, u in enumerate(pools, 5):
        ws.append([label.get(u, "NL " + u), float(cent(sept[u] * D(str(round(rnd.uniform(.9, 1.12), 3))))), float(sept[u]), f"=C{r}/B{r}-1"])
        ws.cell(r, 4).number_format = "0.0%"
    ws.append(["Summe", "=SUM(B5:B10)", "=SUM(C5:C10)", "=C11/B11-1"])
    for c in "ABCD":
        ws[f"{c}11"].font, ws[f"{c}11"].border = Font(bold=True), Border(top=Side(style="thin"))
        for r in range(5, 12):
            if c in "BC":
                ws[f"{c}{r}"].number_format = "#,##0.00"
    ws["D11"].number_format = "0.0%"
    ws["A13"] = "Stand 08.10.2025, K. Wessels"
    k = wb.create_sheet("Kunden")
    table(k, 1, ["Kunde", "Niederlassung", "Umsatz September 2025"], [42, 18, 22], "1F3864", "FFFFFF")
    for u, v in per.items():
        for c, x in v.items():
            k.append([c, u, float(x)])
            k.cell(k.max_row, 3).number_format = "#,##0.00"
    k.freeze_panes = "A2"
    return (wb, name, "Kathrin Wessels", "Kathrin Wessels", dt.datetime(2025, 2, 6, 8, 30), dt.datetime(2025, 10, 8, 10, 14)), sept


OUT.mkdir(exist_ok=True)
for f in OUT.iterdir():
    f.unlink()
goe, shared = goettingen()
hal = halle(shared)
books = [goe, *hal, konstanz(), passau()]
siegen()
report, sept = september()
finish(books + [report])
plant("missing_file", None, None, [], [], "file", 0, "nothing", False,
      "Bremerhaven is in the September report but has not sent anything for October; the total is without Bremerhaven and the comparison must leave it out of September as well.")
for i, p in enumerate(planted, 1):
    p["id"] = f"p{i:02d}"
for i, t in enumerate(traps, 1):
    t["id"] = f"t{i:02d}"
order = ["Göttingen", "Halle", "Konstanz", "Passau", "Siegen"]
key = dict(month="2025-10", measure="revenue", currency="EUR", party_type="customer", total=float(sum(units.values())),
           units={u: float(units[u]) for u in order}, parties={p: float(parties[p]) for p in sorted(parties)},
           aliases={p: sorted(aliases[p]) for p in sorted(aliases)},
           unit_aliases={"Göttingen": ["Niederlassung Göttingen", "NL Göttingen", "NL Goettingen", "GÖ"], "Halle": ["NL Halle (Saale)", "NL Halle/Saale", "HAL"],
                         "Konstanz": ["NL Konstanz", "KN"], "Passau": ["NL Passau"], "Siegen": ["NL Siegen", "SI"], "Bremerhaven": ["NL Bremerhaven"]},
           expected_units=["Bremerhaven", *order], missing_units=["Bremerhaven"],
           previous=dict(month="2025-09", total=float(sum(sept.values())), units={u: float(v) for u, v in sept.items()},
                         like_for_like_total=float(sum(v for u, v in sept.items() if u != "Bremerhaven"))),
           rates={"CHF": float(CHF)}, planted=planted, traps=traps)
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("set-16:", len(list(OUT.iterdir())), "files,", len(planted), "problems,", len(traps), "traps")
