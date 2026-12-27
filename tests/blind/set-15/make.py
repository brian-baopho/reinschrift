#!/usr/bin/env python3
"""set-15: revenue of the shops and channels of a coffee roaster, January 2027. Creates files/ and key.json."""
import csv, json, os, random, subprocess, tempfile, zipfile
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter as L

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
R = random.Random(1512)
D = date
NUM = "#,##0.00"
CHF = 10672                                    # January, ten-thousandths of a euro

# ---------- helpers ----------
def rnd(n, d):
    """n / d rounded to a whole cent; exactly half a cent is not allowed."""
    q, rest = divmod(abs(n), d); assert 2 * rest != d, (n, d)
    return (q + (2 * rest > d)) * (1 if n >= 0 else -1)
def net(cents, vat): return rnd(cents * 100, 100 + vat)
def eur(cents): return rnd(cents * CHF, 10000)
def e(cents): return round(cents / 100, 2)
def de(cents): return f"{cents / 100:,.2f}".replace(",", "_").replace(".", ",").replace("_", ".")
def fr(cents): return "Fr. " + f"{cents / 100:,.2f}".replace(",", "'").replace(".00", ".–")

def line(ws, r, values, bold=False, fill=None, color=None, fmt=None, top=False, font="Calibri", size=11, italic=False):
    for c, v in enumerate(values, 1):
        x = ws.cell(r, c, v)
        x.font = Font(name=font, size=size, bold=bold, color=color, italic=italic)
        if fill: x.fill = PatternFill("solid", fgColor=fill)
        if top: x.border = Border(top=Side(style="thin", color="808080"))
        if fmt and c in fmt: x.number_format = fmt[c]

def widths(ws, ws_widths):
    for i, w in enumerate(ws_widths, 1): ws.column_dimensions[L(i)].width = w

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

# ---------- products: name | till of Lübeck | marketplace | Luzern | VAT | price with VAT in cents | pieces a month in a normal shop ----------
LIST = """Espresso Leuchtfeuer 1 kg|ESP LEUCHTF 1KG|Leuchtfeuer Espresso Beans 1 kg||7|2590|85
Espresso Leuchtfeuer 250 g|ESP LEUCHTF 250G|Leuchtfeuer Espresso Beans 250 g||7|790|140
Espresso Nachtwache 1 kg|ESP NACHTW 1KG|Nachtwache Espresso Beans 1 kg||7|2790|48
Espresso Nachtwache 250 g|ESP NACHTW 250G|||7|850|90
Filterkaffee Morgendeich 500 g|FILTERK MORGEND 500G|Morgendeich Filter Coffee 500 g||7|1390|95
Filterkaffee Morgendeich 250 g|FILTERK MORGEND 250G|||7|750|70
Äthiopien Sidama 250 g|ÄTHIOP SIDAMA 250G|Ethiopia Sidama 250 g||7|990|52
Kolumbien Huila 250 g|KOLUMB HUILA 250G|Colombia Huila 250 g||7|950|46
Guatemala Antigua 250 g|GUATEM ANTIGUA 250G|||7|950|38
Entkoffeiniert Flaute 250 g|ENTKOFF FLAUTE 250G|Decaf Flaute 250 g|Koffeinfrei Flaute 250 g|7|890|44
Hausmischung Kombüse 500 g|HAUSM KOMBÜSE 500G|House Blend Kombüse 500 g||7|1190|110
Trinkschokolade Zartbitter 300 g|TRINKSCHOKO ZARTB 300G|Dark Drinking Chocolate 300 g|Schoggipulver dunkel 300 g|7|850|36
Geschenkset Kombüse|GESCHENKSET KOMBÜSE|Gift Set Kombüse||19|3990|9
Handfilter Porzellan Größe 2|HANDFILTER PORZ GR2|Porcelain Dripper Size 2|Porzellanfilter Grösse 2|19|2490|14
Filterpapier Größe 2, 100 Stück|FILTERPAP GR2 100ST||Filterpapier Grösse 2, 100 Stk.|19|390|48
Filterpapier Größe 4, 100 Stück|FILTERPAP GR4 100ST||Filterpapier Grösse 4, 100 Stk.|19|450|62
Espressotasse Klippe 80 ml|ESPR-TASSE KLIPPE 80ML|Espresso Cup Klippe 80 ml||19|1290|22
Becher Klippe 300 ml|BECHER KLIPPE 300ML|Mug Klippe 300 ml||19|1690|19
Handmühle Takel|HANDMÜHLE TAKEL|Hand Grinder Takel|Kaffeemühle Takel|19|8900|3
French Press 1 l|FRENCH PRESS 1L|||19|3490|7
Milchkännchen 350 ml|MILCHKÄNNCHEN 350ML|Milk Jug 350 ml|Milchkrug 350 ml|19|2290|6
Vorratsdose 500 g|VORRATSDOSE 500G|Storage Tin 500 g|Kaffeebüchse 500 g|19|1490|11
Kaffeewaage|KAFFEEWAAGE|Coffee Scale||19|4900|4
Espressokocher 4 Tassen|ESPR-KOCHER 4T|Moka Pot 4 Cups|Mokkakanne 4 Tassen|19|3990|8
Reinigungstabletten 100 Stück|REINIG-TABL 100ST|Cleaning Tablets 100 pcs|Reinigungstabletten 100 Stk.|19|1890|12
Thermobecher 350 ml|THERMOBECHER 350ML|Travel Mug 350 ml||19|2790|10"""
P = {}
for s in LIST.split("\n"):
    a = s.split("|"); P[a[0]] = dict(till=a[1], en=a[2] or a[0], ch=a[3] or a[0], vat=int(a[4]), price=int(a[5]), n=int(a[6]))
