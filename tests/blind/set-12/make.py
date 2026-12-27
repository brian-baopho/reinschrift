#!/usr/bin/env python3
"""Set 12: revenue of shops, channels and a subsidiary, March 2027. Creates files/ and key.json, always the same result."""
import csv, datetime as dt, json, random, subprocess, tempfile, zipfile
from collections import defaultdict
from decimal import Decimal as D, ROUND_HALF_UP
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
OUT.mkdir(exist_ok=True)
R = random.Random(1213)
r2 = lambda x: D(str(x)).quantize(D("0.01"), ROUND_HALF_UP)
mar = lambda d: dt.date(2027, 3, d)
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

# ---------------------------------------------------------------- articles: number -> name, English, Konstanz, wholesale, Luzern, in-house fair, shop price incl. VAT, wholesale price, CHF price
ART = {
    "HD-1010": ("Gusspfanne 24 cm", "Cast iron skillet 24 cm", "Gusspf. 24", "Gusspfanne 24cm", "Gusseisenpfanne 24 cm", "Gusspfanne 24", "39.90", "19.50", "41.00"),
    "HD-1012": ("Gusspfanne 28 cm", "Cast iron skillet 28 cm", "Gusspf. 28", "Gusspfanne 28cm", "Gusseisenpfanne 28 cm", "Gusspfanne 28", "49.90", "24.50", "51.00"),
    "HD-1020": ("Schmortopf Gusseisen 4,5 l", "Cast iron casserole 4.5 L", "Schmortopf 4,5 l", "Schmortopf 4,5l", "Brattopf Gusseisen 4,5 l", "Schmortopf", "119.00", "58.00", "122.00"),
    "HD-1105": ("Kochmesser 20 cm", "Chef's knife 20 cm", "Kochmesser 20", "Kochmesser 20cm", "Kochmesser 20 cm", "Kochmesser", "64.90", "31.50", "67.00"),
    "HD-1107": ("Brotmesser 23 cm", "Bread knife 23 cm", "Brotmesser 23", "Brotmesser 23cm", "Brotmesser 23 cm", "Brotmesser", "54.90", "26.80", "56.00"),
    "HD-1109": ("Schälmesser 8 cm", "Paring knife 8 cm", "Schälmesser 8", "Schälmesser 8cm", "Rüstmesser 8 cm", "Schälmesser", "19.90", "9.60", "21.00"),
    "HD-1130": ("Messerblock Buche", "Knife block, beech", "Messerblock", "Messerblock Buche", "Messerblock Buche", "Messerblock", "59.90", "29.40", "62.00"),
    "HD-1201": ("Schneidebrett Eiche klein", "Cutting board oak, small", "Brett Eiche kl.", "Schneidebrett Eiche kl.", "Schneidbrett Eiche klein", "Schneidebrett klein", "24.90", "12.20", "26.00"),
    "HD-1202": ("Schneidebrett Eiche groß", "Cutting board oak, large", "Brett Eiche gr.", "Schneidebrett Eiche gr.", "Schneidbrett Eiche gross", "Schneidebrett groß", "44.90", "22.00", "46.50"),
    "HD-1304": ("Salatschüssel Akazie", "Acacia salad bowl", "Salatschüssel", "Salatschüssel Akazie", "Salatschüssel Akazie", "Salatschüssel", "42.50", "20.80", "44.00"),
    "HD-1402": ("Wasserkessel 1,7 l", "Stovetop kettle 1.7 L", "Wasserkessel", "Wasserkessel 1,7l", "Wasserkessel 1,7 l", "Wasserkessel", "56.90", "27.80", "59.00"),
    "HD-1410": ("Stempelkanne 1,0 l", "French press 1.0 L", "Stempelkanne", "French Press 1,0l", "French Press 1,0 l", "French Press", "34.90", "17.00", "36.00"),
    "HD-1415": ("Handkaffeemühle", "Manual coffee grinder", "Kaffeemühle Hand", "Handkaffeemühle", "Kaffeemühle von Hand", "Handkaffeemühle", "69.90", "34.20", "72.00"),
    "HD-1501": ("Geschirrtuch Leinen 2er-Set", "Linen tea towels, set of 2", "Geschirrtuch 2er", "Geschirrtuch Leinen 2er", "Abtrocknungstuch Leinen 2er-Set", "Geschirrtücher 2er", "22.90", "11.20", "24.00"),
    "HD-1505": ("Kochschürze Canvas", "Canvas apron", "Schürze Canvas", "Kochschürze Canvas", "Kochschürze Canvas", "Kochschürze", "36.90", "18.00", "38.50"),
    "HD-1601": ("Auflaufform Steingut 30 cm", "Stoneware baking dish 30 cm", "Auflaufform 30", "Auflaufform 30cm", "Gratinform Steingut 30 cm", "Auflaufform", "38.90", "19.00", "40.00"),
    "HD-1602": ("Müslischale Steingut 4er-Set", "Stoneware cereal bowls, set of 4", "Müslischalen 4er", "Müslischale 4er-Set", "Müeslischale Steingut 4er-Set", "Müslischalen 4er", "45.90", "22.40", "47.50"),
    "HD-1603": ("Kaffeebecher Steingut", "Stoneware mug", "Becher Steingut", "Kaffeebecher Steingut", "Kaffeebecher Steingut", "Becher Steingut", "14.90", "7.30", "15.50"),
    "HD-1701": ("Pfeffermühle Buche 18 cm", "Pepper mill, beech 18 cm", "Pfeffermühle", "Pfeffermühle 18cm", "Pfeffermühle Buche 18 cm", "Pfeffermühle", "32.90", "16.10", "34.00"),
    "HD-1702": ("Salzmühle Buche 18 cm", "Salt mill, beech 18 cm", "Salzmühle", "Salzmühle 18cm", "Salzmühle Buche 18 cm", "Salzmühle", "32.90", "16.10", "34.00"),
    "HD-1802": ("Küchenwaage digital", "Digital kitchen scale", "Küchenwaage dig.", "Küchenwaage digital", "Küchenwaage digital", "Küchenwaage", "37.90", "18.50", "39.50"),
}
NEW = "HD-1802"   # sold since March, therefore not in the price list
GROSS = {s: D(v[6]) for s, v in ART.items()}
WHOLE, CHF = {s: D(v[7]) for s, v in ART.items()}, {s: D(v[8]) for s, v in ART.items()}
def exact(x):
    """rounds to cents and makes sure that the value does not lie exactly between two cents"""
    assert abs(x * 100 % 1 - D("0.5")) > D("0.0001"), x
    return r2(x)
