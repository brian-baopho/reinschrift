#!/usr/bin/env python3
"""Set 5: maker of dosing pumps, costs by plant. Writes files/, key.json and human.md (deterministic)."""
import csv, datetime as dt, io, json, random, shutil, subprocess, tempfile, zipfile
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from xml.sax.saxutils import escape
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
rnd = random.Random(50227)
JOBS, MARKS, LEDGER, ALIASES = [], {}, [], {}
GBP, USD = D("1.1682"), D("0.9217")  # February 2027
GBP_JAN = D("1.1748")


def q(x):
    return D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)


def conv(a, rate):
    assert abs(a * rate) % D("0.01") != D("0.005"), f"half a cent: {a} x {rate}"
    return q(a * rate)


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
    for i, x in enumerate(w, 1):
        ws.column_dimensions[L(i)].width = x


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


# ---------------------------------------------------------------- cost types: group name and the words used in the files
CATEGORY = {w: c for c, words in {
    "Personnel": ["Löhne", "Gehälter", "Lohnnebenkosten", "Soziale Abgaben", "Wages & salaries", "Employer's NI",
                  "Pension contributions", "Payroll", "Payroll taxes & benefits"],
    "Temporary staff": ["Leasingpersonal", "Zeitarbeit", "Agency staff", "Temp labor"],
    "Energy": ["Strom", "Erdgas", "Strom und Heizung", "Electricity", "Gas", "Utilities"],
    "Maintenance": ["Instandhaltung", "Repairs - machinery", "Repairs - buildings", "Equipment repair"],
    "Rent and leasing": ["Hallenmiete", "Staplerleasing", "Büromiete", "Kfz-Leasing", "Site rent", "Forklift hire", "Building lease"],
    "Freight": ["Ausgangsfracht", "Carriage outwards", "Outbound freight"],
    "IT": ["EDV", "IT & software", "Software subscriptions"],
    "Travel": ["Reisekosten", "Travel & subsistence", "T&E"],
    "Professional fees": ["Beratung", "Rechts- und Beratungskosten", "Jahresabschluss und Prüfung", "Legal & professional", "Audit fee",
                          "Legal & accounting"],
    "Consumables": ["Hilfs- und Betriebsstoffe", "Workshop consumables", "Cutting oils & coolants", "Shop supplies"],
    "Waste disposal": ["Entsorgung", "Skip hire & waste", "Trash removal"],
    "Insurance": ["Versicherung", "Versicherungen", "Insurance"],
    "Training": ["Aus- und Weiterbildung", "Weiterbildung", "Staff training", "Safety training"],
    "Marketing": ["Werbung/Messen", "Messen und Werbung", "Exhibitions & advertising", "Trade shows"],
    "Office supplies": ["Büromaterial", "Bürobedarf", "Stationery & postage", "Office supplies"]}.items() for w in words}


def count(unit, word, amount):
    cat = CATEGORY[word]
    LEDGER.append((unit, cat, q(amount)))
    if word != cat and word not in ALIASES.setdefault(cat, []):
        ALIASES[cat].append(word)


BOLD, WHITE = Font(bold=True), Font(bold=True, color="FFFFFF")
TOP = Border(top=Side(style="thin"))
AMT, DATE = "#,##0.00", "DD.MM.YYYY"
FEB = [dt.date(2027, 2, d) for d in range(1, 27) if dt.date(2027, 2, d).weekday() < 5]


def table(text):
    return [z.split("|") for z in text.strip().split("\n")]