live, before, used, pos = [], [], {}, {}        # (unit, product, cents) of January and December; spellings; rows of the planted problems
def count(unit, p, now, dec, shown):
    used.setdefault(p, set()).add(shown)
    if now is not None: live.append((unit, p, now))
    if dec is not None: before.append((unit, p, dec))
def note(tag, r): pos.setdefault(tag, []).append(r)
def pieces(p, scale):
    """Pieces sold in January and in December (Christmas: more presents, more of everything)."""
    q = max(1, round(P[p]["n"] * scale * R.uniform(.8, 1.2)))
    f = 6 if p.startswith("Geschenk") else 2 if P[p]["vat"] == 19 and "papier" not in p and "tabletten" not in p else 1.25
    return q, max(1, round(q * f * R.uniform(.9, 1.1)))

# ---------- Lübeck: till report, Windows-1252, semicolons, with VAT ----------
FL = "Kassenbericht_Luebeck_2027-01.csv"
rows = [["Rösterei Ankerwinde", "Filiale 01 Lübeck"], ["Kassenbericht Januar 2027"], ["Alle Umsätze in €, inkl. MwSt."], [], ["Art.-Nr.", "Artikel", "MwSt", "Menge", "Umsatz", "Umsatz VM", "Umsatz VJ"]]
lub, sums = [], []
for group, name, vat in ((10, "KAFFEE UND KAKAO", 7), (20, "ZUBEHÖR", 19), (90, "SONSTIGES", 0)):
    block = []
    if vat:
        for i, (p, x) in enumerate((p, x) for p, x in P.items() if x["vat"] == vat):
            q, qd = pieces(p, 1.3); block.append((f"{group * 100 + 5 * (i + 1)}", x["till"], vat, q, q * x["price"], qd * x["price"], max(1, round(q * R.uniform(.82, 1.08))) * x["price"], p))
    else: block.append(("9001", "GUTSCHEIN VERKAUF", 0, 19, 64500, 218000, 58000, None))
    for nr, till, v, q, now, dec, last, p in block:
        rows.append([nr, till, v, f"{q:,}".replace(",", "."), de(now), de(dec), de(last)])
        if p: count("Lübeck", p, net(now, v), net(dec, v), till); lub.append((now, net(now, v)))
        else: voucher = now; note("voucher", len(rows))
    s = [sum(b[i] for b in block) for i in (3, 4, 5, 6)]; sums.append(s)
    rows.append([f"WG {group}", name, "", f"{s[0]:,}".replace(",", "."), *map(de, s[1:])]); note("wg", len(rows))