NET = {s: exact(g / D("1.19")) for s, g in GROSS.items()}
RATE, RATE_FEB, RATE_JAN = D("1.0615"), D("1.0588"), D("1.0571")
ORDER = ["Lübeck", "Jena", "Konstanz", "Onlineshop", "Großhandel", "Luzern"]
units, parties, aliases = {u: D(0) for u in ORDER}, {v[0]: D(0) for v in ART.values()}, defaultdict(set)
planted, traps, totals, row, jobs = [], [], [], {}, []
def book(unit, sku, x):
    units[unit] += x; parties[ART[sku][0]] += x
def named(sku, how):
    if ART[sku][how] != ART[sku][0]: aliases[ART[sku][0]].add(ART[sku][how])
    return ART[sku][how]
def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    planted.append(dict(id=f"p{len(planted) + 1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope,
                        effect_on_total=float(r2(effect)), changes=changes, needs_human=human, what=what))
def trap(file, sheet, rows, what): traps.append(dict(id=f"t{len(traps) + 1:02d}", file=file, sheet=sheet, rows=rows, what=what))
def pieces(low, high): return {s: max(1, round(R.uniform(low, high) * 45 / (float(GROSS[s]) + 12))) for s in ART}
def euro(ws, cols, first, last, fmt="#,##0.00"):
    for r in range(first, last + 1):
        for c in cols: ws[f"{c}{r}"].number_format = fmt

# ---------------------------------------------------------------- workbook of the three shops
F_SHOP = "Filialen März 2027.xlsx"
wb = Workbook(); ge = wb.active; ge.title = "Gesamt"
hl, je, ko, pr, alt = (wb.create_sheet(t) for t in ("Lübeck", "Jena", "Konstanz", "Preise", "Konstanz alt"))
q_hl, q_je, q_ko = pieces(9, 26), pieces(7, 19), pieces(8, 22)
q_ko["HD-1105"] = 13
feb = {u: pieces(a, b) for u, a, b in (("Lübeck", 8, 23), ("Jena", 7, 18), ("Konstanz", 8, 20), ("Pop-up Rostock", 3, 9), ("Onlineshop", 8, 16), ("Marktplatz", 6, 15), ("Großhandel", 60, 130), ("Luzern", 7, 17))}
for v in feb.values(): v.pop(NEW)
tie = lambda x: abs(x * 100 % 1 - D("0.5")) <= D("0.0001")
q_lu = [pieces(7, 17), feb["Luzern"], pieces(8, 19)]
q_lu[0].pop(NEW)
for s in ART:   # quantities whose converted amounts do not lie exactly between two cents
    for q, rate in zip(q_lu, (RATE_JAN, RATE_FEB, RATE)):
        while s in q and (tie(q[s] * CHF[s] * rate) or q is q_lu[2] and tie(sum(k.get(s, 0) for k in q_lu) * CHF[s] * RATE)): q[s] += 1
