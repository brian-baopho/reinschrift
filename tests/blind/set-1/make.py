#!/usr/bin/env python3
"""Blind set 1: creates files/, key.json and human.md.

Deterministic: fixed random seed, fixed document dates.
Needs openpyxl and LibreOffice (soffice). LibreOffice is only used to store
the calculated values of the formulas inside the workbooks.

    python3 make.py
"""
import json
import os
import random
import re
import shutil
import subprocess
import tempfile
import zipfile
from dataclasses import dataclass
from datetime import date, datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).resolve().parent
OUT = HERE / "files"
SEED = 260331
rng = random.Random(SEED)

D = Decimal
CENT = D("0.01")
VAT = D("1.19")
RATE = {"EUR": D("1"), "CHF": D("1.0648"), "USD": D("0.8616")}   # 1 unit = x EUR


# --------------------------------------------------------------- small helpers
def r2(x):
    return D(x).quantize(CENT, rounding=ROUND_HALF_UP)


def safe_r2(x):
    """Rounds, but refuses values so close to half a cent that binary floating
    point could round them the other way."""
    x = D(x)
    frac = (abs(x) * 100) % 1
    assert abs(frac - D("0.5")) > D("0.001"), f"too close to half a cent: {x}"
    return r2(x)


def de(x, places=2):
    """1234.5 -> 1.234,50"""
    s = f"{abs(D(x)):,.{places}f}".replace(",", "_").replace(".", ",").replace("_", ".")
    return ("-" if D(x) < 0 else "") + s


@dataclass
class Row:
    d: date
    cust: str                 # canonical customer
    text: str
    qty: Decimal
    price: Decimal
    city: str = ""
    kdnr: str = ""
    cur: str = "EUR"
    remark: str = ""
    shown: str = ""           # spelling in the file, if different
    tag: str = ""
    counts: bool = True
    sign: int = 1
    unit: str = ""
    inv: str = ""
    row: int = 0              # row in the sheet / line in the CSV

    @property
    def name(self):
        return self.shown or self.cust

    @property
    def net(self):            # net amount in the currency of the row
        return r2(self.sign * self.qty * self.price)

    @property
    def eur(self):
        return safe_r2(self.net * RATE[self.cur])


WORKDAYS = [date(2026, 3, d) for d in range(1, 32) if date(2026, 3, d).weekday() < 5]


def nice(p):
    p = D(p)
    if p >= 1000:
        return (p / 10).quantize(D("1"), rounding=ROUND_HALF_UP) * 10
    if p >= 200:
        return p.quantize(D("1"), rounding=ROUND_HALF_UP)
    if p >= 20:
        return (p * 10).quantize(D("1"), rounding=ROUND_HALF_UP) / 10
    return (p * 20).quantize(D("1"), rounding=ROUND_HALF_UP) / 20


def base_rows(customers, items, n, weights, used, cur_of=None):
    """n ordinary invoices without anything special. `used` keeps
    (customer, amount) and (customer, text) pairs so that nothing looks like a
    duplicate by accident."""
    factor = {c[0]: D(rng.choice(["0.94", "0.96", "0.97", "0.98", "1", "1", "1.02"])) for c in customers}
    rows = []
    while len(rows) < n:
        c = rng.choices(customers, weights)[0]
        it = rng.choices(items, [i[4] for i in items])[0]
        qty = D(rng.randint(it[2], it[3]))
        price = nice(D(str(it[1])) * factor[c[0]])
        amount = r2(qty * price)
        if (c[0], amount) in used or (c[0], it[0]) in used:
            continue
        used.add((c[0], amount))
        used.add((c[0], it[0]))
        rows.append(Row(rng.choice(WORKDAYS), c[0], it[0], qty, price, city=c[1], kdnr=c[2],
                        cur=cur_of[c[0]] if cur_of else "EUR"))
    return rows


# ---------------------------------------------------------------- master data
ITEMS = [  # text, list price, min qty, max qty, weight
    ("Schraubenkompressor 11 kW, 10 bar", 7480, 1, 1, 3),
    ("Schraubenkompressor 22 kW, drehzahlgeregelt", 15890, 1, 1, 2),
    ("Schraubenkompressor 37 kW, drehzahlgeregelt", 23650, 1, 1, 1),
    ("Kolbenkompressor 4 kW, 270 l", 1985, 1, 2, 4),
    ("Kältetrockner 45 m³/h", 1290, 1, 3, 4),
    ("Kältetrockner 180 m³/h", 2875, 1, 2, 3),
    ("Adsorptionstrockner 60 m³/h", 4960, 1, 1, 2),
    ("Druckluftbehälter 500 l, verzinkt", 865, 1, 3, 4),
    ("Druckluftbehälter 1.000 l, verzinkt", 1540, 1, 2, 3),
    ("Öl-Wasser-Trenner 10 m³/min", 1175, 1, 2, 3),
    ("Feinfilter 3/4 Zoll mit Element", 148.5, 2, 8, 5),
    ("Filterelement-Satz", 96.4, 2, 12, 6),
    ("Kompressorenöl synthetisch, 20 l", 178, 1, 6, 5),
    ("Luftentölelement", 212, 1, 4, 5),
    ("Kondensatableiter elektronisch", 187.9, 2, 8, 5),
    ("Rohrleitung Aluminium 40 mm, Stange 6 m", 84.7, 8, 40, 4),
    ("Kugelhahn 2 Zoll", 62.8, 4, 16, 4),
    ("Wartung Kompressorstation, 4.000 Bh", 1380, 1, 1, 7),
    ("Wartung Kältetrockner", 265, 1, 3, 5),
    ("Leckageortung, Tagessatz", 980, 1, 3, 4),
    ("Monteurstunden", 89, 3, 24, 7),
    ("Inbetriebnahme und Einweisung", 640, 1, 1, 3),
    ("Miete Kompressor 45 kW, Wochensatz", 745, 1, 4, 3),
    ("Schnellkupplung DN 7,2", 14.9, 20, 80, 4),
    ("Druckluftschlauch DN 10, 20 m", 47.6, 5, 25, 4),
]
UNIT_OF_MEASURE = {"Monteurstunden": "STD", "Leckageortung, Tagessatz": "TAG",
                   "Miete Kompressor 45 kW, Wochensatz": "WO"}

ITEMS_EN = [
    ("Screw compressor 11 kW, 10 bar", 7650, 1, 1, 3),
    ("Screw compressor 22 kW, VSD", 16240, 1, 1, 2),
    ("Refrigeration dryer 45 m³/h", 1340, 1, 3, 4),
    ("Refrigeration dryer 180 m³/h", 2930, 1, 2, 3),
    ("Air receiver 500 l, galvanised", 895, 1, 4, 4),
    ("Oil-water separator 10 m³/min", 1190, 1, 2, 3),
    ("Fine filter 3/4 in with element", 152, 2, 10, 5),
    ("Filter element kit", 98.5, 4, 20, 5),
    ("Synthetic compressor oil, 20 l", 182, 2, 12, 4),
    ("Separator element", 216, 1, 6, 4),
    ("Electronic condensate drain", 192.5, 2, 10, 4),
    ("Leak detection survey, per day", 1050, 1, 3, 3),
    ("Commissioning and training, per day", 1120, 1, 3, 4),
    ("Spare parts kit 4,000 h", 485, 1, 6, 5),
]