s = [sum(x[i] for x in sums) for i in range(4)]
rows.append(["GESAMT", "", "", f"{s[0]:,}".replace(",", "."), *map(de, s[1:])]); note("wg", len(rows)); printed = 2 * s[1]
(OUT / FL).write_bytes("".join(";".join(map(str, r + [""] * (7 - len(r)))) + "\r\n" for r in rows).encode("cp1252"))
stamp(FL, "2027-02-01T17:42:00")

# ---------- Kiel and Husum: one workbook, one sheet each, an overview and a hidden old state ----------
FK = "Shops_Kiel_Husum_Jan27.xlsx"
wb = Workbook(); top = wb.active; top.title = "Übersicht"
REM = {"Espresso Nachtwache 250 g": "neue Röstung seit 11.01.", "Thermobecher 350 ml": "Restposten", "Geschenkset Kombüse": "Aktion nach Weihnachten", "Kaffeewaage": "Vorführgerät steht im Laden"}
REMH = {"Filterkaffee Morgendeich 250 g": "eine Woche ausverkauft", "Handfilter Porzellan Größe 2": "Umtausch gegen Größe 4 geht nicht"}
def shop(title, rows, total):
    ws = wb.create_sheet(title.split(" – ")[0].replace("Shop ", "") if "Stand" not in title else "Kiel (alt)")
    line(ws, 1, [title], bold=True, size=14); ws.merge_cells("A1:E1")
    line(ws, 3, ["Artikel", "Stück", "Umsatz netto Januar", "Umsatz netto Dezember", "Bemerkung"], bold=True, fill="DDEBF7")
    for r, x in enumerate(rows, 4): line(ws, r, x, fmt={2: "#,##0", 3: NUM, 4: NUM})
    line(ws, r + 1, ["Summe", f"=SUM(B4:B{r})", total or f"=SUM(C4:C{r})", f"=SUM(D4:D{r})"], bold=True, fmt={2: "#,##0", 3: NUM, 4: NUM}, top=True)
    widths(ws, [34, 9, 21, 23, 34]); ws.freeze_panes = "A4"
    return ws, r + 1
kiel, old = [], []
for r, p in enumerate(P, 4):
    x = P[p]; q, qd = pieces(p, 1)
    if p == "Handmühle Takel": q = 3
    now, dec, q_old = net(q * x["price"], x["vat"]), net(qd * x["price"], x["vat"]), max(1, round(q * .68))
    shown = now
    if p == "Handmühle Takel": shown = 224370; assert now == 22437; note("grinder", r)
    if p.startswith("Filterpapier"): note("sizes", r)
    kiel.append([p, q, e(shown), e(dec), REM.get(p)]); old.append([p, q_old, e(net(q_old * x["price"], x["vat"])), e(dec), None]); count("Kiel", p, now, dec, p)
hus = []
for r, p in enumerate((p for p in P if p not in ("Kaffeewaage", "Milchkännchen 350 ml", "Guatemala Antigua 250 g", "Reinigungstabletten 100 Stück")), 4):
    x = P[p]; q, qd = pieces(p, .45); now, dec = net(q * x["price"], x["vat"]), net(qd * x["price"], x["vat"])
    hus.append([p, q, e(now), e(dec), REMH.get(p)]); count("Husum", p, now, dec, p)
hus_sum = sum(round(x[2] * 100) for x in hus); hus_typed = hus_sum + 11835
assert all(round(x[2] * 100) not in (11835, 23670) for x in hus)
_, rk = shop("Shop Kiel – Januar 2027", kiel, None); _, rh = shop("Shop Husum – Januar 2027", hus, e(hus_typed)); note("typed", rh)
ws, _ = shop("Shop Kiel – Januar 2027, Stand 22.01.", old, None); ws.sheet_state = "hidden"
line(top, 1, ["Shops Nord – Umsatz netto in €"], bold=True, size=14); line(top, 3, ["Shop", "Januar 2027", "Dezember 2026", "Veränderung"], bold=True, fill="DDEBF7")
G = {2: NUM, 3: NUM, 4: "0.0%"}
for r, (name, n) in enumerate((("Kiel", rk), ("Husum", rh)), 4): line(top, r, [name, f"={name}!C{n}", f"={name}!D{n}", f"=B{r}/C{r}-1"], fmt=G); note("overview", r)
line(top, 6, ["Summe", "=B4+B5", "=C4+C5", "=B6/C6-1"], bold=True, fmt=G, top=True); note("overview", 6); widths(top, [34, 16, 16, 13])
kiel_printed = sum(round(x[2] * 100) for x in kiel); old_sum = sum(round(x[2] * 100) for x in old); wb.save(OUT / FK)