# ---------------------------------------------------------------- Linz: single postings with debit/credit sign (S/H)
LINZ = table("""
26.02|26.02|4100|Löhne|Lohnverrechnung 02/2027|41260.35|S||
26.02|26.02|4200|Löhne|Lohnverrechnung 02/2027|56914.80|S||
26.02|26.02|4300|Löhne|Lohnverrechnung 02/2027|18402.55|S||
26.02|26.02|4400|Löhne|Lohnverrechnung 02/2027|22731.90|S||
26.02|26.02|4200|Gehälter|Gehaltsverrechnung 02/2027|9980.00|S||
26.02|26.02|4300|Gehälter|Gehaltsverrechnung 02/2027|12450.00|S||
26.02|26.02|4900|Gehälter|Gehaltsverrechnung 02/2027|34870.00|S||
26.02|26.02|4100|Lohnnebenkosten|DG-Beiträge 02/2027|12171.80|S||
26.02|26.02|4200|Lohnnebenkosten|DG-Beiträge 02/2027|19734.17|S||
26.02|26.02|4300|Lohnnebenkosten|DG-Beiträge 02/2027|9101.55|S||
26.02|26.02|4400|Lohnnebenkosten|DG-Beiträge 02/2027|6705.91|S||
26.02|26.02|4900|Lohnnebenkosten|DG-Beiträge 02/2027|10286.65|S||
05.02|05.02|4200|Leasingpersonal|Personalservice Kärnbach, KW 5, 3 Pers.|3412.50|S||p14
05.02|05.02|4400|Leasingpersonal|Personalservice Kärnbach, KW 5, 2 Pers.|1911.00|S||p14
12.02|12.02|4200|Leasingpersonal|Personalservice Kärnbach, KW 6, 3 Pers.|3185.00|S||p14
12.02|12.02|4400|Leasingpersonal|Personalservice Kärnbach, KW 6, 2 Pers.|1820.00|S||p14
19.02|19.02|4200|Leasingpersonal|Personalservice Kärnbach, KW 7, 3 Pers.|3640.00|S||p14
19.02|19.02|4400|Leasingpersonal|Personalservice Kärnbach, KW 7, 2 Pers.|1956.50|S||p14
26.02|26.02|4200|Leasingpersonal|Personalservice Kärnbach, KW 8, 3 Pers.|2957.50|S||p14
26.02|26.02|4400|Leasingpersonal|Personalservice Kärnbach, KW 8, 2 Pers.|1774.50|S||p14
08.02|05.02|4900|Strom|Energie Donauwinkel AG, Teilbetrag Februar lt. Vertrag 6.480,00|64800.00|S||p13
08.02|05.02|4900|Erdgas|Energie Donauwinkel AG, Teilbetrag Februar lt. Vertrag 9.215,40|9215.40|S||
11.02|09.02|4900|Erdgas|Energie Donauwinkel AG, Gutschrift Jahresabrechnung 2026|2914.75|H||p09
01.02|01.02|4900|Hallenmiete|Immobilien Hafenstraße KG, Miete 02/2027|14600.00|S||
01.02|01.02|4400|Staplerleasing|Flurförder Zaunreit, Rate 02/2027, Stapler 1|389.00|S||t02
01.02|01.02|4400|Staplerleasing|Flurförder Zaunreit, Rate 02/2027, Stapler 2|389.00|S||t02
03.02|01.02|4900|Versicherung|Makler Hagenau, Maschinenbruch, Jahresprämie 2027|27400.00|S||t03
15.02|11.02|4900|EDV|Brightmoor Software Inc., Lizenz CAD-Viewer 2027|1480.00|S|Rechnungsbetrag in USD, Umrechnung folgt|p10
18.02|16.02|4900|Beratung|Kanzlei Pühringer & Stadl, Markenanmeldung|5320.00|S|Kosten der Zentrale, irrtümlich bei uns gebucht|p11
09.02|04.02|4900|Beratung|Steuerberatung Kirchgatter, Lohnabgabenprüfung|1690.00|S||
26.02|26.02|4900|Konzernumlage|Zentrale Regensburg, Umlage 02/2027|38500.00|S||p08
09.02|04.02|4400|Ausgangsfracht|Spedition Prechtlhofer, Gutschrift Palettentausch|186.40|H||p09
19.02|17.02|4100|Instandhaltung|Maschinenservice Loibner, Rücknahme Ersatzteil|742.00|H||p09
23.02|19.02|4200|Hilfs- und Betriebsstoffe|Werkzeug Pilsbach, Retoure Fräser|318.90|H||p09
02.02|27.01|4100|Instandhaltung|Maschinenservice Loibner, Wartung Drehmaschine|874.50|S||t01
03.02|29.01|4400|Ausgangsfracht|Spedition Prechtlhofer, Tour KW 4|538.20|S||t01
17.02|15.02|4200|Instandhaltung|Elektro Raffelsbauer, Schaltschrank Halle 2|1268.00|S|Rechnung kam zweimal, nur einmal gebucht|t04
09.02|05.02|4400|Ausgangsfracht|Spedition Prechtlhofer, Tour KW 5|1068.09|S||
16.02|12.02|4400|Ausgangsfracht|Spedition Prechtlhofer, Tour KW 6|752.44|S||
22.02|19.02|4400|Ausgangsfracht|Spedition Prechtlhofer, Tour KW 7|986.75|S||
25.02|23.02|4900|Reisekosten|Fr. Lamprechter, Zentrale Regensburg|445.08|S||t08
01.03|26.02|4400|Ausgangsfracht|Spedition Prechtlhofer, Tour KW 8|412.30|S||p12
02.03|26.02|4900|Büromaterial|Papier Lettner, Kopierpapier|96.80|S||p12""")
FILL = table("""
4400|Ausgangsfracht|180|1450|Kurier Eilbote Maurach, Express Graz;Seefracht Kontor Vessel, Container Izmir;Kurier Eilbote Maurach, Express Brünn;Spedition Prechtlhofer, Sonderfahrt Passau;Kurier Eilbote Maurach, Muster Regensburg;Seefracht Kontor Vessel, Zollabfertigung;Spedition Prechtlhofer, Teilladung Triest
4100|Instandhaltung|95|3900|Hydraulik Steinkogl, Zylinder Presse 2;Maschinenservice Loibner, Spindel CNC 4;Kompressoren Wimmesberg, Filterwechsel;Elektro Raffelsbauer, Lichtschranke Linie 1;Hydraulik Steinkogl, Schläuche;Maschinenservice Loibner, Geometrie CNC 2;Tortechnik Hinterlacken, Schnelllauftor;Kompressoren Wimmesberg, Trockner
4200|Hilfs- und Betriebsstoffe|40|980|Schmierstoffe Edtmayr, Hydrauliköl;Werkzeug Pilsbach, Wendeplatten;Dichtungen Kranzmayr, O-Ringe;Reinigung Holzleitner, Entfetter;Werkzeug Pilsbach, Bohrer;Schmierstoffe Edtmayr, Kühlschmierstoff;Dichtungen Kranzmayr, Flachdichtungen;Schweißbedarf Aigenreut, Argon;Werkzeug Pilsbach, Gewindebohrer;Schutzkleidung Rohrwiesen, Handschuhe
4900|Reisekosten|60|780|Hr. Obermoser, Kundenbesuch Graz;Fr. Gstöttner, Lieferant Udine;Hr. Pfannhauser, Montage Izmir;Hr. Obermoser, Messebesuch Augsburg;Hr. Zauchinger, Inbetriebnahme Maribor;Fr. Gstöttner, Kundenbesuch Villach
4900|EDV|120|2100|Systemhaus Nimmerau, Wartung CAM-Software;Systemhaus Nimmerau, Austausch Switch Halle 1;Datenleitung Oberland, Standleitung 02/2027;Systemhaus Nimmerau, Support Helpdesk
4900|Entsorgung|85|640|Entsorgung Aumüllner, Späne;Entsorgung Aumüllner, Altöl;Entsorgung Aumüllner, Kartonagen
4900|Büromaterial|25|210|Papier Lettner, Ordner und Etiketten;Papier Lettner, Toner;Papier Lettner, Kalender Fertigung
4300|Aus- und Weiterbildung|240|1350|Bildungszentrum Traunfeld, Schweißkurs;Bildungszentrum Traunfeld, Messtechnik Grundlagen;Staplerschule Lindacher, 4 Personen
4900|Werbung/Messen|350|1900|Druckerei Ennsleitner, Prospekte Dosierpumpen;Messebau Hollerstauden, Lagerung Messestand""")
for kst, art, lo, hi, texts in FILL:
    for text in texts.split(";"):
        d = rnd.choice(FEB[1:])
        doc = max(x for x in FEB if x <= max(d - dt.timedelta(days=rnd.randint(0, 5)), FEB[0]))
        LINZ.append([f"{d:%d.%m}", f"{doc:%d.%m}", kst, art, text, f"{rnd.randint(int(lo) * 100, int(hi) * 100) / 100:.2f}", "S", "", ""])