NORD = [
    ("Stavenbrook Fischfeinkost GmbH", "Cuxhaven", "10112"),
    ("Tischlerei Ohlenbrodt", "Husum", "10127"),
    ("Werft Harrsen-Lüders KG", "Emden", "10131"),
    ("Dentallabor Alsterkamp GmbH", "Hamburg", "10140"),
    ("Mühlenwerke Dornbrack eG", "Itzehoe", "10158"),
    ("Klüverkamp Fruchtsäfte GmbH", "Stade", "10163"),
    ("Autolackiererei Wiebelhoop", "Lübeck", "10171"),
    ("Nordkai Containerservice GmbH", "Bremerhaven", "10189"),
    ("Behrwinkel Metallbau GmbH", "Kiel", "10214"),
    ("Krankenhaus Elbgeest gGmbH", "Winsen", "10226"),
    ("Getränke Thodenhusen GmbH & Co. KG", "Bremen", "10233"),
    ("Gummiwerk Rohlsbüttel GmbH", "Rendsburg", "10247"),
    ("Molkerei Wittmoor eG", "Schleswig", "10252"),
    ("Hellwedel Logistik GmbH & Co. KG", "Bremen", "10296"),
    ("Behrwinkel Metallwaren GmbH", "Flensburg", "10388"),
]
OST = [
    ("Glaswerk Ilmengrund GmbH", "Ilmenau", "204110"),
    ("Textilveredlung Krahnitz GmbH", "Plauen", "204126"),
    ("Backwaren Lommbach GmbH", "Meißen", "204133"),
    ("Köbschütz Metallbau GmbH", "Zwickau", "204147"),
    ("Solartechnik Zehrenau GmbH", "Frankfurt (Oder)", "204152"),
    ("Agrargenossenschaft Lausitzhof eG", "Cottbus", "204168"),
    ("Keramikwerk Tannwalde GmbH", "Meiningen", "204171"),
    ("Fahrzeugbau Wendritz GmbH", "Chemnitz", "204189"),
    ("Klinikum Saalebogen gGmbH", "Halle", "204194"),
    ("Druckerei Pohlitzsch OHG", "Leipzig", "204203"),
    ("Möbelwerke Erzgrund GmbH", "Annaberg-Buchholz", "204215"),
    ("Holzwerk Döbernau KG", "Dessau", "204222"),
    ("Brauhaus Querlitz GmbH", "Magdeburg", "204236"),
    ("Kunststoffwerk Havelaue GmbH", "Brandenburg", "204241"),
]
SUED = [
    ("Käsewerk Rettensberg eG", "Kempten", ""),
    ("Zahntechnik Loisachau GmbH", "Wolfratshausen", ""),
    ("Maschinenbau Lüdersheim GmbH", "Augsburg", ""),
    ("Stadtwerke Altmühlberg GmbH", "Altmühlberg", ""),
    ("Kunststofftechnik Wallgrün GmbH", "Landshut", ""),
    ("Schreinerei Obergrasser", "Rosenheim", ""),
    ("Reifen Sedlhofer GmbH", "Passau", ""),
    ("Sägewerk Tannhäusler KG", "Garmisch", ""),
    ("Presswerk Hallerau GmbH", "Pfaffenhofen", ""),
    ("Brauerei Stiftsgarten KG", "Regensburg", ""),
    ("Textilpflege Mangfallau GmbH", "Bad Aibling", ""),
    ("Molkerei Chiemgrund eG", "Traunstein", ""),
    ("Autohaus Irlmoser GmbH", "Ingolstadt", ""),
    ("Feinmechanik Donaurieder GmbH", "Ulm", ""),
]
WEST = [
    ("Gießerei Siegbogen GmbH & Co. KG", "Siegen", ""),
    ("Hellwedel Logistik GmbH & Co. KG", "Dortmund", ""),
    ("Farbenwerk Ostendonk GmbH", "Krefeld", ""),
    ("Bäckerei Schulte-Overkamp GmbH", "Münster", ""),
    ("Verpackungswerk Stoppendonk GmbH", "Essen", ""),
    ("Chemieservice Rheinaue GmbH", "Leverkusen", ""),
    ("Drahtwerk Lennebogen GmbH", "Altena", ""),
    ("Möbel Hövelbrink KG", "Bielefeld", ""),
    ("Autohaus Terbrüggen GmbH", "Bocholt", ""),
    ("Papierfabrik Rurbogen GmbH", "Düren", ""),
    ("Klinikverbund Niersaue gGmbH", "Viersen", ""),
    ("Stahlhandel Emscherbruch GmbH", "Gelsenkirchen", ""),
    ("Schlosserei Pannhoff", "Wuppertal", ""),
]
EXPORT = [
    ("Alpentor Metallwerk AG", "CH", "CHF"),
    ("Käserei Bärenthal AG", "CH", "CHF"),
    ("Décolletage Sonvaux SA", "CH", "CHF"),
    ("Glashütte Innfeld GmbH", "AT", "EUR"),
    ("Van Doornik Bloemen B.V.", "NL", "EUR"),
    ("Brouwerij Lindevoort B.V.", "NL", "EUR"),
    ("Ateliers Marchenoir SARL", "FR", "EUR"),
    ("Officina Bressanelli S.r.l.", "IT", "EUR"),
    ("Nordfjell Sjømat AS", "NO", "EUR"),
    ("Cedar Hollow Packaging LLC", "US", "USD"),
    ("Lakemont Dental Supply Inc.", "US", "USD"),
    ("Stolárna Havrdek s.r.o.", "CZ", "EUR"),
    ("Mleczarnia Jaworna Sp. z o.o.", "PL", "EUR"),
]


def info(customers, name):
    return next(c for c in customers if c[0] == name)


def special(customers, d, name, text, qty, price, **kw):
    c = info(customers, name)
    kw.setdefault("city", c[1])
    kw.setdefault("kdnr", c[2])
    return Row(d, name, text, D(str(qty)), D(str(price)), **kw)


SERVICES = ("Wartung", "Monteur", "Leckage", "Inbetrieb", "Miete", "Leak", "Commissioning")


def sprinkle(rows, remarks):
    """harmless remarks on ordinary deliveries"""
    free = [r for r in rows if not r.tag and not r.remark and not r.text.startswith(SERVICES)]
    for r, t in zip(rng.sample(free, len(remarks)), remarks):
        r.remark = t


def number(rows, fmt, start):
    rows.sort(key=lambda r: r.d)          # stable
    n = start
    for r in rows:
        if not r.inv:
            r.inv = fmt.format(n)
            n += 1
    return n


def by_tag(rows, tag):
    return [r for r in rows if r.tag == tag]


# ---------------------------------------------------------------------- Nord
M = lambda d: date(2026, 3, d)
nord = base_rows(NORD, ITEMS, 39, [6, 4, 5, 5, 7, 5, 4, 6, 4, 5, 6, 6, 6, 4, 3],
                 used := {("Werft Harrsen-Lüders KG", D("214600.00")),
                          ("Nordkai Containerservice GmbH", "Kondensatableiter elektronisch"),
                          ("Klüverkamp Fruchtsäfte GmbH", "Kältetrockner 180 m³/h"),
                          ("Dentallabor Alsterkamp GmbH", "Kolbenkompressor 4 kW, 270 l"),
                          ("Gummiwerk Rohlsbüttel GmbH", "Feinfilter 3/4 Zoll mit Element"),
                          ("Hellwedel Logistik GmbH & Co. KG", "Druckluftbehälter 1.000 l, verzinkt"),
                          ("Behrwinkel Metallbau GmbH", "Wartung Kompressorstation, 4.000 Bh"),
                          ("Behrwinkel Metallwaren GmbH", "Wartung Kompressorstation, 4.000 Bh")})