# ---------- online shop: English export, decimal point; downloaded twice ----------
FO, FO2 = "onlineshop_products_2027-01.csv", "onlineshop_products_2027-01 (1).csv"
blank, onl = "Kolumbien Huila 250 g", 0
with open(OUT / FO, "w", encoding="utf-8", newline="") as f:
    w = csv.writer(f); w.writerow("sku,title,units,gross_sales,discounts,returns,net_sales,vat,total_sales,net_sales_prev_month".split(","))
    for r, p in enumerate(P, 2):
        x = P[p]; q, qd = pieces(p, 1.7); gross = net(q * x["price"], x["vat"]); disc = -rnd(gross * R.choice([0, 13, 21, 34, 47]) * 2 + 1, 2000)
        back = -net(R.choice([0, 0, 1, 2]) * x["price"], x["vat"]); n = gross + disc + back; vat = rnd(n * x["vat"] * 2 + 1, 200); dec = net(qd * x["price"], x["vat"]) - rnd(qd * x["price"] * 2 + 1, 80)
        w.writerow([f"AW-{1003 + 7 * r}", p, q, f"{e(gross):.2f}", f"{e(disc):.2f}", f"{e(back):.2f}", "" if p == blank else f"{e(n):.2f}", f"{e(vat):.2f}", f"{e(n + vat):.2f}", f"{e(dec):.2f}"])
        if p == blank: note("blank", r); blank_net = n
        onl += n; count("Online Shop", p, n, dec, p)
(OUT / FO2).write_bytes((OUT / FO).read_bytes()); stamp(FO, "2027-02-02T07:31:00"); stamp(FO2, "2027-02-02T07:33:00")

# ---------- marketplace: one row per order, new channel, English ----------
FM = "Marketplace orders January.xlsx"
sold = [p for p in P if P[p]["en"] != p]; buy = [P[p]["n"] ** .5 for p in sold]
orders = []
for d in sorted(D(2027, 1, 1) + timedelta(R.randint(2, 30)) for _ in range(54)):
    p = R.choices(sold, buy)[0]; orders.append(dict(d=d, p=p, q=R.choice([1, 1, 1, 1, 2, 2, 3] if P[p]["price"] > 1200 else [1, 2, 2, 3, 4]), to=R.choice("DE DE DE DE AT NL DK".split()), st="Delivered", note=None, tag=None))
    if d.day > 28: orders[-1]["st"] = "Shipped"
def order(d, p, q, to, st="Delivered", note=None, tag=None): return dict(d=D(2027, *d), p=p, q=q, to=to, st=st, note=note, tag=tag)
orders += [order((1, 12), "Espresso Leuchtfeuer 1 kg", 2, "DE", tag="twin"), order((1, 12), "Espresso Leuchtfeuer 1 kg", 2, "DE", tag="twin"),
           order((1, 8), "Handmühle Takel", 1, "AT", "Cancelled", tag="cancelled"), order((1, 19), "Geschenkset Kombüse", 3, "DE", "Cancelled", tag="cancelled"), order((1, 26), "Espresso Nachtwache 1 kg", 2, "NL", "Cancelled", tag="cancelled"),
           order((1, 14), "Kaffeewaage", 1, "DE", note="our own test purchase, money went back", tag="test"), order((1, 21), "Espressokocher 4 Tassen", 2, "DE", tag="copy"),
           order((2, 1), "Filterkaffee Morgendeich 500 g", 4, "DE", "Shipped", tag="february")]
orders.sort(key=lambda o: o["d"]); no = 4180
for o in orders: no += R.randint(1, 9); o["id"] = f"MP-27-{no:06d}"
for i, t in ((6, "gift wrap"), (17, "customer asked for an invoice"), (28, "left with neighbour"), (41, "gift wrap"), (50, "sent to a parcel shop")):
    while orders[i]["tag"]: i += 1
    orders[i]["note"] = t