day = lambda s: dt.date(2027, int(s[3:5]), int(s[:2]))
LINZ.sort(key=lambda r: (day(r[0]), r[2], r[3], r[4]))
F_LZ = "Linz_Kostenbuchungen_2027-02.xlsx"
wb, ws = book(F_LZ, "Buchungen", "Birgit Haslauer", "Birgit Haslauer", "2027-03-02T07:40", "2027-03-03T10:12")
put(ws, 1, ["Halvorn Dosiertechnik GmbH, Werk Linz"], font=Font(bold=True, size=13))
put(ws, 2, ["Einzelbuchungen Kostenstellen, Buchungsdatum ab 01.02.2027, Beträge netto in EUR"])
put(ws, 4, ["Buch.-Dat.", "Bel.-Dat.", "Beleg", "KSt.", "Kostenart", "Buchungstext", "Betrag", "S/H", "Anmerkung"], font=BOLD,
    fill=PatternFill("solid", fgColor="DDEBF7"), border=Border(bottom=Side(style="thin")))
credit, moved, effects = D(0), D(0), {}
for n, (bd, doc, kst, art, text, amount, sh, note, tag) in enumerate(LINZ, 5):
    a = D(amount)
    put(ws, n, [day(bd), day(doc), f"KR{31070 + n}", int(kst), art, text, float(a), sh, note], {1: DATE, 2: DATE, 7: AMT})
    mark(tag, F_LZ, ws.title, n, None if tag[:1] == "t" else "E" if tag == "p14" else "H" if tag == "p09" else "A" if tag == "p12" else "G")
    right = a
    if tag == "p13":
        right = D("6480.00")
    elif tag == "p10":
        right = conv(a, USD)
    if tag in ("p08", "p12"):
        effects[tag] = effects.get(tag, 0) + a
    else:
        count("Head Office" if tag == "p11" else "Plant Linz", art, right if sh == "S" else -right)
        effects[tag] = effects.get(tag, 0) + (a - right if sh == "S" else 2 * a)
end = 4 + len(LINZ)
put(ws, end + 1, ["Saldo (S - H)", "", "", "", "", "", f'=SUMIF(H5:H{end},"S",G5:G{end})-SUMIF(H5:H{end},"H",G5:G{end})'], {7: AMT}, font=BOLD, border=TOP)
widths(ws, 13, 11, 10, 7, 26, 66, 13, 5, 48)
ws.freeze_panes = "A5"
ws.auto_filter.ref = f"A4:I{end}"

# ---------------------------------------------------------------- Telford: fiscal periods as columns, costs negative, two versions
TELFORD = table("""
EMPLOYMENT
6100|Wages & salaries|84310.42|5
|of which overtime|3925.10|20
6110|Employer's NI|9866.30|5
6120|Pension contributions|4215.52|3
6130|Agency staff|6480.00|25
PREMISES
6200|Site rent|11250.00|0
6220|Electricity|8742.18|12
|of which compressed air|2116.30|12
6225|Gas|3918.66|35
6240|Repairs - buildings|-640.00|60
PRODUCTION
6300|Repairs - machinery|5327.45|30
6310|Workshop consumables|3104.92|18
6315|Cutting oils & coolants|1268.40|25
6320|Skip hire & waste|912.35|15
6330|Forklift hire|1140.00|0
DISTRIBUTION
6400|Carriage outwards|7655.80|15
ADMINISTRATION
6500|IT & software|2940.15|10
6520|Travel & subsistence|1832.77|40
6530|Legal & professional|1450.00|60
6535|Audit fee|950.00|0
6540|Insurance|1872.50|0
6550|Staff training|680.00|70
6560|Exhibitions & advertising|1215.00|60
6570|Stationery & postage|318.64|30""")
INSURANCE = [1688.10] * 6 + [1930.25]
hist = {}
for r in TELFORD:
    if len(r) > 1:
        base = 890 if r[2][0] == "-" else float(r[2])
        hist[r[1]] = INSURANCE if r[1] == "Insurance" else [float(q(base * (1 + rnd.uniform(-1, 1) * int(r[3]) / 100))) for _ in range(7)]