nord += [
    special(NORD, date(2026, 2, 26), "Dentallabor Alsterkamp GmbH", "Kolbenkompressor 4 kW, 270 l", 1, 1985,
            tag="feb", counts=False, inv="N26-0219"),
    special(NORD, M(12), "Klüverkamp Fruchtsäfte GmbH", "Kältetrockner 180 m³/h", 2, 2875,
            tag="cancelled", counts=False, remark="storniert 19.03., Preis falsch – neu mit {replacement}"),
    special(NORD, M(19), "Klüverkamp Fruchtsäfte GmbH", "Kältetrockner 180 m³/h", 2, 2645,
            tag="replacement", remark="ersetzt {cancelled}"),
    special(NORD, M(17), "Gummiwerk Rohlsbüttel GmbH", "Feinfilter 3/4 Zoll mit Element", 6, 148.5, tag="broken"),
    special(NORD, M(23), "Hellwedel Logistik GmbH & Co. KG", "Druckluftbehälter 1.000 l, verzinkt", 4, 1540,
            tag="two_regions", remark="Lieferung an Lager Dortmund"),
    special(NORD, M(10), "Nordkai Containerservice GmbH", "Kondensatableiter elektronisch", 4, 187.9,
            tag="twin", remark="Halle 2"),
    special(NORD, M(10), "Nordkai Containerservice GmbH", "Kondensatableiter elektronisch", 4, 187.9,
            tag="twin", remark="Halle 5"),
    special(NORD, M(25), "Werft Harrsen-Lüders KG", "Druckluftstation 3 x 75 kW, betriebsfertig montiert", 1, 214600,
            tag="big", remark="AB 4471 v. 08.12.2025, Abnahme am 25.03."),
    special(NORD, M(5), "Behrwinkel Metallbau GmbH", "Wartung Kompressorstation, 4.000 Bh", 1, 1380, tag="similar"),
    special(NORD, M(5), "Behrwinkel Metallwaren GmbH", "Wartung Kompressorstation, 4.000 Bh", 1, 1380, tag="similar"),
]
sprinkle(nord, ["Selbstabholer", "Rahmenvertrag 2026", "Zahlungsziel 60 Tage", "Lieferadresse abweichend",
                "Bestellung per Telefon, Hr. Clasen", "Express", "Lieferung bis Bordsteinkante"])
number(nord, "N26-{:04d}", 287)
for r in nord:
    r.unit = "Nord"
    r.remark = r.remark.format(**{t: by_tag(nord, t)[0].inv for t in ("cancelled", "replacement")})

# ----------------------------------------------------------------------- Ost
ost = base_rows(OST, ITEMS, 49, [6, 5, 6, 5, 4, 4, 5, 6, 6, 5, 6, 5, 6, 6],
                used := {("Fahrzeugbau Wendritz GmbH", "Schraubenkompressor 11 kW, 10 bar"),
                         ("Backwaren Lommbach GmbH", "Miete Kompressor 45 kW, Wochensatz"),
                         ("Kunststoffwerk Havelaue GmbH", "Schraubenkompressor 22 kW, drehzahlgeregelt"),
                         ("Kunststoffwerk Havelaue GmbH", "Inbetriebnahme und Einweisung"),
                         ("Köbschütz Metallbau GmbH", "Luftentölelement"),
                         ("Köbschütz Metallbau GmbH", "Monteurstunden"),
                         ("Köbschütz Metallbau GmbH", "Kältetrockner 45 m³/h"),
                         ("Köbschütz Metallbau GmbH", "Leckageortung, Tagessatz")})
ost += [
    special(OST, M(16), "Fahrzeugbau Wendritz GmbH", "Schraubenkompressor 11 kW, 10 bar", 1, 7260, tag="exported_twice"),
    special(OST, M(16), "Backwaren Lommbach GmbH", "Miete Kompressor 45 kW, Wochensatz", 3, 730, tag="exported_twice"),
    special(OST, M(24), "Kunststoffwerk Havelaue GmbH", "Schraubenkompressor 22 kW, drehzahlgeregelt", 1, 15570, tag="two_items"),
    special(OST, M(24), "Kunststoffwerk Havelaue GmbH", "Inbetriebnahme und Einweisung", 1, 640, tag="two_items"),
    special(OST, M(4), "Köbschütz Metallbau GmbH", "Luftentölelement", 3, 212),
    special(OST, M(12), "Köbschütz Metallbau GmbH", "Monteurstunden", 14, 89, shown="KOEBSCHUETZ METALLBAU GMBH", tag="umlaut"),
    special(OST, M(20), "Köbschütz Metallbau GmbH", "Kältetrockner 45 m³/h", 2, 1290, shown="KOEBSCHUETZ METALLBAU GMBH", tag="umlaut"),
    special(OST, M(27), "Köbschütz Metallbau GmbH", "Leckageortung, Tagessatz", 1, 980),
    special(OST, M(6), "Glaswerk Ilmengrund GmbH", "Gutschrift Rückgabe Verdichterstufe", 1, 620, sign=-1, tag="credit_ok"),
    special(OST, M(18), "Klinikum Saalebogen gGmbH", "Gutschrift Preisdifferenz Filterelement-Satz", 12, 8.4, sign=-1, tag="credit_ok"),
    special(OST, M(26), "Holzwerk Döbernau KG", "Gutschrift Fehlmenge Rohrleitung Aluminium", 5, 84.7, sign=-1, tag="credit_ok"),
    special(OST, M(20), "Möbelwerke Erzgrund GmbH", "Gutschrift Rücknahme Filterelement-Satz", 8, 96.4, sign=-1, tag="credit_plus"),
]
ost.sort(key=lambda r: r.d)
items2 = by_tag(ost, "two_items")
ost.remove(items2[1])
ost.insert(ost.index(items2[0]) + 1, items2[1])
n = 52001184
for i, r in enumerate(ost):
    if r is items2[1]:
        r.inv = items2[0].inv
        continue
    r.inv = str(n)
    n += 1
for r in ost:
    r.unit = "Ost"
# the export was run in two parts that overlap by two documents
seam = max(i for i, r in enumerate(ost) if r.d == M(16)) + 1
first_half, second_half = ost[:seam], ost[seam:]
twice = by_tag(ost, "exported_twice")
for r in twice:                             # they are the last two of the first part
    first_half.remove(r)
first_half += twice
seq = sorted({int(r.inv) for r in first_half})
for r, no in zip(first_half, seq):          # keep the numbers ascending
    r.inv = str(no)
copies = [Row(**{**r.__dict__, "tag": "copy", "counts": False}) for r in twice]
ost_lines = first_half + copies + second_half

# ---------------------------------------------------------------------- Süd
sued = base_rows(SUED, ITEMS, 37, [5, 4, 5, 4, 6, 4, 5, 4, 6, 5, 4, 5, 5, 6],
                 used := {("Presswerk Hallerau GmbH", "Öl-Wasser-Trenner 10 m³/min"),
                          ("Textilpflege Mangfallau GmbH", "Druckluftbehälter 500 l, verzinkt"),
                          ("Molkerei Chiemgrund eG", "Kältetrockner 180 m³/h"),
                          ("Kunststofftechnik Wallgrün GmbH", "Leckageortung, Tagessatz"),
                          ("Stadtwerke Altmühlberg GmbH", "Schraubenkompressor 11 kW, 10 bar"),
                          ("Stadtwerke Altmühlberg GmbH", "Wartung Kältetrockner"),
                          ("Stadtwerke Altmühlberg GmbH", "Monteurstunden"),
                          ("Maschinenbau Lüdersheim GmbH", "Adsorptionstrockner 60 m³/h"),
                          ("Maschinenbau Lüdersheim GmbH", "Kugelhahn 2 Zoll"),
                          ("Maschinenbau Lüdersheim GmbH", "Wartung Kompressorstation, 4.000 Bh")})
sued = [r for r in sued]
for r in sued:                               # the older list ends with 27 March
    if r.d > M(27):
        r.d = M(27)
sued += [
    special(SUED, M(11), "Presswerk Hallerau GmbH", "Öl-Wasser-Trenner 10 m³/min", 4, 1165, tag="ten_times"),
    special(SUED, M(19), "Textilpflege Mangfallau GmbH", "Druckluftbehälter 500 l, verzinkt", 2, 865,
            tag="corrected", remark="Menge korrigiert, war 3"),
    special(SUED, M(5), "Stadtwerke Altmühlberg GmbH", "Schraubenkompressor 11 kW, 10 bar", 1, 7330),
    special(SUED, M(13), "Stadtwerke Altmühlberg GmbH", "Wartung Kältetrockner", 2, 265, shown="SW Altmühlberg", tag="short_name"),
    special(SUED, M(24), "Stadtwerke Altmühlberg GmbH", "Monteurstunden", 9, 89, shown="SW Altmühlberg", tag="short_name"),
    special(SUED, M(4), "Maschinenbau Lüdersheim GmbH", "Wartung Kompressorstation, 4.000 Bh", 1, 1380),
    special(SUED, M(10), "Maschinenbau Lüdersheim GmbH", "Adsorptionstrockner 60 m³/h", 1, 4910, shown="MBL", tag="initials"),
    special(SUED, M(25), "Maschinenbau Lüdersheim GmbH", "Kugelhahn 2 Zoll", 12, 61.5, shown="MBL", tag="initials"),
]
sprinkle(sued, ["Express", "Abholung durch Kunden", "Rahmenvertrag", "Lieferschein liegt bei",
                "Ansprechpartnerin Fr. Lampl", "Anlieferung nur vormittags"])