src = next(i for i, o in enumerate(orders) if o["tag"] == "copy"); orders.insert(src + 7, dict(orders[src], tag="copy"))
wb = Workbook(); ws = wb.active; ws.title = "Orders"; CENT = {6: NUM, 7: NUM, 8: NUM, 9: NUM, 2: "DD MMM YYYY"}
line(ws, 1, ["Marketplace orders January 2027"], bold=True, font="Arial", size=13); line(ws, 2, ["Our marketplace shop opened on 1 January 2027. All amounts in EUR without VAT."], font="Arial", size=9, italic=True)
line(ws, 4, ["Order ID", "Order date", "Ship to", "Item", "Qty", "Unit price", "Item total", "Commission 15%", "Payout", "Status", "Note"], bold=True, fill="FFF2CC", font="Arial", size=10)
for r, o in enumerate(orders, 5):
    x = P[o["p"]]; unit = net(x["price"] + 100, x["vat"]); o["c"], o["row"] = o["q"] * unit, r
    line(ws, r, [o["id"], o["d"], o["to"], x["en"], o["q"], e(unit), f"=E{r}*F{r}", f"=ROUND(G{r}*0.15,2)", f"=G{r}-H{r}", o["st"], o["note"]], fmt=CENT, font="Arial", size=10)
    if o["tag"]: note(o["tag"], r)
    if o["tag"] in (None, "twin") or o["tag"] == "copy" and len(pos["copy"]) == 1: count("Marketplace", o["p"], o["c"], None, x["en"])
    else: used.setdefault(o["p"], set()).add(x["en"])
widths(ws, [15, 13, 9, 34, 6, 11, 11, 17, 11, 11, 40]); ws.freeze_panes = "A5"; ws.auto_filter.ref = f"A4:K{r}"; wb.save(OUT / FM)
def of(tag): return [o["c"] for o in orders if o["tag"] == tag]

# ---------- Gastro: one row per customer and product, quantity times price ----------
FG = "Gastro Umsatz Jan 2027.xlsx"
GASTRO = """Hotelgruppe Wattenhus: Espresso Leuchtfeuer 1 kg 84 96; Hausmischung Kombüse 500 g 110 120; Entkoffeiniert Flaute 250 g 30 36; Trinkschokolade Zartbitter 300 g 24 40; Becher Klippe 300 ml 1200 0
Seminarhaus Gut Rohrbeck: Hausmischung Kombüse 500 g 60 40; Filterkaffee Morgendeich 500 g 45 30; Filterpapier Größe 4, 100 Stück 20 10; Entkoffeiniert Flaute 250 g 12 8
Café Klönstuv: Espresso Nachtwache 1 kg 22 26; Trinkschokolade Zartbitter 300 g 18 24; Espressokocher 4 Tassen 24 0; Milchkännchen 350 ml 4 0
Bistro Lüttenort: Espresso Leuchtfeuer 1 kg 36 44; Espressotasse Klippe 80 ml 24 0; Reinigungstabletten 100 Stück 3 3
Kantine Reederei Mommsen: Filterkaffee Morgendeich 500 g 90 75; Hausmischung Kombüse 500 g 80 65; Filterpapier Größe 4, 100 Stück 30 25; Vorratsdose 500 g 6 0
Restaurant Schleiblick: Espresso Leuchtfeuer 1 kg 48 52; Entkoffeiniert Flaute 250 g 16 20; Espressotasse Klippe 80 ml 0 36; Reinigungstabletten 100 Stück 2 4
Bäckerei Thaysen: Espresso Leuchtfeuer 1 kg 60 66; Filterkaffee Morgendeich 500 g 54 60; Trinkschokolade Zartbitter 300 g 30 42; French Press 1 l -6 18
Pension Deichkrone: Hausmischung Kombüse 500 g 24 18; Filterkaffee Morgendeich 500 g 18 15; Handfilter Porzellan Größe 2 4 0; Filterpapier Größe 2, 100 Stück 10 8
Café Backbord: Espresso Nachtwache 1 kg 40 48; Äthiopien Sidama 250 g 36 40; Kolumbien Huila 250 g 24 30; Milchkännchen 350 ml 3 6; Reinigungstabletten 100 Stück 4 2
Segelschule Fahrensodde: Hausmischung Kombüse 500 g 10 6; Becher Klippe 300 ml 12 0; Thermobecher 350 ml 15 25""".split("\n")
GREM = {("Hotelgruppe Wattenhus", "Becher Klippe 300 ml"): ("Erstausstattung 9 Häuser", "large"), ("Café Klönstuv", "Espressokocher 4 Tassen"): ("in Kommission gegeben, bisher nichts verkauft", "commission"),
        ("Bäckerei Thaysen", "French Press 1 l"): ("Rückgabe, 6 Stück defekt", "back"), ("Café Backbord", "Äthiopien Sidama 250 g"): ("Februar-Lieferung storniert", "harmless"), ("Restaurant Schleiblick", "Espresso Leuchtfeuer 1 kg"): (None, "swapped"),
        ("Kantine Reederei Mommsen", "Filterkaffee Morgendeich 500 g"): ("Lieferung montags", None), ("Pension Deichkrone", "Hausmischung Kombüse 500 g"): ("Selbstabholer", None),
        ("Segelschule Fahrensodde", "Thermobecher 350 ml"): ("mit Gravur", None), ("Seminarhaus Gut Rohrbeck", "Hausmischung Kombüse 500 g"): ("Preis gilt bis Ende März", None)}