F_TF, F_FL = "Telford opex FY27 P08.xlsx", "Telford opex FY27 P08 flash.xlsx"
NEG = "#,##0.00;(#,##0.00)"
for name, flash, info, created, mod in ((F_FL, True, "Period 8 flash estimate, issued 26 February 2027", "2027-02-26T09:05", "2027-02-26T15:48"),
                                        (F_TF, False, "Period 8 final, issued 5 March 2027", "2027-02-26T09:05", "2027-03-05T11:20")):
    wb, ws = book(name, "Opex", "Gareth Pinnock", "Gareth Pinnock", created, mod)
    put(ws, 1, ["Halvorn Fluid Technology (UK) Ltd, Telford"], font=Font(bold=True, size=13))
    put(ws, 2, ["Operating expenses by account, financial year 1 July 2026 to 30 June 2027, GBP"])
    put(ws, 3, [info], font=Font(italic=True))
    put(ws, 5, ["Code", "Account", *[f"P{i:02d}" for i in range(1, 13)], "YTD", "Comment"], font=WHITE, fill=PatternFill("solid", fgColor="404040"),
        alignment=Alignment(horizontal="center"))
    main, n, eur, eur02, gbp = [], 5, D(0), D(0), D(0)
    for r in TELFORD:
        n += 1
        if len(r) == 1:
            put(ws, n, [r[0]], font=BOLD)
            continue
        code, acc, p08, _ = r
        v = D(p08)
        if flash and (r[3] != "0" or acc == "Insurance"):
            v = D(int(v / 50 + D("0.5")) * 50) if v > 0 else D(900)
        sub = acc.startswith("of which")
        cell = "=#REF!/12" if acc == "Insurance" and not flash else float(-v)
        note = "estimate" if flash and acc in ("Agency staff", "Repairs - buildings", "Carriage outwards", "Travel & subsistence") else \
            "roof repair, credit note received" if v < 0 else ""
        put(ws, n, [int(code) if code else None, acc, *[-x for x in hist[acc]], cell, None, None, None, None, f"=SUM(C{n}:J{n})", note],
            dict.fromkeys(range(3, 16), NEG), font=Font(italic=True, color="808080") if sub else Font())
        if sub:
            ws.cell(n, 2).alignment = Alignment(indent=2)
        else:
            main.append(n)
        e = conv(v, GBP)
        if flash:
            effects["p01"] = effects.get("p01", 0) + (0 if sub else e)
            continue
        if sub:
            mark("p06", name, ws.title, n, "J")
            effects["p06"] = effects.get("p06", 0) + e
            continue
        count("Plant Telford", acc, e)
        eur, gbp, eur02 = eur + e, gbp + v, eur02 + conv(q(hist[acc][1]), GBP)
        if acc == "Insurance":
            mark("p07", name, ws.title, n, "J")
            effects["p07"] = -e
        if v < 0:
            mark("t05", name, ws.title, n)
    put(ws, n + 1, ["", "Total operating expenses", *["=" + "+".join(f"{L(c)}{m}" for m in main) for c in (*range(3, 11), 15)]], dict.fromkeys(range(3, 16), NEG),
        font=BOLD, border=TOP)
    x = ws.cell(n + 1, 11)  # YTD total belongs under YTD
    ws.cell(n + 1, 15, x.value).number_format = NEG
    ws.cell(n + 1, 15).font, x.value = BOLD, None
    widths(ws, 9, 29, *[12] * 8, *[7] * 4, 13, 34)
    ws.freeze_panes = "C6"
effects.update(p03=gbp - eur, p04=eur02 - eur, p05=-2 * eur)