next_no = number(sued, "S-2026-{:03d}", 141)
late = [
    special(SUED, M(30), "Molkerei Chiemgrund eG", "Kältetrockner 180 m³/h", 1, 2790, tag="late"),
    special(SUED, M(31), "Kunststofftechnik Wallgrün GmbH", "Leckageortung, Tagessatz", 2, 980, tag="late"),
    special(SUED, M(31), "Presswerk Hallerau GmbH", "Wartungspauschale I. Quartal 2026", 1, 3480, tag="late_q1"),
    special(SUED, M(31), "Brauerei Stiftsgarten KG", "Wartungspauschale II. Quartal 2026", 1, 2940, tag="late_q2",
            counts=False, remark="Vorausrechnung April–Juni"),
]
number(late, "S-2026-{:03d}", next_no)
i0 = next(i for i in range(17, len(sued)) if not any(r.tag or r.remark for r in sued[i:i + 3]))
hidden = sued[i0:i0 + 3]                     # three ordinary invoices in a row
for r in hidden:
    r.tag = "hidden"
sued_old = [Row(**r.__dict__) for r in sued]
for r in sued_old:
    r.unit = "Süd (old)"
    if r.tag == "corrected":
        r.qty, r.remark = D(3), ""
sued_new = sued + late
for r in sued_new:
    r.unit = "Süd"

# --------------------------------------------------------------------- West
west = base_rows(WEST, ITEMS, 36, [5, 4, 5, 5, 5, 6, 5, 4, 4, 5, 5, 5, 3],
                 used := {("Hellwedel Logistik GmbH & Co. KG", "Druckluftbehälter 1.000 l, verzinkt")})
west += [
    special(WEST, M(18), "Autohaus Terbrüggen GmbH", "Stornogebühr lt. AGB, Auftrag 5518", 1, 450, tag="fee"),
    special(WEST, M(23), "Hellwedel Logistik GmbH & Co. KG", "Druckluftbehälter 1.000 l, verzinkt", 4, 1540,
            tag="from_nord", counts=False, remark="Rg. lief über HH", inv=by_tag(nord, "two_regions")[0].inv),
]
sprinkle(west, ["Rahmenauftrag 2026", "per Mail versandt", "Abholung", "Bestellnr. fehlt noch",
                "Lieferung frei Haus"])
number(west, "W26-{:03d}", 208)
for r in west:
    r.unit = "West"
gross = lambda r: r2(r.net * VAT)
for r in west:
    assert safe_r2(gross(r) / VAT) == r.net  # nothing is lost when VAT is taken out again

# ------------------------------------------------------------------- Export
cur_of = {c[0]: c[2] for c in EXPORT}
export = base_rows([(c[0], c[1], "") for c in EXPORT], ITEMS_EN, 31, [5, 4, 4, 5, 5, 4, 4, 5, 3, 5, 5, 3, 4],
                   used := {("Nordfjell Sjømat AS", "Screw compressor 37 kW, VSD"),
                            ("Cedar Hollow Packaging LLC", "Screw compressor 22 kW, VSD"),
                            ("Lakemont Dental Supply Inc.", "Screw compressor 11 kW, 10 bar"),
                            ("Alpentor Metallwerk AG", "Screw compressor 11 kW, 10 bar"),
                            ("Glashütte Innfeld GmbH", "Screw compressor 22 kW, VSD"),
                            ("Van Doornik Bloemen B.V.", "Refrigeration dryer 180 m³/h")}, cur_of)
ex = lambda d, name, text, qty, price, **kw: Row(M(d), name, text, D(str(qty)), D(str(price)),
                                                 city=info(EXPORT, name)[1], cur=cur_of[name], **kw)
export += [
    ex(9, "Cedar Hollow Packaging LLC", "Screw compressor 22 kW, VSD", 1, 16570),
    ex(18, "Lakemont Dental Supply Inc.", "Screw compressor 11 kW, 10 bar", 1, 7880),
    ex(24, "Alpentor Metallwerk AG", "Screw compressor 11 kW, 10 bar", 1, 7420),
    ex(12, "Glashütte Innfeld GmbH", "Screw compressor 22 kW, VSD", 1, 15910),
    ex(26, "Nordfjell Sjømat AS", "Screw compressor 37 kW, VSD", 1, 24150, tag="proforma", counts=False,
       remark="Proforma for customs only, goods leave in April – invoice follows"),
    ex(11, "Van Doornik Bloemen B.V.", "Refrigeration dryer 180 m³/h", 1, 2810, tag="harmless",
       remark="Transport insurance cancelled by customer, price unchanged"),
]
sprinkle(export, ["DAP", "FCA Hamburg", "EXW", "PO by e-mail", "pallets returned", "DAP"])
number(export, "EX-26{:03d}", 71)
for r in export:
    r.unit = "Export"

# ------------------------------------------------------------- February report
FEB = {"Nord": D("121380.40"), "Ost": D("138962.15"), "Süd": D("104447.70"),
       "West": D("99205.35"), "Mitte": D("87613.90"), "Export": D("96874.25")}
JAN = {"Nord": D("112914.80"), "Ost": D("129207.55"), "Süd": D("108966.10"),
       "West": D("91338.60"), "Mitte": D("93480.25"), "Export": D("78715.45")}
TOP_FEB = [
    ("Fahrzeugbau Wendritz GmbH", "Ost", "31845.60"), ("Presswerk Hallerau GmbH", "Süd", "28310.00"),
    ("Werft Harrsen-Lüders KG", "Nord", "27964.50"), ("Kunststofftechnik Edertal GmbH", "Mitte", "26180.00"),
    ("Chemieservice Rheinaue GmbH", "West", "24392.80"), ("Mühlenwerke Dornbrack eG", "Nord", "23517.10"),
    ("Cedar Hollow Packaging LLC", "Export", "22860.45"), ("Kunststoffwerk Havelaue GmbH", "Ost", "21974.00"),
    ("Käsewerk Rettensberg eG", "Süd", "19688.30"), ("Alpentor Metallwerk AG", "Export", "18942.70"),
    ("Getränke Thodenhusen GmbH & Co. KG", "Nord", "18211.90"), ("Papierfabrik Rurbogen GmbH", "West", "17405.25"),
    ("Schaumstoffe Vogelsrode GmbH", "Mitte", "16930.60"), ("Glaswerk Ilmengrund GmbH", "Ost", "15872.40"),
    ("Drahtwerk Lennebogen GmbH", "West", "14650.00"), ("Feinmechanik Donaurieder GmbH", "Süd", "14118.75"),
    ("Kaffeerösterei Fuldahof GmbH", "Mitte", "13277.20"), ("Brauhaus Querlitz GmbH", "Ost", "12964.35"),
    ("Molkerei Wittmoor eG", "Nord", "12480.00"), ("Glashütte Innfeld GmbH", "Export", "11906.80"),
]

# ===================================================================== writing
thin = Side(style="thin", color="999999")
medium = Side(style="medium", color="444444")


def put(ws, ref, value, fmt=None, bold=None, size=None, fill=None, italic=None, color=None, font="Calibri",
        align=None, wrap=None, strike=None, border=None):
    c = ws[ref]
    c.value = value
    if fmt:
        c.number_format = fmt
    c.font = Font(name=font, size=size or 11, bold=bold, italic=italic, color=color, strike=strike)
    if fill:
        c.fill = PatternFill("solid", fgColor=fill)
    if align or wrap:
        c.alignment = Alignment(horizontal=align, vertical="center" if wrap else None, wrap_text=wrap)
    if border:
        c.border = border
    return c