wb = Workbook(); ws = wb.active; ws.title = "Gastro"; r = 4; gas = {}
line(ws, 1, ["Umsatz Gastronomie Januar 2027"], bold=True, size=14, color="1F3864"); line(ws, 2, ["Preise und Umsätze netto in €"], size=9)
line(ws, 4, ["Kunde", "Artikel", "Menge", "Preis", "Umsatz Januar", "Umsatz Dezember", "Bemerkung"], bold=True, fill="E2EFDA")
for s in GASTRO:
    who, items = s.split(": ")
    for item in items.split("; "):
        p, q, qd = item.rsplit(" ", 2); q, qd = int(q), int(qd); r += 1
        price = int(net(P[p]["price"], P[p]["vat"]) * .82 / 10) * 10
        text, tag = GREM.get((who, p), (None, None))
        if tag == "large": price = 980
        shown = f"=C{r}*D{r}"
        if tag == "swapped": assert q * price == 95040; shown = 905.4
        line(ws, r, [who, p, q, e(price), shown, e(qd * price), text], fmt={3: "#,##0", 4: NUM, 5: NUM, 6: NUM})
        if tag: note(tag, r); gas[tag] = q * price
        count("Gastro", p, None if tag == "commission" else q * price, qd * price, p)
line(ws, r + 2, ["Rückfragen: Birte Lorenzen, Vertrieb Gastronomie"], size=9)
widths(ws, [28, 34, 9, 10, 15, 17, 46]); ws.freeze_panes = "A5"; wb.save(OUT / FG)

# ---------- Luzern: francs as text, Swiss names ----------
FZ = "Umsatz Luzern 01.2027.xlsx"
wb = Workbook(); ws = wb.active; ws.title = "Tabelle1"; luz = []
REMZ = {"Espresso Nachtwache 1 kg": "neue Röstung seit 18.1.", "Trinkschokolade Zartbitter 300 g": "steht jetzt bei der Kasse", "Vorratsdose 500 g": "Nachschub bestellt"}
line(ws, 1, ["Ankerwinde Schweiz GmbH, Laden Luzern"], bold=True, font="Arial", size=12); line(ws, 2, ["Umsatz Januar 2027, exkl. MwSt."], font="Arial", size=10)
line(ws, 4, ["Artikel", "Anzahl", "Umsatz Jan 27", "Umsatz Dez 26", "Bemerkung"], bold=True, fill="F2F2F2", font="Arial", size=10)
for r, p in enumerate(P, 5):
    x = P[p]; q, qd = pieces(p, .6); price = round(x["price"] * 1.18 / 50) * 50
    line(ws, r, [x["ch"], q, fr(q * price), fr(qd * price), REMZ.get(p)], font="Arial", size=10)
    for c in (3, 4): ws.cell(r, c).alignment = Alignment(horizontal="right")
    luz.append(q * price); count("Luzern", p, eur(q * price), eur(qd * price), x["ch"])