# ---------------------------------------------------------------- Head Office: actual and plan per month in thousand euros
HO = table("""
100|Geschäftsleitung|Gehälter|62.40|62.40|63.00
100|Geschäftsleitung|Soziale Abgaben|12.85|12.85|13.00
100|Geschäftsleitung|Reisekosten|3.18|4.32|4.00
100|Geschäftsleitung|Kfz-Leasing|3.18|3.18|3.20
100|Geschäftsleitung|Rechts- und Beratungskosten|8.40|11.75|7.50
110|Finanzen|Gehälter|38.90|38.90|40.00
110|Finanzen|Soziale Abgaben|8.05|8.05|8.25
110|Finanzen|Jahresabschluss und Prüfung|6.00|14.50|12.00
110|Finanzen|Weiterbildung|0.35|1.20|0.50
110|Finanzen|Bürobedarf|0.71|0.64|0.60
120|Personal|Gehälter|21.60|21.60|22.00
120|Personal|Soziale Abgaben|4.47|4.47|4.55
120|Personal|Zeitarbeit|2.75|3.95|2.00
120|Personal|Weiterbildung|2.10|5.80|4.50
120|Personal|Bürobedarf|0.32|0.27|0.30
130|IT|Gehälter|44.25|45.10|45.00
130|IT|Soziale Abgaben|9.16|9.33|9.30
130|IT|EDV|31.48|27.36|26.00
130|IT|Zeitarbeit|4.20|2.10|3.00
130|IT|Weiterbildung|0.90|0.45|0.80
140|Vertrieb und Marketing|Gehälter|51.70|51.70|53.00
140|Vertrieb und Marketing|Soziale Abgaben|10.70|10.70|11.00
140|Vertrieb und Marketing|Reisekosten|7.26|9.84|9.00
140|Vertrieb und Marketing|Messen und Werbung|12.90|18.25|20.00
140|Vertrieb und Marketing|Kfz-Leasing|4.76|4.76|4.80
140|Vertrieb und Marketing|Bürobedarf|0.44|0.39|0.40
150|Gebäude und Allgemeines|Büromiete|16.80|16.80|16.80
150|Gebäude und Allgemeines|Strom und Heizung|7.85|6.92|6.50
150|Gebäude und Allgemeines|Versicherungen|5.35|5.35|5.40
150|Gebäude und Allgemeines|Instandhaltung|1.36|2.18|2.50
150|Gebäude und Allgemeines|Entsorgung|0.47|0.47|0.45""")
F_HO = "Zentrale_KST-Bericht_2027.xlsx"
wb, ws = book(F_HO, "Ist-Plan 2027", "Controlling Zentrale", "Anja Riedmüller", "2027-01-14T08:00", "2027-03-04T13:37")
put(ws, 1, ["Halvorn Fluid Technology GmbH, Zentrale Regensburg"], font=Font(bold=True, size=13))
put(ws, 2, ["Kostenstellenbericht 2027, alle Beträge in TEUR"])
months = "Januar Februar März April Mai Juni Juli August September Oktober November Dezember".split()
put(ws, 4, ["KSt.", "Bezeichnung", "Kostenart", *[x for m in months for x in (m, "")], "Kumuliert"], font=BOLD, alignment=Alignment(horizontal="center"),
    fill=PatternFill("solid", fgColor="FCE4D6"))
put(ws, 5, ["", "", "", *["Ist", "Plan"] * 12, "Ist"], font=BOLD, alignment=Alignment(horizontal="center"), border=Border(bottom=Side(style="thin")))
for i in range(12):
    ws.merge_cells(start_row=4, start_column=4 + 2 * i, end_row=4, end_column=5 + 2 * i)
FMT = dict.fromkeys(range(4, 29), AMT)
for n, (kst, bez, art, jan, feb, plan) in enumerate(HO, 6):
    p = [float(q(D(plan) * D(f))) for f in ("1", "1", "1", "1.02", "1.02", "1.02", "1.02", "0.98", "1.02", "1.02", "1.05", "1.05")]
    put(ws, n, [int(kst), bez, art, float(jan), p[0], float(feb), p[1], *[x for v in p[2:] for x in (None, v)], f"=D{n}+F{n}"], FMT)
    count("Head Office", art, D(feb) * 1000)
end = 5 + len(HO)
put(ws, end + 1, ["Gesamt", "", "", *[f"=SUM({L(c)}6:{L(c)}{end})" if c in (4, 6) or c % 2 or c == 28 else None for c in range(4, 29)]], FMT, font=BOLD, border=TOP)
widths(ws, 8, 25, 28, *[9] * 24, 11)
ws.freeze_panes = "D6"
ho = [(D(r[4]), D(r[5])) for r in HO]
effects.update(p15=sum(a for a, _ in ho) * -999, p16=sum(b - a for a, b in ho) * 1000)

