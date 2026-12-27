"""Writes the sample files: two months of a made-up stationery wholesaler, Karo & Linie GmbH.

Every region sends its sales in its own way, as in real life. The script plants the mistakes on
purpose and writes the right answer to tests/sample-key.json. The app never reads that file.

    pip install openpyxl
    python samples/make.py
"""

import json
import re
import zipfile
from datetime import date, datetime, timedelta
from decimal import ROUND_HALF_UP, Decimal
from io import BytesIO
from pathlib import Path
from random import Random

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side

HERE = Path(__file__).parent
KEY = HERE.parent / "tests" / "sample-key.json"
CENT = Decimal("0.01")

# Unit prices per product group. Amount = quantity x price, so a slipped decimal point can be proven.
PRICES = {
    "Hefte": ["0.89", "1.45", "2.30", "3.80"],
    "Stifte": ["1.15", "3.25", "6.90", "14.50"],
    "Tinte": ["2.35", "4.60", "6.80"],
    "Papier": ["3.95", "4.75", "7.20"],
}

# Customer, name in the file, sales in thousand euros for October, November and December.
CUSTOMERS = {
    "Nord": [
        ("Papierhaus Vennemann", "Papierhaus Vennemann GmbH", 96.2, 59.8, 20.6),
        ("Kontor Weyhland", "Kontor Weyhland KG", 71.0, 73.5, 92.0),
        ("Schreibwaren Ahlenbrook", "Schreibwaren Ahlenbrook", 62.0, 65.0, 81.0),
        ("Buch & Bogen Harmsen", "Buch & Bogen Harmsen", 48.0, 49.0, 61.0),
        ("Schulbedarf Nordlicht", "Schulbedarf Nordlicht eG", 55.0, 58.0, 52.0),
        ("Müßig & Partner", "Müßig & Partner GbR", 44.0, 45.0, 56.0),
        ("Deichkontor Petermöhl", "Deichkontor Petermöhl", 36.0, 36.0, 43.0),
    ],
    "Ost": [
        ("Papierhaus Vennemann", "VENNEMANN PAPIERHAUS", 78.3, 49.6, 17.2),
        ("Hefterei Kolbenz", "HEFTEREI KOLBENZ", 52.0, 55.0, 66.0),
        ("Tintenfass Leubnitz", "TINTENFASS LEUBNITZ", 41.0, 41.0, 48.0),
        ("Bürowelt Pleissner", "BUEROWELT PLEISSNER GMBH", 49.0, 51.0, 58.0),
        ("Schulkiste Erzholz", "SCHULKISTE ERZHOLZ", 28.0, 31.0, 29.0),
        ("Kopierwerk Elstertal", "KOPIERWERK ELSTERTAL", 22.0, 23.0, 27.0),
        ("Atelier Blaustift", "ATELIER BLAUSTIFT", 17.0, 18.0, 25.0),
    ],
    "Süd": [
        ("Papierhaus Vennemann", "PHV Filiale Ulm", 61.9, 38.4, 14.1),
        ("Kanzleibedarf Obermoser", "Kanzleibedarf Obermoser", 84.0, 49.0, 88.0),
        ("Papeterie Grünspecht", "Papeterie Grünspecht", 72.0, 77.0, 94.0),
        ("Ranzen & Riemen Allgäu", "Ranzen & Riemen Allgäu", 66.0, 63.0, 74.0),
        ("Zettel & Falz Aumühl", "Zettel & Falz Aumühl", 58.0, 61.0, 63.0),
        ("Lernland Donauried", "Lernland Donauried", 71.0, 75.0, 66.0),
        ("Buchhandlung Sonnfels", "Buchhandlung Sonnfels", 55.0, 57.0, 85.0),
    ],
    "West": [
        ("Rheinkontor Ahlefeld", "Rheinkontor Ahlefeld", 88.0, 91.0, 99.0),
        ("Bürohaus Siepmöller", "Bürohaus Siepmöller", 74.0, 72.0, 78.0),
        ("Kaufhaus Lohbeck", "Kaufhaus Lohbeck", 69.0, 73.0, 96.0),
        ("Schreibstube Erftbrück", "Schreibstube Erftbrück", 61.0, 63.0, 67.0),
        ("Schulring Westfeld", "Schulring Westfeld eG", 49.0, 50.0, 45.0),
    ],
    "Schweiz": [
        ("Papeterie Lindensee", "Papeterie Lindensee AG", 71.0, 69.0, 80.0),
        ("Tessinato Ufficio", "Tessinato Ufficio SA", 58.0, 55.0, 64.0),
        ("Librairie Montrivage", "Librairie Montrivage SA", 49.0, 48.0, 61.0),
        ("Kontor Rheinknie", "Kontor Rheinknie AG", 44.0, 43.0, 47.0),
        ("Schulmaterial Aarebrugg", "Schulmaterial Aarebrugg", 34.0, 33.0, 36.0),
    ],
}
MONTHS = {10: (2, "Oktober"), 11: (3, "November"), 12: (4, "Dezember")}
CHF_RATE = {11: Decimal("1.0694"), 12: Decimal("1.0712")}
HARMLESS = ["Teillieferung", "Express", "Abholung durch Kunden", "Rahmenvertrag", "2 % Skonto bis 14 Tage",
            "neue Lieferadresse", "Muster lagen bei", "per Spedition", "Lieferschein fehlt noch"]