line(ws, r + 2, ["Mit der Kasse abgestimmt am 2.2., U. Zgraggen"], font="Arial", size=9)
widths(ws, [34, 9, 17, 17, 30]); ws.freeze_panes = "A5"; wb.save(OUT / FZ)

recalc([FK, FM, FG, FZ])
finish(FK, "Maren Detlefsen", "Maren Detlefsen", "2026-08-04T09:15:00", "2027-02-02T10:06:00"); finish(FM, "Tomke Rickmers", "Tomke Rickmers", "2027-02-01T08:20:00", "2027-02-01T08:44:00")
finish(FG, "Birte Lorenzen", "Birte Lorenzen", "2025-02-03T13:10:00", "2027-02-03T15:28:00"); finish(FZ, "Urs Zgraggen", "Urs Zgraggen", "2026-02-02T16:00:00", "2027-02-02T16:51:00")

# ---------- key ----------
UNITS = ["Lübeck", "Kiel", "Husum", "Online Shop", "Marketplace", "Gastro", "Luzern"]
now = {u: sum(c for x, _, c in live if x == u) for u in UNITS}; dec = {u: s for u in UNITS if (s := sum(c for x, _, c in before if x == u))}
parties = {p: sum(c for _, x, c in live if x == p) for p in P}
PL = []
def plant(kind, file, sheet, rows, cells, scope, effect, changes, human, what):
    PL.append(dict(id=f"p{len(PL)+1:02d}", kind=kind, file=file, sheet=sheet, rows=rows, cells=cells, scope=scope, effect_on_total=e(effect), changes=changes, needs_human=human, what=what))
