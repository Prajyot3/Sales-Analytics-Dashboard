import pandas as pd
from openpyxl import Workbook
from openpyxl.worksheet.table import Table, TableStyleInfo
from openpyxl.styles import Font, PatternFill, Alignment
from openpyxl.utils import get_column_letter

CLEAN_PATH = "../data/superstore_sales_clean.csv"
OUT_PATH = "../output/Sales_Analytics_Workbook.xlsx"

df = pd.read_csv(CLEAN_PATH)
# Excel-friendly date strings
df["Order Date"] = pd.to_datetime(df["Order Date"]).dt.strftime("%Y-%m-%d")
df["Ship Date"] = pd.to_datetime(df["Ship Date"]).dt.strftime("%Y-%m-%d")

wb = Workbook()

# ======================================================================
# Sheet 1: Data  (full cleaned dataset as a proper Excel Table)
# ======================================================================
ws_data = wb.active
ws_data.title = "Data"

headers = list(df.columns)
ws_data.append(headers)
for _, row in df.iterrows():
    ws_data.append(list(row))

n_rows = len(df) + 1
n_cols = len(headers)
last_col_letter = get_column_letter(n_cols)

table_ref = f"A1:{last_col_letter}{n_rows}"
tbl = Table(displayName="SalesData", ref=table_ref)
tbl.tableStyleInfo = TableStyleInfo(
    name="TableStyleMedium2", showRowStripes=True, showFirstColumn=False
)
ws_data.add_table(tbl)

for col_idx, header in enumerate(headers, start=1):
    ws_data.cell(row=1, column=col_idx).font = Font(bold=True, name="Arial", color="FFFFFF")
    ws_data.cell(row=1, column=col_idx).fill = PatternFill("solid", fgColor="305496")
    ws_data.column_dimensions[get_column_letter(col_idx)].width = max(12, len(header) + 2)

for row in ws_data.iter_rows(min_row=2, max_row=n_rows, min_col=1, max_col=n_cols):
    for cell in row:
        cell.font = Font(name="Arial", size=10)

# ======================================================================
# Sheet 2: KPI Summary  (formula-driven, references the SalesData table)
# ======================================================================
ws_kpi = wb.create_sheet("KPI Summary")
ws_kpi.sheet_view.showGridLines = False

title_font = Font(name="Arial", size=16, bold=True, color="305496")
label_font = Font(name="Arial", size=11, bold=True)
value_font = Font(name="Arial", size=11)

ws_kpi["A1"] = "Sales Analytics — KPI Summary"
ws_kpi["A1"].font = title_font
ws_kpi.merge_cells("A1:C1")

kpi_rows = [
    ("Total Sales", "=SUM(SalesData[Sales])", "$#,##0.00"),
    ("Total Profit", "=SUM(SalesData[Profit])", "$#,##0.00"),
    ("Total Orders", "=SUMPRODUCT(1/COUNTIF(SalesData[Order ID],SalesData[Order ID]))", "#,##0"),
    ("Total Customers", "=SUMPRODUCT(1/COUNTIF(SalesData[Customer ID],SalesData[Customer ID]))", "#,##0"),
    ("Avg Order Value", "=B3/B5", "$#,##0.00"),
    ("Overall Profit Margin %", "=B4/B3", "0.0%"),
    ("Avg Discount", "=AVERAGE(SalesData[Discount])", "0.0%"),
    ("Avg Shipping Days", "=AVERAGE(SalesData[Shipping Days])", "0.0"),
]

start_row = 3
ws_kpi.cell(row=2, column=1, value="Metric").font = label_font
ws_kpi.cell(row=2, column=2, value="Value").font = label_font

for i, (label, formula, fmt) in enumerate(kpi_rows):
    r = start_row + i
    ws_kpi.cell(row=r, column=1, value=label).font = value_font
    cell = ws_kpi.cell(row=r, column=2, value=formula)
    cell.font = value_font
    cell.number_format = fmt

ws_kpi.column_dimensions["A"].width = 26
ws_kpi.column_dimensions["B"].width = 18

# Sales & Profit by Category (SUMIFS against the table, dynamic)
ws_kpi["D2"] = "Category"
ws_kpi["E2"] = "Total Sales"
ws_kpi["F2"] = "Total Profit"
for c in ("D2", "E2", "F2"):
    ws_kpi[c].font = label_font

categories = sorted(df["Category"].unique())
for i, cat in enumerate(categories):
    r = 3 + i
    ws_kpi.cell(row=r, column=4, value=cat).font = value_font
    ws_kpi.cell(row=r, column=5,
                value=f'=SUMIFS(SalesData[Sales],SalesData[Category],D{r})').number_format = "$#,##0.00"
    ws_kpi.cell(row=r, column=6,
                value=f'=SUMIFS(SalesData[Profit],SalesData[Category],D{r})').number_format = "$#,##0.00"

ws_kpi.column_dimensions["D"].width = 18
ws_kpi.column_dimensions["E"].width = 16
ws_kpi.column_dimensions["F"].width = 16

# ======================================================================
# Sheet 3: How to build PivotTables / Charts (instructions, since these
# are interactive Excel features that must be created inside Excel itself)
# ======================================================================
ws_howto = wb.create_sheet("How To (Pivots & Charts)")
instructions = [
    "How to build PivotTables & Charts from this workbook",
    "",
    "1. Go to the 'Data' sheet — it's already formatted as an Excel Table named 'SalesData'.",
    "2. Click any cell inside the table, then Insert > PivotTable > New Worksheet.",
    "3. Recommended Pivot #1 — Sales by Category & Region:",
    "   Rows: Category, Sub-Category | Columns: Region | Values: Sum of Sales",
    "4. Recommended Pivot #2 — Monthly Trend:",
    "   Rows: Order Date (grouped by Month) | Values: Sum of Sales, Sum of Profit",
    "   Then Insert > PivotChart > Line Chart.",
    "5. Recommended Pivot #3 — Top Customers:",
    "   Rows: Customer Name | Values: Sum of Sales | Sort Largest to Smallest, filter Top 10.",
    "6. Recommended Pivot #4 — Discount Impact:",
    "   Rows: Discount (grouped into bins) | Values: Sum of Profit, Average of Profit Margin.",
    "",
    "Tip: Because the source data is an Excel Table, any PivotTable built on it will",
    "automatically pick up new rows after Data > Refresh All.",
]
for i, line in enumerate(instructions, start=1):
    cell = ws_howto.cell(row=i, column=1, value=line)
    cell.font = Font(name="Arial", size=13 if i == 1 else 11, bold=(i == 1))
ws_howto.column_dimensions["A"].width = 90

wb.save(OUT_PATH)
print(f"Saved workbook to {OUT_PATH}")