HARMLESS_EN = ["partial delivery", "express", "framework contract", "new delivery address", "picked up by customer"]


def cents(value) -> Decimal:
    return Decimal(value).quantize(CENT, ROUND_HALF_UP)


def german(value: Decimal) -> str:
    """1234.5 -> '1.234,50', with the minus behind the number as the old ERP system prints it."""
    text = f"{abs(value):,.2f}".translate(str.maketrans(",.", ".,"))
    return f"{text}-" if value < 0 else text


def workdays(month: int) -> list[date]:
    day, days = date(2026, month, 1), []
    while day.month == month:
        if day.weekday() < 5:
            days.append(day)
        day += timedelta(days=1)
    return days


def bookings(rnd: Random, region: str, month: int, first_number: int, number: str, rate=Decimal(1)) -> list[dict]:
    """Splits the sales of each customer into invoices with quantity, price and date."""
    column, _ = MONTHS[month]
    rows = []
    for customer, written, *sales in CUSTOMERS[region]:
        target = sales[column - 2] * 1000 / float(rate)
        parts = [rnd.uniform(0.5, 1.6) for _ in range(max(3, round(target / 9500)))]
        for part in parts:
            group = rnd.choice(list(PRICES))
            price = Decimal(rnd.choice(PRICES[group]))
            quantity = max(1, round(target * part / sum(parts) / float(price) / 10)) * 10
            rows.append(dict(customer=customer, written=written, group=group, quantity=quantity, price=price,
                             amount=quantity * price, day=rnd.choice(workdays(month)), remark=""))
    rows.sort(key=lambda r: r["day"])
    for i, row in enumerate(rows):
        row["number"] = number.format(first_number + i)
        if rnd.random() < 0.16:
            row["remark"] = rnd.choice(HARMLESS_EN if region == "Schweiz" else HARMLESS)
    return rows


# ---- writing the workbooks ----------------------------------------------------------------------

THIN = Border(bottom=Side(style="thin", color="C9CED8"))


