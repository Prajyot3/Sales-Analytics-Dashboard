# End-to-End Sales Analytics Dashboard

A complete, resume-ready project: raw transactional sales data → cleaned data →
SQL data model → Python EDA/KPIs → Excel summary → interactive BI dashboard.

**Resume bullet this project supports:**
> Built an end-to-end sales analytics dashboard analyzing 10,000+ transactions,
> improving KPI visibility through SQL, Python, and Power BI.

---

## Folder structure

```
project/
├── data/
│   ├── superstore_sales_raw.csv        # raw, messy dataset (10,094 rows)
│   └── superstore_sales_clean.csv      # cleaned dataset (output of step 1)
├── python/
│   ├── 01_data_cleaning.py             # Step 1: cleaning
│   └── 02_eda_and_kpis.py              # Step 2: EDA + KPI charts
├── sql/
│   ├── 01_schema_and_load.sql          # Step 3: star-schema + load
│   └── 02_analysis_queries.sql         # Step 4: joins, window functions, KPIs
├── excel/
│   └── build_excel_workbook.py         # generates the Excel workbook
├── output/
│   ├── kpi_summary.csv, category_summary.csv, monthly_trend.csv, ...
│   ├── *.png                           # charts from the Python EDA
│   └── Sales_Analytics_Workbook.xlsx   # Excel deliverable (Table + KPI sheet)
└── README.md                           # this file
```

If you don't have Kaggle's real "Sample Superstore" dataset, `data/superstore_sales_raw.csv`
here is a synthetic dataset built to the **same schema** (Order ID, Order Date, Ship Date,
Customer, Segment, Region, Category, Sub-Category, Sales, Quantity, Discount, Profit) with
the same kinds of real-world messiness (duplicates, inconsistent casing, missing values) so
every script below runs on it as-is. Swap in the real Kaggle CSV any time — same column
names, everything downstream still works.

---

## Step 1 — Data Cleaning (Python / pandas)

**File:** `python/01_data_cleaning.py`

What it does:
- Removes exact duplicate rows
- Standardizes text (trims whitespace, fixes inconsistent casing like `"TECHNOLOGY"` vs `"Technology"`)
- Fills missing customer names rather than dropping the transaction
- Converts dates and numeric fields to proper types, drops unparseable rows
- Filters out impossible values (negative sales, discount outside 0–100%)
- Engineers useful columns: `Order Year/Month/Quarter`, `Shipping Days`, `Profit Margin`, `Unit Price`

Run it:
```bash
cd python
python 01_data_cleaning.py
```
Output: `data/superstore_sales_clean.csv`

---

## Step 2 — Exploratory Data Analysis & KPIs (Python)

**File:** `python/02_eda_and_kpis.py`

Computes the core KPIs and saves supporting charts:
- Total Sales, Total Profit, Total Orders, Total Customers, Avg Order Value, Profit Margin %
- Sales/Profit by Category & Sub-Category
- Monthly sales trend (line chart)
- Regional performance (bar chart)
- Top 10 customers (bar chart)
- Discount vs. Profit scatter (flags discount-driven losses — a good "insight" callout for your dashboard)

Run it:
```bash
cd python
python 02_eda_and_kpis.py
```
Output: CSVs + PNGs in `output/`

**Talking point for interviews:** "Discounts above ~40% turn profitable orders into losses in
this dataset — I surfaced that with a discount-vs-profit scatterplot and used it to recommend
a discount cap in the dashboard narrative."

---

## Step 3 — SQL: Data Modeling (joins & window functions)

**Files:** `sql/01_schema_and_load.sql`, `sql/02_analysis_queries.sql`

`01_schema_and_load.sql` turns the flat cleaned CSV into a small **star schema** —
`fact_sales` plus `dim_customer`, `dim_product`, `dim_location`, `dim_date` — which is
exactly the kind of model BI tools connect to efficiently, and is a strong signal to
reviewers that you understand data modeling, not just flat-file queries.

`02_analysis_queries.sql` demonstrates the SQL skills the resume bullet calls out:
| Query | Skill demonstrated |
|---|---|
| Q2 | JOIN across fact + dimension tables |
| Q3 | Window function `LAG()` for month-over-month growth % |
| Q4 | Window function `SUM() OVER (... ROWS BETWEEN ...)` for running totals |
| Q5 | Window function `RANK()` + JOIN — top 5 customers per region |
| Q6 | Customer lifetime value with aggregation |
| Q7 | CASE-based bucketing for discount-impact analysis |
| Q9 | Window function ratio-to-total (`SUM(...) OVER ()`) — % of total sales by sub-category |

To run: any PostgreSQL instance works as-is. For MySQL, replace `\copy` with
`LOAD DATA INFILE` and `DATE_TRUNC` with `DATE_FORMAT`. For SQLite, drop the `\copy` line and
load the CSV via `.import`, and know that `DATE_TRUNC`/`EXTRACT` need `strftime()` instead —
the window-function syntax itself (`LAG`, `RANK`, `SUM() OVER`) works unchanged in modern
SQLite, Postgres, MySQL 8+, and SQL Server.