# ---------------------------------------------------------------- Dayton: US export, month first, amounts in dollars
DAYTON = table("""
2/1|HP-0227|Quillan Valley Health Plans|Payroll taxes & benefits|Health plan premium, February|9870.00||
2/1|1184|Landing Street Properties LLC|Building lease|Rent February|12400.00||
2/1|77120|Stony Fork Hauling|Trash removal|Weekly pickup|185.00||t06
2/8|77188|Stony Fork Hauling|Trash removal|Weekly pickup|185.00||t06
2/15|77254|Stony Fork Hauling|Trash removal|Weekly pickup|185.00||t06
2/22|77321|Stony Fork Hauling|Trash removal|Weekly pickup|185.00||t06
2/5|PR-0205H|Dayton payroll|Payroll|Hourly staff, pay period 3|38214.60||
2/5|PR-0205S|Dayton payroll|Payroll|Salaried staff, pay period 3|21460.00||
2/5|PR-0205T|Dayton payroll|Payroll taxes & benefits|Employer taxes, pay period 3|4562.18||
2/19|PR-0219H|Dayton payroll|Payroll|Hourly staff, pay period 4|37905.15||
2/19|PR-0219S|Dayton payroll|Payroll|Salaried staff, pay period 4|21687.50||
2/19|PR-0219T|Dayton payroll|Payroll taxes & benefits|Employer taxes, pay period 4|4511.07||
2/5|HR-3301|Harlan Ridge Staffing|Temp labor|Week ending 2/5|2310.00||
2/12|HR-3318|Harlan Ridge Staffing|Temp labor|Week ending 2/12|2447.50||
2/19|HR-3342|Harlan Ridge Staffing|Temp labor|Week ending 2/19|2172.50||
2/26|HR-3360|Harlan Ridge Staffing|Temp labor|Week ending 2/26|2392.50||
2/11|0227-5518|Cedar Flats Power & Light|Utilities|Electric service|6318.44||
2/16|N-40217|Norwick Gas Supply|Utilities|Natural gas|2204.17||
2/15|INV-20931|Hollis Machine Repair|Equipment repair|Spindle bearing, lathe 3|1864.00||p20
2/22|20931|Hollis Machine Repair|Equipment repair|Lathe 3 spindle bearing|1864.00||p20 drop
2/3|BF-2119|Barrow & Finch CPAs|Legal & accounting|Year-end closing support|1875.00||
2/23|KO-7745|Keller Ostrand LLP|Legal & accounting|Supplier contract review|2275.00||
2/9|88214|Millrace Tool Supply|Shop supplies|End mills, assorted|642.15|VOID - check 4417 lost, reissued 2/18|p19 drop
2/18|88214|Millrace Tool Supply|Shop supplies|End mills, assorted|642.15|Replaces voided check 4417|
2/24|CM-5502|Millrace Tool Supply|Shop supplies|Return of carbide inserts|-286.40|Vendor credit|t07
2/2|GL-27-02|Prairie Gate Insurance Agency|Insurance|General liability, monthly installment|1985.00||
2/12|ST-118|Safe Floor Training Co.|Safety training|Forklift refresher, 6 people|780.00||
2/25|ST-131|Safe Floor Training Co.|Safety training|Lockout class, second shift|540.00||
2/4|EX-7001|Midland Pump Expo|Trade shows|Booth fee, spring show|2400.00||
2/22|QM-889|Quarter Moon Print Shop|Trade shows|Product flyers|615.30||""")
FILL_US = table("""
Outbound freight|140|1900|LF-61|Larkmoor Freight Lines|LTL to Tulsa;LTL to Omaha;Pallets to Boise;LTL to Mobile;Return freight Akron;LTL to Fresno
Outbound freight|140|1900|TB-90|Tamarack Bend Trucking|Full load Memphis;Drayage, port container;Rush delivery Toledo;Two drops, Indiana;Rush delivery Flint
Equipment repair|110|2600|SP-44|Sable Point Electric|Panel wiring, test bench;Motor rewind;Emergency call, line 2;Replace contactor
Equipment repair|110|2600|DH-17|Dunmore Hoist & Crane|Annual crane inspection;Hoist brake
Shop supplies|35|900|MT-88|Millrace Tool Supply|Inserts, lathe 1;Deburring wheels;Drill bits;Collets;Tap set
Shop supplies|35|900|GR-20|Grayfield Industrial|Gloves and glasses;Absorbent pads;Coolant concentrate
T&E|60|1300|ER-27|Expense report|D. Whitlock, customer visit Tulsa;M. Okafor, service call Omaha;D. Whitlock, distributor meeting;R. Castellan, training Regensburg;P. Lindgren, service call Mobile;M. Okafor, mileage;S. Brandt, customer lunch
Software subscriptions|45|1450|VC-05|Varnell Cloud Services|CAD seats;Backup service;Time clock software
Office supplies|20|260|TP-33|Threepenny Office Products|Paper and toner;Shipping labels;Break room;Filing cabinets lock kit""")
for acc, lo, hi, prefix, vendor, texts in FILL_US:
    for i, text in enumerate(texts.split(";")):
        d = rnd.choice(FEB)
        DAYTON.append([f"2/{d.day}", f"{prefix}{d.day:02d}{i + 1}", vendor, acc, text, f"{rnd.randint(int(lo) * 100, int(hi) * 100) / 100:.2f}", "", ""])
DAYTON.sort(key=lambda r: (int(r[0][2:]), r[1]))
F_DY = "dayton_gl_detail_feb2027.csv"
buf = [["Post Date", "Invoice", "Vendor", "Account", "Description", "Amount (USD)", "Memo"]]
usd = eur = swapped = D(0)
for n, (d, inv, vendor, acc, text, amount, memo, tag) in enumerate(DAYTON, 2):
    a = D(amount)
    e = conv(a, USD)
    buf.append([f"{d}/2027", inv, vendor, acc, text, f"{a:,.2f}", memo])
    mark(tag.replace(" drop", ""), F_DY, None, n, "F" if "drop" in tag else None)
    if "drop" in tag:
        effects[tag[:3]] = e
        continue
    count("Plant Dayton", acc, e)
    usd, eur = usd + a, eur + e
    if int(d[2:]) <= 12 and d != "2/2":
        swapped += e
effects.update(p17=usd - eur, p18=-swapped)

# ---------------------------------------------------------------- group report of January
feb = {}
for u, c, a in LEDGER:
    feb[u, c] = feb.get((u, c), D(0)) + a
jan = {}
for r in TELFORD:
    if len(r) > 1 and not r[1].startswith("of which"):
        k = ("Plant Telford", CATEGORY[r[1]])
        jan[k] = jan.get(k, D(0)) + conv(D(str(hist[r[1]][6])), GBP_JAN)
for r in HO:
    k = ("Head Office", CATEGORY[r[2]])
    jan[k] = jan.get(k, D(0)) + D(r[3]) * 1000
for (u, c), a in feb.items():
    if u in ("Plant Linz", "Plant Dayton"):
        jan[u, c] = D("1310.00") if (u, c) == ("Plant Linz", "Insurance") else q(a * D(str(round(rnd.uniform(.91, 1.08), 3))))
for z in table("""Personnel|61240.50
Temporary staff|4180.00
Energy|9870.25
Maintenance|3415.80
Rent and leasing|7250.00
Freight|5102.40
IT|1380.00
Travel|640.15
Professional fees|890.00
Consumables|4026.70
Waste disposal|512.30
Insurance|1145.00
Training|260.00
Office supplies|188.45"""):
    jan["Plant Brno", z[0]] = D(z[1])