# Lübeck: prices and revenue include VAT
hl["A1"] = "Filiale Lübeck - Abverkauf März 2027"; hl["A1"].font = Font(bold=True, size=13); hl.merge_cells("A1:F1")
for c, h in enumerate(["Art.-Nr.", "Artikel", "Stk", "VK inkl. MwSt", "Umsatz", "Bem."], 1): hl.cell(3, c, h)
look(hl, 3, 6, "FFF2CC")
gross = D(0)
for r, s in enumerate(ART, 4):
    for c, v in enumerate([s, ART[s][0], q_hl[s], float(GROSS[s]), f"=C{r}*D{r}", {"HD-1601": "Aktion bis 13.03.", "HD-1010": "1 Ausstellungsstück dabei", NEW: "neu im Sortiment"}.get(s)], 1): hl.cell(r, c, v)
    x = q_hl[s] * GROSS[s]; gross += x; book("Lübeck", s, exact(x / D("1.19"))); row["hl" + s] = r
end = 3 + len(ART)
hl.cell(end + 1, 1, "Summe"), hl.cell(end + 1, 5, f"=SUM(E4:E{end})"); look(hl, end + 1, 6); euro(hl, "DE", 4, end + 1); widths(hl, 11, 31, 7, 14, 13, 26)
totals.append(dict(file=F_SHOP, sheet="Lübeck", row=end + 1)); s_hl = end + 1
plant("gross_net", F_SHOP, "Lübeck", list(range(4, end + 1)), ["D3", "E3"], "column", gross - units["Lübeck"], "total", False, "Lübeck multiplies pieces by shop prices including VAT (VK inkl. MwSt), so its revenue column is gross; the other sheets are net.")
# price list, Jena: only article numbers, prices by VLOOKUP, column with the previous month
pr["A1"] = "Preisliste ab 01.01.2027"; pr["A1"].font = BOLD
for c, h in enumerate(["Art.-Nr.", "Artikel", "VK brutto", "VK netto"], 1): pr.cell(3, c, h)
look(pr, 3, 4, "EDEDED")
listed = [s for s in ART if s != NEW]
for r, s in enumerate(listed, 4):
    for c, v in enumerate([s, ART[s][0], float(GROSS[s]), float(NET[s])], 1): pr.cell(r, c, v)
euro(pr, "CD", 4, 3 + len(listed)); widths(pr, 11, 31, 11, 11)
je["A1"] = "Jena 03/27"; je["A1"].font = Font(bold=True, size=12)
for c, h in enumerate(["Art.-Nr.", "Menge", "VK netto", "Umsatz netto", "Vormonat"], 1): je.cell(2, c, h)
look(je, 2, 5)
for r, s in enumerate(ART, 3):
    old = float(feb["Jena"][s] * NET[s]) if s in feb["Jena"] else 0
    for c, v in enumerate([s, q_je[s], f"=VLOOKUP(A{r},Preise!$A$4:$D${3 + len(listed)},4,FALSE)", f"=B{r}*C{r}", old], 1): je.cell(r, c, v)
    book("Jena", s, q_je[s] * NET[s]); row["je" + s] = r
end = 2 + len(ART)
je.cell(end + 1, 1, "Summe"), je.cell(end + 1, 4, f"=SUM(D3:D{end})"), je.cell(end + 1, 5, f"=SUM(E3:E{end})"); look(je, end + 1, 5); euro(je, "CDE", 3, end + 1); widths(je, 11, 8, 11, 14, 12)
totals.append(dict(file=F_SHOP, sheet="Jena", row=end + 1))
r = row["je" + NEW]
plant("broken_cell", F_SHOP, "Jena", [r, end + 1], [f"C{r}", f"D{r}", f"D{end + 1}"], "rows", -q_je[NEW] * NET[NEW], "total", False, f"The digital kitchen scale is not in the price list, so price, revenue and the sum show #N/A; Konstanz has the net price of {NET[NEW]}.")
# Konstanz and the hidden earlier state
def konstanz(ws, title, qty, main):
    ws["A1"], ws["A2"] = "Filiale Konstanz", title
    ws["A1"].font = Font(bold=True, size=13)
    for c, h in enumerate(["Nr.", "Bezeichnung", "verk. Stück", "Nettopreis", "Nettoumsatz", "Bemerkung"], 1): ws.cell(4, c, h)
    look(ws, 4, 6, "D9E1F2")
    for r, s in enumerate(ART, 5):
        for c, v in enumerate([r - 4, named(s, 2), qty[s], float(NET[s]), f"=C{r}*D{r}"], 1): ws.cell(r, c, v)
        if main: row["ko" + s] = r
    last = 4 + len(ART)
    if main:
        last += 1
        for c, v in enumerate([last - 4, "Geschenkgutschein 50 €", 7, 50, f"=C{last}*D{last}"], 1): ws.cell(last, c, v)
        row["gift"] = last
    ws.cell(last + 1, 2, "Summe"), ws.cell(last + 1, 5, f"=SUM(E5:E{last})"); look(ws, last + 1, 6); euro(ws, "DE", 5, last + 1); widths(ws, 5, 27, 11, 11, 13, 30)
    totals.append(dict(file=F_SHOP, sheet=ws.title, row=last + 1))
    return last + 1