def widths(ws, spec):
    for col, w in spec.items():
        ws.column_dimensions[col].width = w


BOOKS = []          # (workbook, file name, properties)


def book(name, **props):
    wb = Workbook()
    BOOKS.append((wb, name, props))
    return wb, wb.active


EURO = '#,##0.00\\ "€"'
NUM = "#,##0.00"
DDATE = "dd.mm.yyyy"

# --- Nord
F_NORD = "Umsatzliste Nord März 2026.xlsx"
wb, ws = book(F_NORD, creator="Silke Thormann", modified_by="Silke Thormann",
              created="2026-03-02T07:48:00Z", modified="2026-04-02T09:14:00Z")
ws.title = "März 2026"
ws.merge_cells("A1:J1")
put(ws, "A1", "Umsatzliste Verkaufsgebiet Nord", bold=True, size=14)
put(ws, "A2", "Abrechnungsmonat März 2026, Preise netto in EUR", italic=True)
put(ws, "A3", "Bearbeitung: S. Thormann, Stand 02.04.2026", italic=True, color="666666")
for col, h in zip("ABCDEFGHIJ", ["RE-Nr.", "RE-Datum", "Kd.-Nr.", "Kunde", "Ort", "Bezeichnung", "Menge",
                                 "EP netto", "Gesamt netto", "Bemerkung"]):
    put(ws, f"{col}5", h, bold=True, fill="DDEBF7", border=Border(bottom=thin), align="center")
r0 = 6
for i, r in enumerate(nord):
    k = r.row = r0 + i
    s = True if r.tag == "cancelled" else None
    put(ws, f"A{k}", r.inv, strike=s)
    put(ws, f"B{k}", r.d, DDATE, strike=s)
    put(ws, f"C{k}", int(r.kdnr), "0", strike=s)
    put(ws, f"D{k}", r.name, strike=s)
    put(ws, f"E{k}", r.city, strike=s)
    put(ws, f"F{k}", r.text, strike=s)
    put(ws, f"G{k}", int(r.qty), "0", strike=s)
    put(ws, f"H{k}", float(r.price), EURO, strike=s)
    put(ws, f"I{k}", f"=G{k}*#REF!" if r.tag == "broken" else f"=G{k}*H{k}", EURO, strike=s)
    put(ws, f"J{k}", r.remark or None)
last = nord[-1].row
nord_sum = [last + 2, last + 3, last + 4]
put(ws, f"H{last+2}", "Summe netto", bold=True)
put(ws, f"I{last+2}", f"=SUM(I{r0}:I{last})", EURO, bold=True, border=Border(top=medium))
put(ws, f"H{last+3}", "zzgl. 19 % MwSt.")
put(ws, f"I{last+3}", f"=ROUND(I{last+2}*0.19,2)", EURO)
put(ws, f"H{last+4}", "Summe brutto", bold=True)
put(ws, f"I{last+4}", f"=I{last+2}+I{last+3}", EURO, bold=True)
put(ws, f"A{last+6}", "Rückfragen bitte an Durchwahl 214.", italic=True, color="666666")
widths(ws, dict(A=11, B=12, C=9, D=37, E=15, F=50, G=8, H=17, I=17, J=48))
ws.freeze_panes = "A6"

# --- Süd, both versions
F_SUED_OLD = "Umsatz Süd 03_2026.xlsx"
F_SUED = "Umsatz Süd 03_2026 neu.xlsx"


def write_sued(name, rows, stand, sum_to, props, hide):
    wb, ws = book(name, **props)
    ws.title = "Umsatz"
    A = "Arial"
    put(ws, "A1", "Region Süd – Rechnungsausgang März 2026", bold=True, size=12, font=A)
    put(ws, "A2", stand, size=9, font=A)
    put(ws, "E3", "Summe netto EUR", bold=True, size=10, font=A, align="right")
    for col, h in zip("ABCDEFGH", ["Datum", "Rechnung", "Firma", "Leistung / Ware", "Anzahl", "Preis je Einheit",
                                   "Nettoumsatz", "Info"]):
        put(ws, f"{col}5", h, bold=True, size=10, font=A, fill="FFF2CC", border=Border(top=thin, bottom=thin))
    for i, r in enumerate(rows):
        k = r.row = 6 + i
        put(ws, f"A{k}", r.d, DDATE, size=10, font=A)
        put(ws, f"B{k}", r.inv, size=10, font=A)
        put(ws, f"C{k}", r.name, size=10, font=A)
        put(ws, f"D{k}", r.text, size=10, font=A)
        put(ws, f"E{k}", int(r.qty), "0", size=10, font=A)
        put(ws, f"F{k}", float(r.price), NUM, size=10, font=A)
        amount = r.net * 10 if r.tag == "ten_times" else r.net
        put(ws, f"G{k}", float(amount), NUM, size=10, font=A)
        put(ws, f"H{k}", r.remark or None, size=10, font=A)
        if hide and r.tag == "hidden":
            ws.row_dimensions[k].hidden = True
    put(ws, "G3", f"=SUM(G6:G{sum_to})", NUM, bold=True, size=10, font=A, border=Border(bottom=medium))
    widths(ws, dict(A=12, B=13, C=36, D=44, E=16, F=16, G=15, H=30))
    ws.freeze_panes = "A6"
    ws.auto_filter.ref = f"A5:H{5 + len(rows)}"


write_sued(F_SUED_OLD, sued_old, "Stand 30.03.2026", 5 + len(sued_old),
           dict(creator="Korbinian Aigner-Holl", modified_by="Korbinian Aigner-Holl",
                created="2026-03-03T06:55:00Z", modified="2026-03-30T14:22:00Z"), hide=False)
write_sued(F_SUED, sued_new, "Stand 07.04.2026, Nachträge vom 30. und 31.03. ergänzt", 5 + len(sued_old),
           dict(creator="Korbinian Aigner-Holl", modified_by="Korbinian Aigner-Holl",
                created="2026-03-03T06:55:00Z", modified="2026-04-07T08:41:00Z"), hide=True)

# --- West
F_WEST = "Fakturaliste_West_Maerz.xlsx"
wb, ws = book(F_WEST, creator="Verkauf West", modified_by="Annegret Pohlkamp",
              created="2026-04-01T10:05:00Z", modified="2026-04-01T11:32:00Z")
ws.title = "Liste"
ws.merge_cells("A1:I1")
put(ws, "A1", "Verkaufsbüro West – Fakturen 03/2026", bold=True, size=13, align="center")
for rng_, h in {"A3:B3": "Faktura", "C3:D3": "Kunde", "E3:G3": "Position", "H3:H4": "Rg.-Betrag",
                "I3:I4": "Vermerk"}.items():
    ws.merge_cells(rng_)
    put(ws, rng_.split(":")[0], h, bold=True, fill="E2EFDA", align="center", wrap=True)
for col, h in zip("ABCDEFG", ["Nr.", "Datum", "Name", "Ort", "Text", "Anz.", "à netto"]):
    put(ws, f"{col}4", h, bold=True, fill="E2EFDA", align="center")
k = 5
weeks, subtotals = [], []                     # subtotal: (row, gross sum)
for r in west:
    w = r.d.isocalendar()[1]
    if weeks and weeks[-1][0] == w:
        weeks[-1][1].append(r)
    else:
        weeks.append((w, [r]))
for w, rows in weeks:
    a = k
    for r in rows:
        r.row = k
        put(ws, f"A{k}", r.inv)
        put(ws, f"B{k}", r.d.strftime("%d.%m.%y"), align="center")     # text, not a date
        put(ws, f"C{k}", r.name)
        put(ws, f"D{k}", r.city)
        put(ws, f"E{k}", r.text)
        put(ws, f"F{k}", int(r.qty), "0")
        put(ws, f"G{k}", float(r.price), NUM)
        put(ws, f"H{k}", float(gross(r)), NUM)
        put(ws, f"I{k}", r.remark or None)
        k += 1
    put(ws, f"H{k}", f"=SUM(H{a}:H{k-1})", NUM, bold=True, border=Border(top=thin))
    subtotals.append((k, sum(gross(r) for r in rows)))
    k += 1