UNITS, CATS = ["Plant Linz", "Plant Telford", "Plant Dayton", "Plant Brno", "Head Office"], list(dict.fromkeys(CATEGORY.values()))
prev = {u: sum(a for (x, _), a in jan.items() if x == u) for u in UNITS}
F_JAN = "Group cost report 2027-01.xlsx"
wb, ws = book(F_JAN, "Summary", "Group Controlling", "Anja Riedmüller", "2027-02-08T08:20", "2027-02-10T16:02")
ws.merge_cells("A1:D1")
put(ws, 1, ["Halvorn Group: operating costs January 2027, EUR"], font=Font(bold=True, size=13))
HEAD = PatternFill("solid", fgColor="D9E1F2")
put(ws, 3, ["Unit", "December 2026", "January 2027", "Change"], font=BOLD, fill=HEAD)
for n, u in enumerate(UNITS, 4):
    put(ws, n, [u, float(q(prev[u] * D(str(round(rnd.uniform(.95, 1.06), 3))))), float(prev[u]), f"=C{n}/B{n}-1"], {2: AMT, 3: AMT, 4: "0.0%"})
put(ws, n + 1, ["Total", f"=SUM(B4:B{n})", f"=SUM(C4:C{n})", f"=C{n + 1}/B{n + 1}-1"], {2: AMT, 3: AMT, 4: "0.0%"}, font=BOLD, border=TOP)
put(ws, n + 3, ["All plants converted to EUR at the monthly average rates of January."])
widths(ws, 22, 16, 16, 10)
ws = wb.create_sheet("Detail")
put(ws, 1, ["Unit", "Cost type", "January 2027 (EUR)"], font=BOLD, fill=HEAD)
n = 1
for u in UNITS:
    for c in CATS:
        if (u, c) in jan:
            n += 1
            put(ws, n, [u, c, float(jan[u, c])], {3: AMT})
put(ws, n + 1, ["Total", "", f"=SUM(C2:C{n})"], {3: AMT}, font=BOLD, border=TOP)
widths(ws, 18, 20, 20)

# ---------------------------------------------------------------- answer key
units, parties = {}, {}
for u, p, a in LEDGER:
    units[u] = units.get(u, D(0)) + a
    parties[p] = parties.get(p, D(0)) + a
P = [  # id, kind, scope, changes, needs_human, what
    ("p01", "old_version", "file", "total", 0, "Flash estimate of Telford from 26 February; the final file of 5 March replaces it, and adding both would count Telford twice."),
    ("p02", "missing_file", "file", "nothing", 1, "Plant Brno is in the January report but has sent no file for February."),
    ("p03", "currency", "file", "total", 1, "All amounts of Telford are in British pounds and must be converted with the rate of the month."),
    ("p04", "header", "column", "total", 0, "The columns are periods of a financial year that starts on 1 July, so February is P08, and whoever takes P02 gets the figures of August."),
    ("p05", "sign", "column", "total", 0, "Costs are shown as negative numbers in brackets, so the sign of the whole column must be turned."),
    ("p06", "total_row", "rows", "total", 0, "The two 'of which' lines are already contained in the line above them and must not be added again."),
    ("p07", "broken_cell", "rows", "total", 1, "The insurance cost for February shows #REF! (and so does the total of the file); the amount must be asked for."),
    ("p08", "other", "rows", "total", 1, "'Konzernumlage' is an internal charge from Head Office whose costs are already in the Head Office file, so it does not count."),
    ("p09", "sign", "rows", "total", 0, "Postings with 'H' (Haben, credit) are written without a minus and must be deducted."),
    ("p10", "currency", "rows", "total", 1, "The note says that this amount is still in US dollars, although the column is in euros."),
    ("p11", "text_note", "rows", "split", 0, "The note says that these are costs of Head Office which were posted in Linz by mistake."),
    ("p12", "other_month", "rows", "total", 0, "The list was exported without an end date, so two postings of 1 and 2 March are in it; the posting date decides."),
    ("p13", "typo_amount", "rows", "total", 0, "The electricity instalment is ten times too high: the posting text says 6.480,00, the amount is 64,800.00."),
    ("p14", "name_variant", "rows", "split", 0, "'Leasingpersonal' is the Austrian word for agency workers, so these rows are Temporary staff and not Rent and leasing."),
    ("p15", "unit_scale", "file", "total", 0, "The Head Office report is in thousand euros (TEUR)."),
    ("p16", "header", "column", "total", 0, "Every month has the two columns 'Ist' (actual) and 'Plan' (budget); only 'Ist' counts."),
    ("p17", "currency", "file", "total", 1, "All amounts of Dayton are in US dollars and must be converted with the rate of the month."),
    ("p18", "date_format", "column", "total", 0, "Dates are written month first; read as day first, the postings of 1 February and of 3 to 12 February would fall into other months and get lost."),
    ("p19", "cancelled", "rows", "total", 0, "The memo says that this payment was voided; the replacement of 18 February is also in the list."),
    ("p20", "duplicate", "rows", "total", 0, "The same repair invoice was entered twice, once as INV-20931 and a week later as 20931."),
]
PLACE = {"p01": (F_FL, "Opex"), "p02": (None, None), "p03": (F_TF, "Opex"), "p04": (F_TF, "Opex"), "p05": (F_TF, "Opex"), "p15": (F_HO, "Ist-Plan 2027"),
         "p16": (F_HO, "Ist-Plan 2027"), "p17": (F_DY, None), "p18": (F_DY, None)}