s_ko = konstanz(ko, "Verkauf März 2027, Stand 02.04.2027", q_ko, True)
q_alt = {s: max(1, round(n * R.uniform(.55, .75))) for s, n in q_ko.items()}
konstanz(alt, "Verkauf März 2027, Stand 22.03.2027", q_alt, False); alt.sheet_state = "hidden"
for s in ART: book("Konstanz", s, q_ko[s] * NET[s])
r, right = row["koHD-1105"], 13 * NET["HD-1105"]
assert right == D("709.02")
ko[f"E{r}"] = 790.02
ko[f"F{row['koHD-1020']}"] = "inkl. Hausmesse (3 St.)"
plant("typo_amount", F_SHOP, "Konstanz", [r], [f"E{r}"], "rows", D("790.02") - right, "total", False, "13 knives at 54.54 are 709.02, but 790.02 was typed over the formula (two digits swapped).")
plant("other", F_SHOP, "Konstanz", [row["gift"]], [f"B{row['gift']}"], "rows", 350, "total", True, "Seven gift vouchers were sold; a voucher is only revenue when it is used, so the row does not count.")
plant("hidden", F_SHOP, "Konstanz alt", [], [], "sheet", sum(q_alt[s] * NET[s] for s in ART), "total", False, "A hidden sheet holds the state of 22 March for Konstanz; it is an earlier copy of the visible sheet.")
# summary sheet
ge["A1"] = "Filialen gesamt - März 2027"; ge["A1"].font = Font(bold=True, size=14)
for c, h in enumerate(["Filiale", "Umsatz €", "Bemerkung"], 1): ge.cell(3, c, h)
look(ge, 3, 3, "A9D08E")
typed = units["Jena"] - q_je[NEW] * NET[NEW]
for r, (a, b, t) in enumerate([("Lübeck", f"='Lübeck'!E{s_hl}", None), ("Jena", float(typed), "von Hand, Formel ging nicht"), ("Konstanz", f"=Konstanz!E{s_ko}", None), ("Summe", "=SUM(B4:B6)", None)], 4):
    for c, v in enumerate([a, b, t], 1): ge.cell(r, c, v)
look(ge, 7, 3); euro(ge, "B", 4, 7); widths(ge, 14, 14, 30)
as_shown = gross + typed + units["Konstanz"] + D("81.00") + 350
plant("total_row", F_SHOP, "Gesamt", [4, 5, 6], ["B4", "B5", "B6"], "sheet", as_shown, "total", False, "The first sheet only sums up the three shop sheets; effect: its three shop lines are counted as further sales.")
plant("checksum", F_SHOP, "Gesamt", [5], ["B5"], "rows", 0, "nothing", False, "The hand-typed figure for Jena does not match the Jena sheet: the digital kitchen scale is missing in it.")
trap(F_SHOP, "Preise", [], "The sheet is a price list, not sales.")
trap(F_SHOP, "Lübeck", [row["hlHD-1701"], row["hlHD-1702"]], "Pepper mill and salt mill have the same price and nearly the same name, but they are two articles.")
jobs.append((F_SHOP, wb, "Annika Törber", "Annika Törber", "2027-03-22T09:04:00", "2027-04-02T16:47:00"))