If you don't want to install a database locally, **DB Fiddle** or **SQLite Online** let you
paste both files in and run them in a browser in under a minute.

---

## Step 4 — Excel: Executive Summary Workbook

**File:** `output/Sales_Analytics_Workbook.xlsx` (already generated for you)

- **Data** sheet: full cleaned dataset as a real Excel Table (`SalesData`) — filterable, sortable
- **KPI Summary** sheet: all KPIs computed with live formulas (`SUM`, `SUMIFS`, `SUMPRODUCT`,
  `AVERAGE`) referencing the table — not hardcoded numbers, so it recalculates automatically
  if you paste in new rows
- **How To (Pivots & Charts)** sheet: step-by-step instructions for building 4 PivotTables/PivotCharts
  directly in Excel (Sales by Category & Region, Monthly Trend, Top Customers, Discount Impact) —
  PivotTables have to be created inside Excel's UI itself, so this sheet tells you exactly
  which fields to drag where

Open the file, follow the "How To" sheet, and you'll have a second, Excel-native dashboard
view to screenshot for your portfolio alongside the Power BI/Tableau one.

---

## Step 5 — Power BI / Tableau: The Interactive Dashboard

This is the part that has to be built inside the Power BI Desktop or Tableau Public GUI —
here's exactly how, using the cleaned CSV or the SQL star schema as your source.

### 5.1 Connect your data
- **Power BI:** Home > Get Data > Text/CSV → `data/superstore_sales_clean.csv`
  (or Get Data > SQL Server/PostgreSQL if you loaded the star schema)
- **Tableau Public:** Connect > Text File → same CSV (or Connect > PostgreSQL for the star schema)

### 5.2 Build the data model (if using the star schema)
In Power BI's Model view, create relationships:
`fact_sales[customer_id] → dim_customer[customer_id]`,
`fact_sales[product_id] → dim_product[product_id]`,
`fact_sales[location_id] → dim_location[location_id]`,
`fact_sales[order_date] → dim_date[date_key]` — all **one-to-many**, single direction.

### 5.3 Core DAX measures (Power BI)
```dax
Total Sales      = SUM(fact_sales[sales])
Total Profit     = SUM(fact_sales[profit])
Total Orders     = DISTINCTCOUNT(fact_sales[order_id])
Total Customers  = DISTINCTCOUNT(fact_sales[customer_id])
Avg Order Value  = DIVIDE([Total Sales], [Total Orders])
Profit Margin %  = DIVIDE([Total Profit], [Total Sales])

Sales LY          = CALCULATE([Total Sales], SAMEPERIODLASTYEAR(dim_date[date_key]))
Sales YoY %       = DIVIDE([Total Sales] - [Sales LY], [Sales LY])

Sales MoM %       =
VAR CurrentMonth = [Total Sales]
VAR PrevMonth = CALCULATE([Total Sales], DATEADD(dim_date[date_key], -1, MONTH))
RETURN DIVIDE(CurrentMonth - PrevMonth, PrevMonth)
```
(Tableau equivalents: use Quick Table Calculations for YoY/MoM, and simple aggregated
calculated fields — `SUM([Sales])/COUNTD([Order ID])` — for Avg Order Value, etc.)

### 5.4 Recommended dashboard layout (one page, 4 KPI cards + 4 visuals)
1. **KPI cards (top row):** Total Sales, Total Profit, Profit Margin %, Avg Order Value
2. **Line/area chart:** Monthly Sales & Profit trend, with a YoY toggle
3. **Bar chart:** Sales & Profit by Category / Sub-Category (drill-down enabled)
4. **Map:** Sales by State/Region (filled map visual)
5. **Table or bar:** Top 10 customers by Sales, with conditional formatting on Profit Margin
6. **Slicers/filters:** Region, Segment, Category, Order Date (date range slider)

### 5.5 Interactivity to add (this is what makes it "dashboard" not "report")
- Cross-filtering: clicking a category bar filters the map and the trend line
- A drill-through page from "Top Customers" to that customer's full order history
- A discount-vs-profit scatter with a reference line at Profit = 0, to visually flag
  loss-making discount tiers (mirrors the Python EDA insight from Step 2)

### 5.6 Publish
- **Power BI:** Publish to Power BI Service, share the link, or export a static PDF/PNG
  for your resume/portfolio if you don't have a paid workspace to share live
- **Tableau:** Publish to Tableau Public — you get a free, shareable public URL, which is
  ideal for a resume link

---

## Business insights to write up (for your resume/portfolio README)

Fill these in with the actual numbers your `output/kpi_summary.csv` produces, e.g.:
- "Technology drives the highest sales (~58% of revenue) but Office Supplies has the
  thinnest margins — worth flagging for pricing review."
- "Discounts above 40% are associated with negative profit on the majority of affected
  orders — recommend capping standard discounts at 30%."
- "The [Region] region underperforms on profit margin despite comparable sales volume to
  [Region] — worth a regional cost/pricing investigation."

These "so what" narrative lines are what turn a set of charts into an analytics project a
hiring manager remembers.