def at(col, t): return [f"{col}{r}" for r in pos[t]]
plant("gross_net", FL, None, [5], [], "column", sum(g - n for g, n in lub), "total", False, "The till report of Lübeck is with VAT (line 3), 7 or 19 % depending on the row; every other file is without VAT.")
plant("total_row", FL, None, pos["wg"], [], "rows", printed, "total", False, "The lines WG 10, WG 20 and WG 90 are sums of the product groups (Warengruppe), and GESAMT is the grand total.")
plant("header", FL, None, [5], [], "column", 0, "nothing", False, "Umsatz VM is the previous month (Vormonat), Umsatz VJ is January of last year (Vorjahr); the comparison with December needs VM.")
plant("other", FL, None, pos["voucher"], [], "rows", voucher, "total", True, "Selling gift vouchers (GUTSCHEIN VERKAUF, no VAT) is not revenue yet; the line is left out in both months.")
plant("name_variant", FL, None, [5], [], "column", 0, "split", False, "The till shortens the product names, for example ENTKOFF FLAUTE 250G for Entkoffeiniert Flaute 250 g.")
plant("total_row", FK, "Übersicht", pos["overview"], at("B", "overview"), "sheet", 2 * (kiel_printed + hus_typed), "total", False, "The first sheet only repeats the totals of the sheets Kiel and Husum.")
plant("hidden", FK, "Kiel (alt)", [1], ["A1"], "sheet", old_sum, "total", False, "The hidden sheet is an old state of the Kiel list of 22 January and must be ignored.")
plant("checksum", FK, "Husum", pos["typed"], at("C", "typed"), "rows", 0, "nothing", True, "The total of Husum was typed by hand and is 118.35 higher than the sum of its rows; the rows are right.")
plant("typo_amount", FK, "Kiel", pos["grinder"], at("C", "grinder"), "rows", 224370 - 22437, "total", True, "Three hand grinders for 2,243.70: the decimal point is in the wrong place; in the list of Husum and in the online shop one costs 74.79 without VAT.")
plant("duplicate", FO2, None, [], [], "file", onl, "total", False, "The export of the online shop was saved twice; the file with (1) is identical.")
plant("broken_cell", FO, None, pos["blank"], [], "rows", -blank_net, "total", False, "net_sales is empty in one row; it follows from gross_sales, discounts and returns (or from total_sales minus vat).")
plant("cancelled", FM, "Orders", pos["cancelled"], at("J", "cancelled"), "rows", sum(of("cancelled")), "total", False, "Three orders have the status Cancelled but still show their amounts; they do not count.")
plant("duplicate", FM, "Orders", pos["copy"], at("A", "copy"), "rows", of("copy")[0], "total", False, "The same order number is in the list twice, seven rows apart; it counts once.")
plant("text_note", FM, "Orders", pos["test"], at("K", "test"), "rows", sum(of("test")), "total", False, "The note says it was a test purchase of the company itself and the money went back; it is not revenue.")
plant("other_month", FM, "Orders", pos["february"], at("B", "february"), "rows", sum(of("february")), "total", False, "The last order is dated 1 February 2027 and belongs to the next month.")
plant("typo_amount", FG, "Gastro", pos["swapped"], at("E", "swapped"), "rows", 90540 - 95040, "total", False, "Two digits are swapped in a typed amount: 48 x 19.80 is 950.40 and not 905.40.")
plant("text_note", FG, "Gastro", pos["commission"], at("G", "commission"), "rows", gas["commission"], "total", True, "The goods were only handed over on commission (in Kommission) and nothing is sold yet, so it is not revenue.")
plant("currency", FZ, "Tabelle1", [4], ["C4"], "column", sum(luz) - now["Luzern"], "total", True, "Luzern reports in Swiss francs (Fr. in the cells) and needs the January rate.")
plant("number_format", FZ, "Tabelle1", [4], ["C4", "D4"], "column", -now["Luzern"], "total", False, f"All amounts of Luzern are text such as {fr(luz[0])} with an apostrophe and a dash for zero cents; a normal sum gives nothing.")
plant("name_variant", FM, "Orders", [4], ["D4"], "column", 0, "split", False, "The marketplace has English product names (Moka Pot is the Espressokocher) and Luzern has Swiss ones (Mokkakanne); they are the same products as in the German lists.")
T = [(FK, "Husum", [1], "Husum sends no file of its own, its figures are a sheet in the workbook of Kiel; it is not missing."),
     (FM, "Orders", [2], "The marketplace has no December because it opened on 1 January; it is not a gap, and it stays out of the comparison."),
     (FM, "Orders", pos["twin"], "Two orders of the same day, item and quantity with two order numbers: both count."),
     (FG, "Gastro", pos["large"], "By far the largest amount, but quantity times price fits and the remark explains it: first equipment for nine houses."),
     (FK, "Kiel", pos["sizes"], "Filter paper size 2 and size 4 are two different products, not two spellings."),
     (FG, "Gastro", pos["back"], "A return of six broken items is correctly negative."),
     (FG, "Gastro", pos["harmless"], "Only the delivery of February was cancelled; the January amount counts."),
     (FM, "Orders", [4], "The payout is lower than the item total because the marketplace keeps 15 % commission; the item total is the revenue.")]
key = dict(month="2027-01", measure="revenue", currency="EUR", party_type="product", total=e(sum(now.values())), units={u: e(now[u]) for u in UNITS}, parties={p: e(parties[p]) for p in sorted(P)},
           aliases={p: a for p in sorted(P) if (a := sorted(used[p] - {p}))},
           unit_aliases={"Lübeck": ["Filiale 01 Lübeck", "Luebeck"], "Kiel": ["Shop Kiel"], "Husum": ["Shop Husum"], "Online Shop": ["onlineshop"], "Marketplace": [], "Gastro": ["Gastronomie"], "Luzern": ["Laden Luzern"]},
           expected_units=UNITS, missing_units=[], previous=dict(month="2026-12", total=e(sum(dec.values())), units={u: e(c) for u, c in dec.items()}, like_for_like_total=e(sum(dec.values()))),
           rates={"CHF": CHF / 10000}, planted=PL, traps=[dict(id=f"t{i:02d}", file=f, sheet=s, rows=r, what=w) for i, (f, s, r, w) in enumerate(T, 1)])
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("set-15 written:", len(PL), "planted,", len(T), "traps, total", key["total"], key["units"])