def save(book: Workbook, path: Path, author: str, modified: datetime, results: dict[str, Decimal] | None = None):
    """Saves with fixed dates and adds the results of formulas, which openpyxl leaves out."""
    raw = BytesIO()
    book.properties.creator = book.properties.lastModifiedBy = author
    book.properties.created = modified - timedelta(days=2)
    book.save(raw)
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(raw) as old, zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as new:
        for item in old.infolist():
            text = old.read(item.filename)
            if item.filename == "docProps/core.xml":
                text = re.sub(rb"(<dcterms:modified[^>]*>)[^<]*", rb"\g<1>" + modified.strftime("%Y-%m-%dT%H:%M:%SZ").encode(), text)
            if item.filename == "xl/worksheets/sheet1.xml":
                for cell, value in (results or {}).items():
                    text = re.sub(rf'(<c r="{cell}"[^>]*><f>[^<]*</f>)<v ?/?>(</v>)?'.encode(), rf"\g<1><v>{value}</v>".encode(), text)
            info = zipfile.ZipInfo(item.filename, (2026, 1, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            new.writestr(info, text)


def widths(sheet, *sizes):
    for letter, size in zip("ABCDEFGHIJ", sizes):
        sheet.column_dimensions[letter].width = size


def header(sheet, row, titles, fill=None, color="000000", font="Calibri"):
    for column, title in enumerate(titles, 1):
        cell = sheet.cell(row, column, title)
        cell.font = Font(name=font, bold=True, color=color)
        cell.border = THIN
        if fill:
            cell.fill = PatternFill("solid", fgColor=fill)


def write_north(path, rows, month, modified):
    """Tidy at first sight: amounts worked out by Excel, one typed over. The last row is a total without a label."""
    _, name = MONTHS[month]
    book = Workbook()
    sheet = book.active
    sheet.title = f"{name} 2026"
    sheet["A1"] = f"Vertriebsregion Nord: Umsätze {name} 2026"
    sheet["A1"].font = Font(name="Calibri", bold=True, size=14)
    sheet["A2"] = f"Stand {modified:%d.%m.%Y}, alle Beträge netto in EUR"
    header(sheet, 4, ["Re-Nr.", "Datum", "Kunde", "Warengruppe", "Menge", "Einzelpreis", "Betrag netto", "Bemerkung"], "DCE6F5")
    results = {}
    for i, r in enumerate(rows, 5):
        r["cell"] = f"G{i}"
        if "typed" not in r:
            results[r["cell"]] = r["amount"]
        for column, value in enumerate([r["number"], r["day"], r["written"], r["group"], r["quantity"], float(r["price"]), float(r["typed"]) if "typed" in r else f"=E{i}*F{i}", r["remark"] or None], 1):
            sheet.cell(i, column, value).border = THIN
        sheet.cell(i, 2).number_format = "DD.MM.YYYY"
        sheet.cell(i, 5).number_format = "#,##0"
        for column in (6, 7):
            sheet.cell(i, column).number_format = "#,##0.00"
    last = len(rows) + 4
    total = sum(cents(r.get("typed", r["amount"])) for r in rows)
    sheet.cell(last + 1, 7, f"=SUM(G5:G{last})").number_format = "#,##0.00"
    sheet.cell(last + 1, 7).font = Font(name="Calibri", bold=True)
    widths(sheet, 12, 11, 28, 13, 8, 11, 13, 34)
    sheet.freeze_panes = "A5"
    save(book, path, "M. Hinrichs", modified, {**results, f"G{last + 1}": total})
    return total, f"G{last + 1}"


def write_east(path, rows, modified):
    """An export of the old ERP system: capitals, no title, every number is text."""
    book = Workbook()
    sheet = book.active
    sheet.title = "Export"
    header(sheet, 1, ["BELEGNR", "BELEGDATUM", "KUNDENNAME", "WGR", "NETTOWERT", "WAEHRG", "TEXT"], font="Arial")
    codes = {group: f"{10 * (i + 1)} {group.upper()}" for i, group in enumerate(PRICES)}
    for i, r in enumerate(rows, 2):
        for column, value in enumerate([r["number"], f"{r['day']:%d.%m.%Y}", r["written"], codes[r["group"]], german(r["amount"]), "EUR", r["remark"].upper() or None], 1):
            cell = sheet.cell(i, column, value)
            cell.font = Font(name="Arial", size=10)
            if column == 5:
                cell.alignment = Alignment(horizontal="right")
        r["cell"] = f"E{i}"
    widths(sheet, 11, 12, 30, 12, 13, 9, 46)
    save(book, path, "ERPBATCH", modified)


def write_south(path, rows, month, modified):
    """Handmade, with a yellow header and a remark column that matters."""
    _, name = MONTHS[month]
    book = Workbook()
    sheet = book.active
    sheet.title = "Umsatz"
    sheet["B1"] = f"Süd {name}"
    sheet["B1"].font = Font(name="Calibri", bold=True, size=12)
    header(sheet, 3, ["Nr", "Rechnungsdatum", "Kundenname", "Artikelgruppe", "Stück", "Preis", "Umsatz €", "Notiz"], "FFE699")
    for i, r in enumerate(rows, 4):
        for column, value in enumerate([r["number"], r["day"], r["written"], r["group"], r["quantity"], float(r["price"]), float(r["amount"]), r["remark"] or None], 1):
            sheet.cell(i, column, value)
        sheet.cell(i, 2).number_format = "DD.MM.YY"
        for column in (6, 7):
            sheet.cell(i, column).number_format = '#,##0.00\\ "€"'
        r["cell"] = f"G{i}"
    widths(sheet, 12, 15, 26, 14, 8, 11, 15, 46)
    save(book, path, "Resi Haslinger", modified)


def write_switzerland(path, rows, month, modified):
    """English, Swiss francs, US dates as text, the exchange rate in the title."""
    book = Workbook()
    sheet = book.active
    sheet.title = "Sales"
    sheet["A1"] = f"Sales Switzerland {month}/2026"
    sheet["A1"].font = Font(name="Calibri", bold=True, size=12)
    sheet["A2"] = f"Exchange rate of the month: 1 CHF = {CHF_RATE[month]} EUR"
    # An English list, but the product groups come from the German master data.
    header(sheet, 4, ["Invoice", "Date", "Customer", "Category", "Qty", "Unit price", "Net sales (CHF)", "Remarks"], "1F2A44", "FFFFFF")
    for i, r in enumerate(rows, 5):
        for column, value in enumerate([r["number"], f"{r['day']:%m/%d/%Y}", r["written"], r["group"], r["quantity"], float(r["price"]), float(r["amount"]), r["remark"] or None], 1):
            sheet.cell(i, column, value)
        for column in (6, 7):
            sheet.cell(i, column).number_format = "#,##0.00"
        r["cell"] = f"G{i}"
    widths(sheet, 11, 12, 26, 12, 8, 11, 16, 26)
    save(book, path, "L. Baumgartner", modified)


def write_west(path, november, december, modified):
    """One row per customer, two months side by side, in thousand euros."""
    book = Workbook()
    sheet = book.active
    sheet.title = "Übersicht"
    sheet["A1"] = "Region West, Umsatz netto in T€"
    sheet["A1"].font = Font(name="Calibri", bold=True, size=12)
    header(sheet, 3, ["Kunde", "Nov 26", "Dez 26"], "D9EAD3")
    for i, (_, written, *_rest) in enumerate(CUSTOMERS["West"], 4):
        sheet.cell(i, 1, written)
        sheet.cell(i, 2, float(november[written] / 1000)).number_format = "#,##0.0"
        sheet.cell(i, 3, float(december[written] / 1000)).number_format = "#,##0.0"
    last = 3 + len(CUSTOMERS["West"])
    results = {}
    sheet.cell(last + 1, 1, "Gesamt").font = Font(name="Calibri", bold=True)
    for letter, column, values in (("B", 2, november), ("C", 3, december)):
        cell = sheet.cell(last + 1, column, f"=SUM({letter}4:{letter}{last})")
        cell.number_format, cell.font = "#,##0.0", Font(name="Calibri", bold=True)
        results[f"{letter}{last + 1}"] = sum(values.values()) / 1000
    widths(sheet, 28, 11, 11)
    save(book, path, "Jo Terhaar", modified, results)


def write_october(path, modified):
    """Last month's report, made by hand. It lists the biggest customer under three names, too."""
    rnd = Random(10)
    book = Workbook()
    sheet = book.active
    sheet.title = "Oktober 2026"
    sheet["A1"] = "Karo & Linie GmbH, Monatsbericht Oktober 2026"
    sheet["A1"].font = Font(name="Calibri", bold=True, size=14)
    sheet["A2"] = "Umsatz netto in EUR"
    header(sheet, 4, ["Region", "Kunde", "Umsatz"], "D0D5E8")
    row, result, results, subtotals = 5, {}, {}, []
    for region, customers in CUSTOMERS.items():
        start = row
        for customer, written, october, *_ in customers:
            amount = cents(october * 1000 + rnd.uniform(-400, 400))
            result[(region, customer)] = result.get((region, customer), Decimal(0)) + amount
            for column, value in enumerate([region, written, float(amount)], 1):
                sheet.cell(row, column, value)
            sheet.cell(row, 3).number_format = "#,##0.00"
            row += 1
        sheet.cell(row, 1, f"Summe {region}").font = Font(name="Calibri", bold=True)
        sheet.cell(row, 3, f"=SUM(C{start}:C{row - 1})").number_format = "#,##0.00"
        results[f"C{row}"] = sum(v for (r, _), v in result.items() if r == region)
        subtotals.append(f"C{row}")
        row += 1
    sheet.cell(row, 1, "Gesamt").font = Font(name="Calibri", bold=True)
    sheet.cell(row, 3, "=" + "+".join(subtotals)).number_format = "#,##0.00"
    results[f"C{row}"] = sum(result.values())
    widths(sheet, 14, 30, 15)
    save(book, path, "Controlling", modified, results)
    return result


# ---- the two months -----------------------------------------------------------------------------

def find(rows, customer, low, high):
    """The first invoice of a customer within a range of amounts."""
    return next(r for r in rows if r["customer"] == customer and low <= r["amount"] <= high)


def biggest(rows, customer):
    return max((r for r in rows if r["customer"] == customer), key=lambda r: r["amount"])


def summary(rows_by_region: dict[str, list[dict]]) -> dict:
    units, parties = {}, {}
    for region, rows in rows_by_region.items():
        for r in rows:
            euros = r.get("euros", r["amount"])
            units[region] = units.get(region, Decimal(0)) + euros
            parties[r["customer"]] = parties.get(r["customer"], Decimal(0)) + euros
    return dict(total=sum(units.values()), units=units, parties=dict(sorted(parties.items(), key=lambda p: -p[1])))


def november(october):
    folder, rnd = HERE / "2026-11", Random(2611)
    north = bookings(rnd, "Nord", 11, 4411, "RE-{}")
    east = bookings(rnd, "Ost", 11, 90021834, "{}")
    south = bookings(rnd, "Süd", 11, 1187, "S-{}")
    swiss = bookings(rnd, "Schweiz", 11, 3307, "INV-{}", CHF_RATE[11])

    # Someone typed a zero too many. Quantity times price still gives the right amount.
    slip = next(r for r in north[16:] if 6500 <= r["amount"] <= 8600 and r["customer"] != "Papierhaus Vennemann")
    slip["typed"] = slip["amount"] * 10

    # South: an invoice of 30 November for goods that were delivered in December. A sale counts with the delivery.
    late = dict(customer="Kanzleibedarf Obermoser", written="Kanzleibedarf Obermoser", group="Papier", quantity=9200, price=Decimal("4.20"),
                amount=Decimal("38640.00"), day=date(2026, 11, 30), remark="Lieferung 02.12.", number=f"S-{1187 + len(south)}")
    # South: an invoice of North that is in both files.
    shared = next(r for r in north if r["customer"] == "Müßig & Partner" and r["amount"] > 9000)
    copy = {**shared, "written": "Muessig u. Partner"}
    # South: two invoices that are already part of October.
    early = [dict(customer="Lernland Donauried", written="Lernland Donauried", group="Hefte", quantity=1200, price=Decimal("2.30"), amount=Decimal("2760.00"), day=date(2026, 10, 30), remark="", number="S-1185"),
             dict(customer="Papeterie Grünspecht", written="Papeterie Grünspecht", group="Tinte", quantity=740, price=Decimal("4.60"), amount=Decimal("3404.00"), day=date(2026, 10, 30), remark="", number="S-1186")]
    # East: goods that came back. Only the remark says so, in words no list of keywords would expect.
    returned = dict(customer="Bürowelt Pleissner", written="BUEROWELT PLEISSNER GMBH", group="Papier", quantity=6800, price=Decimal("3.85"), amount=Decimal("26180.00"),
                    day=date(2026, 11, 19), remark="nicht abgeladen, LKW wieder hier", number=str(90021834 + len(east)))
    east.append(returned)
    # South: why the biggest customer buys less. Easy to miss among all the harmless remarks.
    biggest(south, "Papierhaus Vennemann")["remark"] = "neuer Einkäufer, holt Vergleichsangebote"

    south_file = early + [*south[:21], copy, *south[21:], late]
    # The older version of South ends on the day it was saved, and one price was corrected later.
    old = [dict(r) for r in south_file if r["day"] <= date(2026, 11, 20)]
    changed = next(r for r in old if r["customer"] == "Ranzen & Riemen Allgäu")
    changed["price"] += Decimal("0.20")
    changed["amount"] = changed["quantity"] * changed["price"]

    total_north, cell_north = write_north(folder / "Umsatz Nord November 2026.xlsx", north, 11, datetime(2026, 12, 2, 9, 14))
    write_east(folder / "Ost_Nov26.xlsx", east, datetime(2026, 12, 1, 6, 0))
    write_south(folder / "Süd_Nov_final.xlsx", old, 11, datetime(2026, 11, 20, 16, 52))
    write_south(folder / "Süd_Nov_final_neu.xlsx", south_file, 11, datetime(2026, 12, 2, 11, 37))
    write_switzerland(folder / "Sales Switzerland 11-2026.xlsx", swiss, 11, datetime(2026, 12, 3, 8, 5))
    for r in swiss:
        r["euros"] = cents(r["amount"] * CHF_RATE[11])

    # What Excel's SUM gives over the amount columns: text counts as nothing, everything else counts.
    naive = 2 * total_north + sum(r["amount"] for r in old + south_file + swiss)
    right = {"Nord": north, "Ost": [r for r in east if r is not returned], "Süd": south, "Schweiz": swiss}
    answer = summary(right)
    everything = answer["total"] + returned["amount"] + late["amount"]
    before = {region: sum(v for (r, _), v in october.items() if r == region) for region in CUSTOMERS}
    return right, returned, late, dict(
        month="2026-11", naive=naive, **answer,
        answers={"cutoff": "delivery date: counts in December", "returned": "does not count", "same_customer": ["PHV Filiale Ulm", "Papierhaus Vennemann"]},
        outcomes=sorted([everything, everything - late["amount"], everything - returned["amount"], everything - late["amount"] - returned["amount"]]),
        missing=["West"], previous=dict(month="2026-10", total=sum(before.values()), units=before, comparable=sum(v for r, v in before.items() if r != "West")),
        planted=[
            dict(kind="text_numbers", file="Ost_Nov26.xlsx", cells=[r["cell"] for r in east], effect=-sum(r["amount"] for r in east)),
            dict(kind="total_row", file="Umsatz Nord November 2026.xlsx", cells=[cell_north], effect=total_north),
            dict(kind="old_version", file="Süd_Nov_final.xlsx", cells=[r["cell"] for r in old], effect=sum(r["amount"] for r in old)),
            dict(kind="typo_amount", file="Umsatz Nord November 2026.xlsx", cells=[slip["cell"]], effect=slip["typed"] - slip["amount"]),
            dict(kind="duplicate", file="Süd_Nov_final_neu.xlsx", cells=[copy["cell"]], effect=copy["amount"]),
            dict(kind="other_month", file="Süd_Nov_final_neu.xlsx", cells=[r["cell"] for r in early], effect=sum(r["amount"] for r in early)),
            dict(kind="currency", file="Sales Switzerland 11-2026.xlsx", cells=[r["cell"] for r in swiss], effect=sum(r["amount"] - r["euros"] for r in swiss)),
            dict(kind="returned", file="Ost_Nov26.xlsx", cells=[returned["cell"]], effect=returned["amount"], needs_human=True),
            dict(kind="cutoff", file="Süd_Nov_final_neu.xlsx", cells=[late["cell"]], effect=late["amount"], needs_human=True),
            dict(kind="name_variant", file="Süd_Nov_final_neu.xlsx", cells=[], effect=0, needs_human=True, names=["PHV Filiale Ulm", "VENNEMANN PAPIERHAUS", "Papierhaus Vennemann GmbH"]),
            dict(kind="missing_file", file=None, cells=[], effect=0, unit="West"),
        ])


def december(november_rows, november_returned, november_late):
    folder, rnd = HERE / "2026-12", Random(2612)
    north = bookings(rnd, "Nord", 12, 4471, "RE-{}")
    east = bookings(rnd, "Ost", 12, 90021902, "{}")
    south = bookings(rnd, "Süd", 12, 1246, "S-{}")
    swiss = bookings(rnd, "Schweiz", 12, 3344, "INV-{}", CHF_RATE[12])
    west = {m: {written: cents(sales[m - 10] * 1000 + rnd.uniform(-450, 450)) for _, written, *sales in CUSTOMERS["West"]} for m in (11, 12)}

    credit = dict(customer="Hefterei Kolbenz", written="HEFTEREI KOLBENZ", group="Hefte", quantity=-540, price=Decimal("2.30"), amount=Decimal("-1242.00"),
                  day=date(2026, 12, 11), remark="Gutschrift Transportschaden", number=str(90021902 + len(east)))
    # The credit note for the goods November already left out. Subtracting it now would count them twice.
    late_credit = {**november_returned, "quantity": -november_returned["quantity"], "amount": -november_returned["amount"], "day": date(2026, 12, 4),
                   "remark": f"Gutschrift zu {november_returned['number']}", "number": str(90021903 + len(east))}
    east += [credit, late_credit]
    biggest(north, "Papierhaus Vennemann")["remark"] = "Rahmenvertrag nicht verlängert"
    returned = dict(customer="Ranzen & Riemen Allgäu", written="Ranzen & Riemen Allgäu", group="Stifte", quantity=620, price=Decimal("14.50"), amount=Decimal("8990.00"),
                    day=date(2026, 12, 15), remark="geht retour, Kunde bekommt Gutschrift im Januar", number=f"S-{1246 + len(south)}")
    late = dict(customer="Buchhandlung Sonnfels", written="Buchhandlung Sonnfels", group="Hefte", quantity=3100, price=Decimal("3.80"), amount=Decimal("11780.00"),
                day=date(2026, 12, 30), remark="Lieferung 05.01.", number=f"S-{1247 + len(south)}")
    pasted = [dict(r) for r in south[12:15]]
    south_file = [*south[:15], *pasted, *south[15:], returned, late]

    total_north, cell_north = write_north(folder / "Umsatz Nord Dezember 2026.xlsx", north, 12, datetime(2027, 1, 4, 9, 3))
    write_east(folder / "Ost_Dez26.xlsx", east, datetime(2027, 1, 2, 6, 0))
    write_south(folder / "Süd_Dez_final.xlsx", south_file, 12, datetime(2027, 1, 5, 15, 20))
    write_switzerland(folder / "Sales Switzerland 12-2026.xlsx", swiss, 12, datetime(2027, 1, 5, 8, 11))
    write_west(folder / "West Umsatz Nov+Dez.xlsx", west[11], west[12], datetime(2027, 1, 5, 17, 48))
    for r in swiss:
        r["euros"] = cents(r["amount"] * CHF_RATE[12])

    names = {written: customer for customer, written, *_ in CUSTOMERS["West"]}
    of_west = {m: [dict(customer=names[w], amount=v) for w, v in west[m].items()] for m in west}
    naive = 2 * total_north + sum(r["amount"] for r in south_file + swiss) + 2 * sum(west[12].values()) / 1000
    answer = summary({"Nord": north, "Ost": [r for r in east if r is not late_credit], "Süd": south + [november_late], "West": of_west[12], "Schweiz": swiss})
    before = summary({**november_rows, "West": of_west[11]})
    return dict(
        month="2026-12", naive=cents(naive), **answer, missing=[],
        previous=dict(month="2026-11", total=before["total"], units=before["units"], parties=before["parties"], comparable=before["total"]),
        planted=[
            dict(kind="text_numbers", file="Ost_Dez26.xlsx", cells=[r["cell"] for r in east], effect=-sum(r["amount"] for r in east)),
            dict(kind="total_row", file="Umsatz Nord Dezember 2026.xlsx", cells=[cell_north], effect=total_north),
            dict(kind="unit_scale", file="West Umsatz Nov+Dez.xlsx", cells=["C4", "C5", "C6", "C7", "C8"], effect=-sum(west[12].values()) * Decimal("0.999")),
            dict(kind="duplicate", file="Süd_Dez_final.xlsx", cells=[r["cell"] for r in pasted], effect=sum(r["amount"] for r in pasted)),
            dict(kind="currency", file="Sales Switzerland 12-2026.xlsx", cells=[r["cell"] for r in swiss], effect=sum(r["amount"] - r["euros"] for r in swiss)),
            dict(kind="returned", file="Süd_Dez_final.xlsx", cells=[returned["cell"]], effect=returned["amount"]),
            dict(kind="cutoff", file="Süd_Dez_final.xlsx", cells=[late["cell"]], effect=late["amount"]),
            dict(kind="carried", file=None, cells=[], effect=-november_late["amount"]),
            dict(kind="credited", file="Ost_Dez26.xlsx", cells=[late_credit["cell"]], effect=late_credit["amount"]),
        ])


if __name__ == "__main__":
    october = write_october(HERE / "2026-10" / "Monatsbericht Oktober 2026.xlsx", datetime(2026, 11, 6, 14, 30))
    november_rows, returned, late, key_november = november(october)
    key = {"2026-11": key_november, "2026-12": december(november_rows, returned, late)}
    KEY.parent.mkdir(exist_ok=True)
    KEY.write_text(json.dumps(key, indent=1, ensure_ascii=False, default=lambda d: float(cents(d))) + "\n", encoding="utf-8")
    for month, k in key.items():
        print(month, "SUM", k["naive"], "right", k["total"], "previous", k["previous"]["comparable"])