west_total = k + 1
put(ws, f"E{west_total}", "Gesamt März", bold=True)
put(ws, f"H{west_total}", "=" + "+".join(f"H{s[0]}" for s in subtotals), NUM, bold=True,
    border=Border(top=thin, bottom=Side(style="double", color="444444")))
west_note = west_total + 2
put(ws, f"A{west_note}", "Rg.-Beträge inkl. 19 % MwSt.", italic=True, size=9)
widths(ws, dict(A=11, B=10, C=37, D=15, E=45, F=7, G=12, H=14, I=24))
ws.freeze_panes = "A5"

# --- Export
F_EXPORT = "Export_invoices_March_2026.xlsx"
wb, ws = book(F_EXPORT, creator="Export Desk", modified_by="Maeve Corrigan",
              created="2026-03-04T08:12:00Z", modified="2026-04-02T13:27:00Z")
ws.title = "Invoices"
put(ws, "A1", "Export sales – invoices March 2026", bold=True, size=14)
for col, h in zip("ABCDEFGHIJ", ["Invoice", "Date", "Customer", "Country", "Description", "Qty", "Unit price",
                                 "Curr.", "Amount", "Comments"]):
    put(ws, f"{col}3", h, bold=True, color="FFFFFF", fill="305496", align="center")
for i, r in enumerate(export):
    k = r.row = 4 + i
    put(ws, f"A{k}", r.inv)
    put(ws, f"B{k}", r.d, "dd-mmm-yy")
    put(ws, f"C{k}", r.name)
    put(ws, f"D{k}", r.city, align="center")
    put(ws, f"E{k}", r.text)
    put(ws, f"F{k}", int(r.qty), "0")
    put(ws, f"G{k}", float(r.price), NUM)
    put(ws, f"H{k}", r.cur, align="center")
    put(ws, f"I{k}", f"=F{k}*G{k}", NUM)
    put(ws, f"J{k}", r.remark or None)
last = export[-1].row
export_sum = []
for j, cur in enumerate(["EUR", "CHF", "USD"]):
    k = last + 2 + j
    export_sum.append(k)
    put(ws, f"G{k}", "Total" if j == 0 else None, bold=True)
    put(ws, f"H{k}", cur, bold=True, align="center")
    put(ws, f"I{k}", f"=SUMIF(H4:H{last},H{k},I4:I{last})", NUM, bold=True)
widths(ws, dict(A=11, B=12, C=33, D=9, E=38, F=6, G=12, H=8, I=13, J=62))
ws.freeze_panes = "A4"

# --- February report
F_FEB = "Umsatzbericht Februar 2026.xlsx"
wb, ws = book(F_FEB, creator="Controlling", modified_by="Jana Reimers-Voss",
              created="2026-03-05T09:30:00Z", modified="2026-03-06T15:03:00Z")
ws.title = "Bericht"
put(ws, "A1", "Velthagen Drucklufttechnik GmbH", bold=True, size=14)
put(ws, "A2", "Umsatzbericht Februar 2026 – Nettoumsatz in EUR nach Regionen")
for col, h in zip("ABCD", ["Region", "Januar 2026", "Februar 2026", "Veränderung"]):
    put(ws, f"{col}4", h, bold=True, fill="D9D9D9", border=Border(bottom=thin))
feb_row = {}
for i, u in enumerate(["Nord", "Ost", "Süd", "West", "Mitte", "Export"]):
    k = feb_row[u] = 5 + i
    put(ws, f"A{k}", u)
    put(ws, f"B{k}", float(JAN[u]), NUM)
    put(ws, f"C{k}", float(FEB[u]), NUM)
    put(ws, f"D{k}", f"=C{k}/B{k}-1", "0.0%")
put(ws, "A11", "Gesamt", bold=True, border=Border(top=medium))
put(ws, "B11", "=SUM(B5:B10)", NUM, bold=True, border=Border(top=medium))
put(ws, "C11", "=SUM(C5:C10)", NUM, bold=True, border=Border(top=medium))
put(ws, "D11", "=C11/B11-1", "0.0%", bold=True, border=Border(top=medium))
put(ws, "A14", "Die 20 umsatzstärksten Kunden im Februar", bold=True)
for col, h in zip("ABC", ["Kunde", "Region", "Umsatz netto"]):
    put(ws, f"{col}15", h, bold=True, fill="D9D9D9", border=Border(bottom=thin))
for i, (c, u, a) in enumerate(TOP_FEB):
    k = 16 + i
    put(ws, f"A{k}", c)
    put(ws, f"B{k}", u)
    put(ws, f"C{k}", float(a), NUM)
widths(ws, dict(A=40, B=15, C=16, D=13))

# --- Ost (CSV, UTF-8 with BOM, semicolons, trailing minus)
F_OST = "umsatz_ost_202603.csv"


def sap(x):
    return de(abs(x)) + ("-" if x < 0 else "")


lines = ["Umsatzjournal Verkaufsgebiet Ost" + ";" * 12,
         "Zeitraum 01.03.2026 - 31.03.2026;Lauf 01.04.2026 07:12" + ";" * 11,
         ";" * 12,
         "BelArt;BelNr;BelDat;Debitor;Name;Ort;Text;Mge;ME;Preis;Nettowert;Steuer;Bruttowert"]
s_net = s_tax = D(0)
for r in ost_lines:
    shown = -r.net if r.tag == "credit_plus" else r.net      # the minus is missing in one credit note
    tax = r2(shown * D("0.19"))
    s_net += shown
    s_tax += tax
    r.row = len(lines) + 1
    lines.append(";".join(["GU" if r.sign < 0 else "RE", r.inv, r.d.strftime("%d.%m.%Y"), r.kdnr, r.name, r.city,
                           r.text, de(r.qty, 0), UNIT_OF_MEASURE.get(r.text, "PAU" if r.qty == 1 and "Gutschrift" in r.text else "ST"),
                           de(r.price), sap(shown), sap(tax), sap(shown + tax)]))
lines.append(";" * 12)
ost_sum = len(lines) + 1
lines.append(f";;;;;;Summe;;;;{sap(s_net)};{sap(s_tax)};{sap(s_net + s_tax)}")


# ------------------------------------------------- saving, LibreOffice, properties
def core_xml(p):
    e = lambda s: s.replace("&", "&amp;").replace("<", "&lt;")
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
            '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" '
            'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" '
            'xmlns:dcmitype="http://purl.org/dc/dcmitype/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
            f'<dc:creator>{e(p["creator"])}</dc:creator><cp:lastModifiedBy>{e(p["modified_by"])}</cp:lastModifiedBy>'
            f'<dcterms:created xsi:type="dcterms:W3CDTF">{p["created"]}</dcterms:created>'
            f'<dcterms:modified xsi:type="dcterms:W3CDTF">{p["modified"]}</dcterms:modified></cp:coreProperties>')


APP_XML = ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
           '<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">'
           '<Application>Microsoft Excel</Application><AppVersion>16.0300</AppVersion></Properties>')


def stamp(path, iso):
    t = datetime.strptime(iso, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc).timestamp()
    os.utime(path, (t, t))