# ---------------------------------------------------------------- supplement: in-house fair in Konstanz
F_FAIR, S_FAIR = "Nachtrag Konstanz Hausmesse.xlsx", "20.03."
wb = Workbook(); ws = wb.active; ws.title = S_FAIR
ws["A1"], ws["A2"] = "Hausmesse Konstanz, Samstag 20.03.2027", "Extrakasse, bitte zum Märzumsatz dazurechnen. Preise netto."
ws["A1"].font, ws["A2"].font = Font(bold=True, size=13), Font(italic=True)
for c, h in enumerate(["Bon", "Uhrzeit", "Artikel", "Stück", "Einzelpreis", "Summe"], 1): ws.cell(4, c, h)
look(ws, 4, 6, "FCE4D6")
times = sorted(R.sample(range(600, 1020), 26))
pots, used, r = {5: 1, 17: 2}, set(), 4
for i, t in enumerate(times):
    r += 1
    while True:
        s, n = ("HD-1020", pots[i]) if i in pots else (R.choice([k for k in ART if k != "HD-1020"]), R.choice([1, 1, 1, 2, 2, 3, 4]))
        if (s, n) not in used: used.add((s, n)); break
    for c, v in enumerate([301 + i, dt.time(t // 60, t % 60), named(s, 5), n, float(NET[s]), f"=D{r}*E{r}"], 1): ws.cell(r, c, v)
    ws.cell(r, 2).number_format = "HH:MM"
    if s == "HD-1020": row.setdefault("pots", []).append(r)
    else: book("Konstanz", s, n * NET[s])
ws.cell(r + 1, 1, "Summe"), ws.cell(r + 1, 6, f"=SUM(F5:F{r})"); look(ws, r + 1, 6); euro(ws, "EF", 5, r + 1); widths(ws, 8, 9, 26, 7, 12, 12)
totals.append(dict(file=F_FAIR, sheet=S_FAIR, row=r + 1))
plant("duplicate", F_FAIR, S_FAIR, row["pots"], [f"F{x}" for x in row["pots"]], "rows", 3 * NET["HD-1020"], "total", False, f"The three casseroles sold at the fair are already in the Konstanz sheet (row {row['koHD-1020']}: 'inkl. Hausmesse (3 St.)'); all other rows of the fair come on top.")
trap(F_FAIR, S_FAIR, [], "The file is a supplement that comes on top of the Konstanz sheet, not another version of it.")
jobs.append((F_FAIR, wb, "Oskar Weidlich", "Oskar Weidlich", "2027-03-20T18:22:00", "2027-03-23T08:15:00"))

# ---------------------------------------------------------------- online shop (US export)
F_WEB = "orders_export_2027-03.csv"
web, taken = [], set()
def line(day, s, n, off=0, status=None, note="", tag=None): return dict(day=day, s=s, n=n, off=off, status=status, note=note, tag=tag)
special = [
    [line(5, "HD-1410", 1, note="wanted to cancel, changed her mind, shipped 03/06", tag="kept")],
    [line(9, "HD-1602", 2, tag="twin1")], [line(9, "HD-1602", 2, tag="twin2")],
    [line(4, "HD-1505", 1, tag="sold1")], [line(12, "HD-1304", 2, tag="sold2")],
    [line(15, "HD-1505", -1, status="refunded", tag="back1")], [line(22, "HD-1304", -1, status="refunded", tag="back2")],
    [line(8, "HD-1012", 1, status="cancelled", tag="void1")], [line(18, "HD-1020", 1, tag="first2")], [line(18, "HD-1020", 1, status="cancelled", note="ordered twice by mistake", tag="void2")], [line(26, "HD-1701", 2, status="cancelled", tag="void3")],
    [line(2, "HD-1105", 1, note="test order, payment provider check", tag="test1")], [line(23, "HD-1202", 3, note="test order, please ignore", tag="test2")],
]
for o in special: taken.update((x["day"], x["s"], abs(x["n"])) for x in o)
orders = list(special)
while sum(map(len, orders)) < 128:
    d, o = R.randint(1, 31), []
    for _ in range(R.choice([1, 1, 1, 2, 2, 3])):
        s, n = R.choice(list(ART)), R.choice([1, 1, 1, 2, 2, 4])
        if (d, s, n) in taken or s in [x["s"] for x in o]: continue
        taken.add((d, s, n)); o.append(line(d, s, n))
    if o:
        if R.random() < .12:
            for x in o: x["off"] = 10
        if R.random() < .16: o[0]["note"] = R.choice(["please gift wrap", "leave with neighbour", "birthday present", "call before delivery", "invoice to company, please"])
        orders.append(o)
orders.sort(key=lambda o: o[0]["day"])
no = 58204
for o in orders:
    for x in o: x["id"] = f"W-{no}"; web.append(x)
    no += R.randint(1, 4)
by = {x["tag"]: x for x in web if x["tag"]}
for a, b in (("back1", "sold1"), ("back2", "sold2")): by[a]["note"] = f"refund for {by[b]['id']}"
swapped, usual = D(0), lambda d: "completed" if d < 27 else "shipped"
with open(OUT / F_WEB, "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f, lineterminator="\n")
    w.writerow("order_id,order_date,sku,product_name,qty,unit_price_net,discount_net,line_total_net,vat,status,customer_note".split(","))
    for r, x in enumerate(web, 2):
        off = r2(x["n"] * NET[x["s"]] * x["off"] / 100)
        x["x"] = x["n"] * NET[x["s"]] - off
        w.writerow([x["id"], f"{mar(x['day']):%m/%d/%Y}", x["s"], named(x["s"], 1), x["n"], NET[x["s"]], off if off else "0.00", x["x"], r2(x["x"] * D("0.19")), x["status"] or usual(x["day"]), x["note"]])
        if x["tag"]: row[x["tag"]] = r
        if (x["tag"] or "")[:4] in ("void", "test"): continue
        book("Onlineshop", x["s"], x["x"])
        if x["day"] <= 12 and x["day"] != 3: swapped += x["x"]
voids, tests = [row[f"void{i}"] for i in (1, 2, 3)], [row["test1"], row["test2"]]
plant("date_format", F_WEB, None, list(range(2, len(web) + 2)), [], "column", -swapped, "total", False, "The dates are in US order (month/day/year); effect: read day first, the orders from 1 to 12 March except the 3rd fall into other months.")
plant("cancelled", F_WEB, None, voids, [], "rows", sum(by[f"void{i}"]["x"] for i in (1, 2, 3)), "total", False, "Three order lines have the status 'cancelled' but still show an amount.")
plant("text_note", F_WEB, None, tests, [], "rows", by["test1"]["x"] + by["test2"]["x"], "total", False, "Two orders are test orders according to the note, although their status is normal.")
trap(F_WEB, None, [row["twin1"], row["twin2"]], "Two different orders on the same day for the same article and quantity; both count.")
trap(F_WEB, None, [row["back1"], row["back2"]], "Genuine refunds with correct negative amounts.")
trap(F_WEB, None, [row["kept"]], "The customer wanted to cancel but kept the order; it was shipped and counts.")

# ---------------------------------------------------------------- wholesale (semicolons, Windows-1252)
F_WS = "Großhandel_Lieferungen_März.csv"
SHOPS = ["Haushaltswaren Plöger-Thamm", "Kochschule Seestern", "Hofladen Brookmühle", "Concept Store Wattenblick", "Geschenkhaus Marquering", "Küchenstudio Ostertag & Rehm", "Landhandel Grübling"]
notes, wsale, seen = [], [], set()
def supply(day, who, items, note="", tag=None): return dict(day=day, who=who, items=items, note=note, tag=tag)
deliver = [
    supply(4, "Haushaltswaren Plöger-Thamm", [("HD-1601", 36), ("HD-1603", 48)], tag="ref1"),
    supply(9, "Geschenkhaus Marquering", [("HD-1501", 60), ("HD-1505", 24)], tag="double"),
    supply(11, "Hofladen Brookmühle", [("HD-1602", 24)], tag="ref2"),
    supply(12, "Küchenstudio Ostertag & Rehm", [("HD-1602", 48), ("HD-1701", 64), ("HD-1020", 24)], "Liste vom Außendienst", "points"),
    supply(16, "Filiale Jena", [("HD-1012", 20)], "Umlagerung, kein Verkauf", "move"),
    supply(17, "Hotelgruppe Vierlinden", [("HD-1603", 1440)], "Rahmenauftrag 2027, 12 Häuser", "big"),
    supply(18, "Haushaltswaren Plöger-Thamm", [("HD-1601", 6)], tag="ret1"),
    supply(25, "Hofladen Brookmühle", [("HD-1602", 4)], tag="ret2"),
    supply(31, "Landhandel Grübling", [("HD-1010", 30)], "Ware geht erst am 02.04. raus", "late"),
]
for o in deliver: seen.update((o["who"], s) for s, _ in o["items"])
while sum(len(o["items"]) for o in deliver) < 52:
    d, who, items = R.choice([k for k in range(1, 31) if mar(k).weekday() < 5 and k not in (26, 29)]), R.choice(SHOPS), []
    for s in R.sample(list(ART), R.choice([1, 2, 2, 3])):
        if (who, s) not in seen: seen.add((who, s)); items.append((s, R.choice([6, 8, 10, 12, 15, 18, 20, 24, 30, 36])))
    if items: deliver.append(supply(d, who, items, R.choice(["", "", "", "", "Selbstabholer", "per Spedition", "Anlieferung bis 10 Uhr"])))
deliver.sort(key=lambda o: o["day"])
for i, o in enumerate(deliver): o["no"] = f"LS-27-{301 + i:04d}"
by = {o["tag"]: o for o in deliver if o["tag"]}
by["ret1"]["note"], by["ret2"]["note"] = f"Retoure zu {by['ref1']['no']}, Glasur beschädigt", f"Retoure zu {by['ref2']['no']}, Bruch beim Transport"
again = dict(by["double"], tag="double2")
deliver.insert(deliver.index(by["big"]) + 3, again)
lines, cost = [], defaultdict(D)
for o in deliver:
    for s, n in o["items"]:
        x = n * WHOLE[s]; cost[o["tag"]] += x
        t = [f"{n * WHOLE[s]:,.2f}", str(WHOLE[s])] if o["tag"] == "points" else [de(x), de(WHOLE[s])]
        lines.append([o["no"], f"{mar(o['day']):%d.%m.%Y}", o["who"], named(s, 3), n, t[1], t[0], o["note"]])
        row.setdefault(o["tag"], []).append(3 + len(lines))
        if o["tag"] in ("ret1", "ret2"): book("Großhandel", s, -x)
        elif o["tag"] not in ("double2", "move", "late"): book("Großhandel", s, x)
with open(OUT / F_WS, "w", encoding="cp1252", newline="") as f:
    w = csv.writer(f, delimiter=";", lineterminator="\r\n")
    w.writerows([["Großhandel - Lieferungen März 2027", *[""] * 7], [""] * 8, ["LS-Nr.", "Datum", "Kunde", "Artikel", "Menge", "EP €", "Betrag €", "Bemerkung"], *lines])
plant("sign", F_WS, None, row["ret1"] + row["ret2"], [], "rows", 2 * (cost["ret1"] + cost["ret2"]), "total", False, "Two returned deliveries (Retoure) are entered with positive amounts; they must be subtracted.")
plant("duplicate", F_WS, None, row["double"] + row["double2"], [], "rows", cost["double2"], "total", False, f"Delivery note {by['double']['no']} with both of its lines is in the list twice; it counts once.")
plant("number_format", F_WS, None, row["points"], [], "rows", -cost["points"], "total", False, "Three lines from the field service use English notation (1,075.20) in a file with German notation; effect: they are skipped.")
plant("text_note", F_WS, None, row["move"], [], "rows", cost["move"], "total", False, "The goods went to our own shop in Jena (Umlagerung, kein Verkauf): a stock transfer, not a sale.")
plant("other_month", F_WS, None, row["late"], [], "rows", cost["late"], "total", True, "The delivery note is dated 31 March, but the goods only leave on 2 April; by the rule of the person in charge that is an April sale.")
trap(F_WS, None, row["big"], "A really large order: 1,440 mugs for a hotel group; quantity times price fits.")

# ---------------------------------------------------------------- Luzern (CHF, months as columns)
F_LU, S_LU = "Luzern Verkauf Q1 2027.xlsx", "Q1"
wb = Workbook(); ws = wb.active; ws.title = S_LU
ws["A1"], ws["A2"] = "Holm & Distel Schweiz AG, Luzern", "Verkauf 1. Quartal 2027, Beträge in CHF exkl. MWST"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=13), Font(size=10)
for a, h in (("A4", "Artikel"), ("B4", "Januar"), ("D4", "Februar"), ("F4", "März"), ("H4", "Quartal")): ws[a] = h
for a in ("A4:A5", "B4:C4", "D4:E4", "F4:G4"): ws.merge_cells(a)
for c, h in zip("BCDEFGH", ["Stk.", "CHF", "Stk.", "CHF", "Stk.", "CHF", "CHF"]): ws[f"{c}5"] = h
look(ws, 4, 8, "F4B084"), look(ws, 5, 8, "F4B084")
quarter = D(0)
for r, s in enumerate(ART, 6):
    n = [q.get(s, 0) for q in q_lu]
    for c, v in enumerate([named(s, 4), *[v for k in n for v in (k, float(k * CHF[s]))], f"=C{r}+E{r}+G{r}"], 1): ws.cell(r, c, v)
    book("Luzern", s, exact(n[2] * CHF[s] * RATE)); quarter += exact(sum(n) * CHF[s] * RATE)
end = 5 + len(ART)
ws.cell(end + 1, 1, "Total")
for c in "BCDEFGH": ws[f"{c}{end + 1}"] = f"=SUM({c}6:{c}{end})"
look(ws, end + 1, 8); euro(ws, "CEGH", 6, end + 1); widths(ws, 32, 7, 11, 7, 11, 7, 11, 12); ws.freeze_panes = "B6"
totals.append(dict(file=F_LU, sheet=S_LU, row=end + 1))
francs = sum(q_lu[2][s] * CHF[s] for s in ART)
plant("currency", F_LU, S_LU, [2, 5], ["A2", "G5"], "file", francs - units["Luzern"], "total", True, "Luzern reports in Swiss francs; the March rate is only known to the person in charge.")
plant("header", F_LU, S_LU, [4, 5], ["F4", "G5", "H4"], "column", quarter - units["Luzern"], "total", False, "Months are columns with a two-line header (pieces and francs per month); only the CHF column under März counts; effect: the quarter column at the end is taken.")
jobs.append((F_LU, wb, "Reto Zgraggen", "Reto Zgraggen", "2027-02-01T10:11:00", "2027-04-01T17:30:00"))

# ---------------------------------------------------------------- report of the previous month
F_FEB = "Umsatzbericht Februar 2027.xlsx"
price = {"Lübeck": lambda s, n: exact(n * GROSS[s] / D("1.19")), "Großhandel": lambda s, n: n * WHOLE[s], "Luzern": lambda s, n: exact(n * CHF[s] * RATE_FEB)}
value = {u: {s: price.get(u, lambda s, n: n * NET[s])(s, n) for s, n in v.items()} for u, v in feb.items()}
prev = {u: sum(v.values()) for u, v in value.items()}
jan_lu = sum(exact(n * CHF[s] * RATE_JAN) for s, n in q_lu[0].items())
wb = Workbook(); ws = wb.active; ws.title = "Kanäle"; ar = wb.create_sheet("Artikel")
ws["A1"], ws["A2"] = "Umsatzbericht Februar 2027", "netto in EUR, Luzern umgerechnet mit 1 CHF = 1,0588 EUR (Februar)"
ws["A1"].font, ws["A2"].font = Font(bold=True, size=14), Font(italic=True, size=9)
for c, h in enumerate(["Kanal", "Januar 2027", "Februar 2027", "Differenz", "Bemerkung"], 1): ws.cell(4, c, h)
look(ws, 4, 5, "C9C9C9")
LABEL = {"Lübeck": "Filiale Lübeck", "Jena": "Filiale Jena", "Konstanz": "Filiale Konstanz", "Luzern": "Luzern (CH)"}
for r, u in enumerate(prev, 5):
    for c, v in enumerate([LABEL.get(u, u), float(jan_lu if u == "Luzern" else r2(prev[u] * D(R.randint(90, 112)) / 100)), float(prev[u]), f"=C{r}-B{r}", "Mietvertrag endet am 28.02." if u == "Pop-up Rostock" else None], 1): ws.cell(r, c, v)
    row["feb" + u] = r
r += 1
ws.cell(r, 1, "Gesamt")
for c in "BCD": ws[f"{c}{r}"] = f"=SUM({c}5:{c}{r - 1})"
look(ws, r, 5); euro(ws, "BCD", 5, r); widths(ws, 20, 14, 14, 13, 28)
ar["A1"] = "Umsatz Februar 2027 nach Artikeln, alle Kanäle, netto in EUR"; ar["A1"].font = BOLD
for c, h in enumerate(["Art.-Nr.", "Artikel", "Februar 2027"], 1): ar.cell(3, c, h)
look(ar, 3, 3, "C9C9C9")
for k, s in enumerate(listed, 4):
    for c, v in enumerate([s, ART[s][0], float(sum(v[s] for v in value.values()))], 1): ar.cell(k, c, v)
k += 1
ar.cell(k, 1, "Gesamt"), ar.cell(k, 3, f"=SUM(C4:C{k - 1})"); look(ar, k, 3); euro(ar, "C", 4, k); widths(ar, 11, 31, 14)
totals += [dict(file=F_FEB, sheet="Kanäle", row=r), dict(file=F_FEB, sheet="Artikel", row=k)]
jobs.append((F_FEB, wb, "Henrike Aschoff", "Henrike Aschoff", "2027-03-04T08:52:00", "2027-03-05T12:20:00"))
plant("missing_file", None, None, [], [], "file", 0, "nothing", True, "The marketplace (Marktplatz) is in the February report but sent nothing for March; the total is incomplete and February must be compared without it.")
plant("name_variant", F_LU, S_LU, [r for r, s in enumerate(ART, 6) if ART[s][4] != ART[s][0]], [], "rows", 0, "split", True, "Articles have other names here (Rüstmesser, Abtrocknungstuch, Gratinform, Brattopf, French Press ...); the online shop uses English names, Konstanz and wholesale use short forms, see aliases.")
trap(F_FEB, "Kanäle", [row["febPop-up Rostock"]], "The pop-up shop in Rostock closed at the end of February, so no file is missing for it; it only drops out of the comparison.")

finish(jobs)
fl = lambda d: {k: float(v) for k, v in d.items()}
key = dict(month="2027-03", measure="revenue", currency="EUR", party_type="product", total=float(sum(units.values())), units=fl(units), parties=fl(parties),
           aliases={v[0]: sorted(aliases[v[0]] | {s}) for s, v in ART.items()},
           unit_aliases={"Lübeck": ["Filiale Lübeck"], "Jena": ["Filiale Jena", "Jena 03/27"], "Konstanz": ["Filiale Konstanz"], "Onlineshop": ["orders_export"], "Luzern": ["Luzern (CH)", "Holm & Distel Schweiz AG, Luzern"]},
           expected_units=[*ORDER, "Marktplatz"], missing_units=["Marktplatz"],
           previous=dict(month="2027-02", total=float(sum(prev.values())), units=fl(prev), like_for_like_total=float(sum(prev[u] for u in ORDER))),
           rates={"CHF": float(RATE)}, planted=planted, traps=traps, ordinary_total_rows=totals + [dict(file=F_SHOP, sheet="Gesamt", row=7)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(len(planted), "planted,", len(traps), "traps, total", key["total"])