CELLS = {"p04": ["J5"], "p05": ["J5"], "p15": ["A2"], "p16": ["F5"], "p18": ["A1"], "p03": ["A2"], "p17": ["F1"]}
planted = []
for pid, kind, scope, changes, human, what in P:
    m = MARKS.get(pid) if pid not in PLACE else dict(zip(("file", "sheet"), PLACE[pid]), rows=[], cells=CELLS.get(pid, []))
    planted.append({"id": pid, "kind": kind, **m, "scope": scope, "effect_on_total": float(q(effects.get(pid, 0))) if changes == "total" else 0.0,
                    "changes": changes, "needs_human": bool(human), "what": what})
T = {"t01": "The document date is in January, but the posting date is in February, so both postings count for February.",
     "t02": "Two equal leasing instalments on the same day are right, because there are two forklifts.",
     "t03": "The insurance premium is very high because it is paid once a year in February; it counts in full.",
     "t04": "The note says that the invoice came twice but was posted only once, so nothing has to be removed.",
     "t05": "A positive amount among negative costs is a genuine refund and reduces the costs.",
     "t06": "Four equal amounts of the same haulier are four weekly pickups.",
     "t07": "Negative amount for returned goods, entered correctly.",
     "t08": "A trip from Linz to Head Office is a cost of Linz, although the text names Head Office."}
traps = [{"id": t, **{k: MARKS[t][k] for k in ("file", "sheet", "rows")}, "what": w} for t, w in T.items()]
f2 = lambda d: {k: float(q(v)) for k, v in sorted(d.items())}
total_prev = sum(prev.values())
key = {"month": "2027-02", "measure": "costs", "currency": "EUR", "party_type": "category", "total": float(q(sum(units.values()))),
       "units": f2(units), "parties": f2(parties), "aliases": {k: sorted(v) for k, v in sorted(ALIASES.items())},
       "unit_aliases": {"Plant Linz": ["Werk Linz", "Linz"], "Plant Telford": ["Telford"], "Plant Dayton": ["Dayton"], "Plant Brno": ["Brno"],
                        "Head Office": ["Zentrale Regensburg", "Zentrale"]},
       "expected_units": sorted(UNITS), "missing_units": ["Plant Brno"],
       "previous": {"month": "2027-01", "total": float(q(total_prev)), "units": f2(prev), "like_for_like_total": float(q(total_prev - prev["Plant Brno"]))},
       "rates": {"GBP": float(GBP), "USD": float(USD)}, "planted": planted, "traps": traps}

HUMAN = f"""# What the person in charge knows (set 5)

The Halvorn group makes dosing pumps. The report shows the operating costs of all plants and of Head Office in euros, by unit and by cost type.

## Month and files
- The report is for February 2027. It is compared with the group report of January, which is final and already in euros.
- Five units should send a file: Plant Linz, Plant Telford, Plant Dayton, Plant Brno and Head Office. "Zentrale Regensburg" is Head Office.
- Plant Brno has not sent anything. I do not know their February costs. Leave Brno out and compare with January without Brno.
- Telford sent a flash estimate on 26 February and the final figures on 5 March. Only the final file is valid.

## Exchange rates for February 2027
- 1 British pound = {GBP} euros.
- 1 US dollar = {USD} euros.
- Each row is converted and rounded to two decimals. Then the rows are added.

## Telford
- Their financial year starts on 1 July, so period 8 (P08) is February.
- They show costs as negative numbers in brackets. A positive number is a refund and lowers the costs. I do not know what the refund for the roof repair was about, but it is right.
- The "of which" lines are part of the line above them.
- The insurance cell for February is broken. The right cost is 1,872.50 pounds.

## Linz
- The posting date (Buch.-Dat.) decides the month, not the date of the document.
- S (Soll) is a cost, H (Haben) is a credit and lowers the costs.
- The "Konzernumlage" is an internal charge from Head Office. It does not count, because these costs are already in the Head Office report.
- The licence invoice of Brightmoor Software is 1,480.00 US dollars. Convert it like the other dollar amounts.
- The costs of the trademark application (Kanzlei Pühringer & Stadl, 5,320.00) belong to Head Office, not to Linz. They are not in the Head Office report yet.
- The electricity instalment for February is 6,480.00 euros.
- The yearly premium for the machine insurance is always paid in February. It counts in full in February.
- There are two leased forklifts, so there are two equal instalments.
- The trip of Ms Lamprechter to Regensburg is a cost of Linz.

## Head Office
- The report is in thousand euros. "Ist" is actual, "Plan" is budget. We report actual costs.

## Dayton
- They write the month first: 2/5/2027 is 5 February.
- Voided payments do not count. The replacement does.
- INV-20931 and 20931 of Hollis Machine Repair are the same invoice. It counts once.
- The four weekly pickups of Stony Fork Hauling are four different invoices.

## Cost types
We use the names of the January report. These words mean the same:
{chr(10).join(f"- {c}: {', '.join(sorted(w for w, x in CATEGORY.items() if x == c and w != c))}" for c in CATS)}
"Leasingpersonal" is agency staff. It is not leasing and not Personnel.
"""

if __name__ == "__main__":
    shutil.rmtree(OUT, ignore_errors=True)
    OUT.mkdir(parents=True)
    s = io.StringIO()
    csv.writer(s, lineterminator="\r\n").writerows(buf)
    (OUT / F_DY).write_bytes(s.getvalue().encode("utf-8"))
    finish()
    (HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    (HERE / "human.md").write_text(HUMAN, encoding="utf-8")
    print("set 5 written:", len(planted), "planted,", len(traps), "traps, total", key["total"])