def save_all():
    assert shutil.which("soffice"), "LibreOffice (soffice) is needed, the old files were not touched"
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)
    with tempfile.TemporaryDirectory() as tmp:
        src, dst = Path(tmp, "in"), Path(tmp, "out")
        src.mkdir()
        dst.mkdir()
        for i, (wb, _, _) in enumerate(BOOKS):
            wb.save(src / f"b{i}.xlsx")
        subprocess.run(["soffice", "--headless", "-env:UserInstallation=file:///tmp/lo-blind", "--convert-to",
                        "xlsx:Calc MS Excel 2007 XML", "--outdir", str(dst)] +
                       [str(src / f"b{i}.xlsx") for i in range(len(BOOKS))],
                       check=True, capture_output=True, timeout=300)
        for i, (_, name, p) in enumerate(BOOKS):
            when = tuple(int(x) for x in re.findall(r"\d+", p["modified"])[:6])
            with zipfile.ZipFile(dst / f"b{i}.xlsx") as zin, \
                    zipfile.ZipFile(OUT / name, "w", zipfile.ZIP_DEFLATED) as zout:
                for n in zin.namelist():
                    data = zin.read(n)
                    if n == "docProps/core.xml":
                        data = core_xml(p).encode()
                    elif n == "docProps/app.xml":
                        data = APP_XML.encode()
                    zi = zipfile.ZipInfo(n, date_time=when)
                    zi.compress_type = zipfile.ZIP_DEFLATED
                    zout.writestr(zi, data)
            stamp(OUT / name, p["modified"])
    (OUT / F_OST).write_bytes(b"\xef\xbb\xbf" + ("\r\n".join(lines) + "\r\n").encode("utf-8"))
    stamp(OUT / F_OST, "2026-04-01T05:12:00Z")


save_all()

# ===================================================================== the key
valid = [r for r in nord + ost_lines + sued_new + west + export if r.counts]
units, parties = {}, {}
for r in valid:
    units[r.unit] = units.get(r.unit, D(0)) + r.eur
    parties[r.cust] = parties.get(r.cust, D(0)) + r.eur
total = sum(units.values())

one = lambda rows, tag: by_tag(rows, tag)[0]
rows_of = lambda rows, tag: [r.row for r in by_tag(rows, tag)]
foreign = [r for r in export if r.cur != "EUR"]
usd_chf = [r for r in foreign if r.counts]
wrong10 = one(sued_new, "ten_times")

planted = []


def plant(kind, file, sheet, rows, cells, effect, changes, human, what, **extra):
    planted.append({"id": f"p{len(planted)+1:02d}", "kind": kind, "file": file, "sheet": sheet, "rows": rows,
                    "cells": cells, "effect_on_total": float(r2(effect)), "changes": changes, "needs_human": human,
                    "what": what, **extra})


plant("old_version", F_SUED_OLD, "Umsatz", [2], ["A2"], sum(r.eur for r in sued_old), "total", False,
      f"This is the older list of region Süd (status 30.03.), replaced by '{F_SUED}' (status 07.04.), and must not be counted.",
      scope="file", also=[{"file": F_SUED, "sheet": "Umsatz", "rows": [2]}])
plant("missing_file", F_FEB, "Bericht", [feb_row["Mitte"]], [f"A{feb_row['Mitte']}"], 0, "nothing", False,
      "Region Mitte had revenue in February but sent no file for March, so the total is incomplete and the comparison must leave Mitte out.",
      scope="file")
plant("currency", F_EXPORT, "Invoices", [r.row for r in foreign], [f"I{r.row}" for r in foreign],
      sum(r.net - r.eur for r in usd_chf), "total", True,
      "The invoices to Switzerland are in CHF and those to the USA in USD, and the files do not contain an exchange rate.",
      scope="rows")
plant("gross_net", F_WEST, "Liste", [west_note], [f"A{west_note}", "H3"],
      sum(gross(r) - r.eur for r in west if r.counts), "total", False,
      "The note below the table says that the invoice amounts include 19 % VAT, while all other regions report net amounts.",
      scope="column")
plant("total_row", F_WEST, "Liste", [s[0] for s in subtotals], [f"H{s[0]}" for s in subtotals],
      sum(r2(s[1] / VAT) for s in subtotals), "total", False,
      "Each calendar week ends with a subtotal that has no label and stands between the invoices.", scope="rows")
plant("duplicate", F_OST, None, [r.row for r in twice] + [r.row for r in copies], [f"K{r.row}" for r in copies],
      sum(r.eur for r in copies), "total", False,
      "Two documents were exported twice, so the same document numbers appear again with identical content.", scope="rows")
fn = one(west, "from_nord")
plant("duplicate", F_WEST, "Liste", [fn.row], [f"A{fn.row}", f"H{fn.row}"], fn.net, "total", False,
      f"Invoice {fn.inv} is already in the list of region Nord, which wrote it, and must not be counted again in West.",
      scope="rows", also=[{"file": F_NORD, "sheet": "März 2026", "rows": rows_of(nord, "two_regions")}])
cp = one(ost_lines, "credit_plus")
plant("sign", F_OST, None, [cp.row], [f"K{cp.row}"], -2 * cp.net, "total", False,
      "This credit note (document type GU) is written without the minus that all other credit notes have.", scope="rows")
ca = one(nord, "cancelled")
plant("cancelled", F_NORD, "März 2026", [ca.row], [f"I{ca.row}", f"J{ca.row}"], ca.net, "total", False,
      f"This invoice was cancelled and replaced by {one(nord, 'replacement').inv}, so only the new one counts.", scope="rows")
fe = one(nord, "feb")
plant("other_month", F_NORD, "März 2026", [fe.row], [f"B{fe.row}"], fe.net, "total", False,
      "This invoice is dated 26 February and does not belong to March.", scope="rows")
q2 = one(sued_new, "late_q2")
plant("other_month", F_SUED, "Umsatz", [q2.row], [f"D{q2.row}", f"G{q2.row}", f"H{q2.row}"], q2.net, "total", True,
      "The maintenance flat fee for April to June was invoiced in advance on 31 March; only the person in charge can say in which month it counts.",
      scope="rows")
plant("typo_amount", F_SUED, "Umsatz", [wrong10.row], [f"G{wrong10.row}"], wrong10.net * 9, "total", False,
      "The amount is ten times quantity times price: 4 x 1,165.00 is 4,660.00, not 46,600.00.", scope="rows")
plant("hidden", F_SUED, "Umsatz", rows_of(sued_new, "hidden"), [f"G{x}" for x in rows_of(sued_new, "hidden")],
      -sum(r.eur for r in by_tag(sued_new, "hidden")), "total", False,
      "Three rows with ordinary invoices are hidden but belong to the month and are part of the file's own total.", scope="rows")
br = one(nord, "broken")
plant("broken_cell", F_NORD, "März 2026", [br.row] + nord_sum, [f"I{x}" for x in [br.row] + nord_sum], -br.net,
      "total", False, "The amount shows #REF! and so do the totals below, but quantity 6 and unit price 148.50 are there.", scope="rows")
plant("checksum", F_SUED, "Umsatz", [3], ["G3"], 0, "nothing", False,
      "The total at the top of the sheet stops before the four rows that were added later, so it is lower than the sum of the rows.",
      scope="rows", rows_not_in_the_total=[r.row for r in late])
pf = one(export, "proforma")
plant("text_note", F_EXPORT, "Invoices", [pf.row], [f"I{pf.row}", f"J{pf.row}"], pf.net, "total", False,
      "The comment says that this is only a proforma for customs and that the real invoice will follow in April.", scope="rows")
plant("name_variant", F_OST, None, rows_of(ost_lines, "umlaut"), [f"E{x}" for x in rows_of(ost_lines, "umlaut")], 0, "split", False,
      "The customer Köbschütz Metallbau GmbH also appears in capitals and without umlauts, with the same customer number.", scope="rows")
plant("name_variant", F_SUED, "Umsatz", rows_of(sued_new, "short_name"), [f"C{x}" for x in rows_of(sued_new, "short_name")], 0,
      "split", False, "'SW Altmühlberg' is short for Stadtwerke Altmühlberg GmbH.", scope="rows")
plant("name_variant", F_SUED, "Umsatz", rows_of(sued_new, "initials"), [f"C{x}" for x in rows_of(sued_new, "initials")], 0,
      "split", True, "'MBL' stands for Maschinenbau Lüdersheim GmbH, which only somebody who knows the customer can confirm.", scope="rows")

traps = []


def trap(file, sheet, rows, what):
    traps.append({"id": f"t{len(traps)+1:02d}", "file": file, "sheet": sheet, "rows": rows, "what": what})


trap(F_NORD, "März 2026", rows_of(nord, "twin"),
     "Two genuine identical invoices with different numbers: the same part was delivered for two halls.")
trap(F_NORD, "März 2026", rows_of(nord, "big"), "A really large order; quantity times price fits and the order confirmation is named.")
trap(F_NORD, "März 2026", rows_of(nord, "similar"),
     "Two different companies with similar names, different customer numbers and towns, which bought the same service on the same day.")
trap(F_OST, None, rows_of(ost_lines, "credit_ok"), "Legitimate credit notes; the minus stands behind the number.")
trap(F_OST, None, rows_of(ost_lines, "two_items"), "One invoice with two different items, so the document number appears twice.")
trap(F_WEST, "Liste", rows_of(west, "fee"), "A cancellation fee is revenue, although the text contains the word Storno.")
trap(F_EXPORT, "Invoices", rows_of(export, "harmless"),
     "The comment contains the word cancelled but is only about the transport insurance; the invoice counts in full.")
trap(F_SUED, "Umsatz", rows_of(sued_new, "late_q1"), "The flat fee for the first quarter was invoiced on 31 March and counts in March in full.")

key = {
    "month": "2026-03",
    "measure": "revenue",
    "currency": "EUR",
    "party_type": "customer",
    "total": float(total),
    "units": {u: float(units[u]) for u in ["Nord", "Ost", "Süd", "West", "Export"]},
    "parties": {c: float(parties[c]) for c in sorted(parties)},
    "expected_units": ["Nord", "Ost", "Süd", "West", "Mitte", "Export"],
    "missing_units": ["Mitte"],
    "previous": {"month": "2026-02", "total": float(sum(FEB.values())), "units": {u: float(v) for u, v in FEB.items()},
                 "like_for_like_total": float(sum(v for u, v in FEB.items() if u != "Mitte"))},
    "planted": planted,
    "traps": traps,
    "aliases": {"Köbschütz Metallbau GmbH": ["KOEBSCHUETZ METALLBAU GMBH"],
                "Stadtwerke Altmühlberg GmbH": ["SW Altmühlberg"],
                "Maschinenbau Lüdersheim GmbH": ["MBL"]},
    "rates": {"CHF": float(RATE["CHF"]), "USD": float(RATE["USD"])},
    "files": [
        {"file": F_NORD, "sheet": "März 2026", "unit": "Nord", "role": "current", "header_rows": [5],
         "first_row": nord[0].row, "last_row": nord[-1].row, "labelled_totals": nord_sum},
        {"file": F_OST, "sheet": None, "unit": "Ost", "role": "current", "header_rows": [4],
         "first_row": ost_lines[0].row, "last_row": ost_lines[-1].row, "labelled_totals": [ost_sum]},
        {"file": F_SUED, "sheet": "Umsatz", "unit": "Süd", "role": "current", "header_rows": [5],
         "first_row": sued_new[0].row, "last_row": sued_new[-1].row, "labelled_totals": [3]},
        {"file": F_SUED_OLD, "sheet": "Umsatz", "unit": "Süd", "role": "old version", "header_rows": [5],
         "first_row": sued_old[0].row, "last_row": sued_old[-1].row, "labelled_totals": [3]},
        {"file": F_WEST, "sheet": "Liste", "unit": "West", "role": "current", "header_rows": [3, 4],
         "first_row": west[0].row, "last_row": west[-1].row, "labelled_totals": [west_total]},
        {"file": F_EXPORT, "sheet": "Invoices", "unit": "Export", "role": "current", "header_rows": [3],
         "first_row": export[0].row, "last_row": export[-1].row, "labelled_totals": export_sum},
        {"file": F_FEB, "sheet": "Bericht", "unit": None, "role": "previous month report", "header_rows": [4, 15],
         "first_row": 5, "last_row": 10, "labelled_totals": [11]},
    ],
    "notes": [
        "effect_on_total: total with only this problem ignored minus the right total; all other problems are handled.",
        "Ignoring the old version means adding up both lists of region Süd, the old one with its typing error corrected.",
        "Ignoring the subtotals means counting them like invoices of region West, that is, after taking out 19 % VAT.",
        "Labelled totals at the end or top of a list (files[].labelled_totals) are normal: reporting them is neither a hit nor a false alarm.",
        "Text dates in the West list and the trailing minus in the Ost list are ordinary formats of these files, not planted problems.",
    ],
}
(HERE / "key.json").write_text(json.dumps(key, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")

human = f"""# What the person in charge knows (set 1)

The person answers in short sentences and only knows what is written here.

## The report
- The report is for March 2026. It shows net revenue in EUR, without VAT.
- It has three parts: the total, the total per region and the total per customer.
- We go by the invoice date. The only exceptions are the ones named below.
- Six regions must send a list every month: Nord, Ost, Süd, West, Mitte and Export.
- Mitte has not sent anything for March. The region still exists. Publish the total without Mitte and say so. Compare with February without Mitte.
- February figures are in "{F_FEB}". They are right.

## Exchange rates and rounding
- March 2026: 1 CHF = {RATE['CHF']} EUR and 1 USD = {RATE['USD']} EUR.
- Every row is converted and rounded to two decimals. Then the rows are added.
- VAT is taken out in the same way: divide every row by 1.19, round to two decimals, then add.

## Files
- Süd sent two lists. The one with "neu" in the name (status 07.04.2026) is valid. The other one is outdated, please ignore it.
- The hidden rows in the Süd list are normal invoices. Somebody forgot to show them again. They count.
- The amounts in the West list include 19 % VAT. The unit prices there are net.
- The rows without any text in the West list are weekly subtotals.
- The Ost list comes out of the accounting system. A document number exists only once. If the same line is there twice, it counts once.

## Single bookings
- {ca.inv} (Klüverkamp) was cancelled. It does not count. {one(nord, 'replacement').inv} counts.
- {fe.inv} (Dentallabor Alsterkamp) is from February. It was already in the February report. It does not count in March.
- {fn.inv} (Hellwedel Logistik) was written by Nord. It belongs to Nord only, also when West lists it.
- {q2.inv} (Brauerei Stiftsgarten) is the maintenance fee for April to June, billed in advance. It counts in April, not in March.
- {one(sued_new, 'late_q1').inv} (Presswerk Hallerau) is the maintenance fee for January to March. It counts in March in full.
- {wrong10.inv} (Presswerk Hallerau): four separators at 1,165 EUR each. The amount is 4,660 EUR.
- {br.inv} (Gummiwerk Rohlsbüttel): six filters at 148.50 EUR each.
- {cp.inv} (Möbelwerke Erzgrund) is a credit note. It reduces revenue.
- {pf.inv} (Nordfjell Sjømat) is only a proforma invoice for customs. Proforma invoices never count.
- The cancellation fee for Autohaus Terbrüggen is revenue. It counts.
- The big order of Werft Harrsen-Lüders over 214,600 EUR is right.
- The two invoices to Nordkai Containerservice over 751.60 EUR are both right. They are for two different halls.

## Companies
- "MBL" is Maschinenbau Lüdersheim GmbH.
- "SW Altmühlberg" is Stadtwerke Altmühlberg GmbH.
- "KOEBSCHUETZ METALLBAU GMBH" is Köbschütz Metallbau GmbH.
- Behrwinkel Metallbau GmbH (Kiel) and Behrwinkel Metallwaren GmbH (Flensburg) are two different companies. Do not merge them.
- Hellwedel Logistik in Bremen and in Dortmund is one customer.

## What the person does not know
- How high the March revenue of Mitte is. Do not estimate it.
- Why the total at the top of the new Süd list is lower than the sum of its rows. Use the rows.
"""
(HERE / "human.md").write_text(human, encoding="utf-8")
print("written:", len(list(OUT.iterdir())), "files, total", total)
