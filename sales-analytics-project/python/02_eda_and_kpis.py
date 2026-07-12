"""
STEP 2 — EDA & KPI ANALYSIS
Sales Analytics Dashboard Project

Input : data/superstore_sales_clean.csv
Output: output/*.png (charts), output/kpi_summary.csv

Run:  python 02_eda_and_kpis.py
"""
import pandas as pd
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

CLEAN_PATH = "../data/superstore_sales_clean.csv"
OUT_DIR = "../output"

df = pd.read_csv(CLEAN_PATH, parse_dates=["Order Date", "Ship Date"])

# ------------------------------------------------------------------
# Top-line KPIs
# ------------------------------------------------------------------
total_sales = df["Sales"].sum()
total_profit = df["Profit"].sum()
total_orders = df["Order ID"].nunique()
total_customers = df["Customer ID"].nunique()
avg_order_value = total_sales / total_orders
profit_margin = total_profit / total_sales

kpis = pd.DataFrame([
    {"KPI": "Total Sales", "Value": round(total_sales, 2)},
    {"KPI": "Total Profit", "Value": round(total_profit, 2)},
    {"KPI": "Total Orders", "Value": total_orders},
    {"KPI": "Total Customers", "Value": total_customers},
    {"KPI": "Avg Order Value", "Value": round(avg_order_value, 2)},
    {"KPI": "Overall Profit Margin %", "Value": round(profit_margin * 100, 2)},
])
kpis.to_csv(f"{OUT_DIR}/kpi_summary.csv", index=False)
print("=== TOP-LINE KPIs ===")
print(kpis.to_string(index=False))

# ------------------------------------------------------------------
# Sales & Profit by Category / Sub-Category
# ------------------------------------------------------------------
cat_summary = (df.groupby("Category")
               .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"), Orders=("Order ID", "nunique"))
               .sort_values("Sales", ascending=False))
cat_summary.to_csv(f"{OUT_DIR}/category_summary.csv")
print("\n=== SALES BY CATEGORY ===")
print(cat_summary)

subcat_summary = (df.groupby(["Category", "Sub-Category"])
                   .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
                   .sort_values("Sales", ascending=False))
subcat_summary.to_csv(f"{OUT_DIR}/subcategory_summary.csv")

# ------------------------------------------------------------------
# Sales trend over time (monthly)
# ------------------------------------------------------------------
monthly = (df.set_index("Order Date")
           .resample("ME")
           .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum")))
monthly.to_csv(f"{OUT_DIR}/monthly_trend.csv")

plt.figure(figsize=(10, 5))
plt.plot(monthly.index, monthly["Sales"], label="Sales", marker="o")
plt.plot(monthly.index, monthly["Profit"], label="Profit", marker="o")
plt.title("Monthly Sales & Profit Trend")
plt.xlabel("Month")
plt.ylabel("USD")
plt.legend()
plt.tight_layout()
plt.savefig(f"{OUT_DIR}/monthly_trend.png", dpi=150)
plt.close()

# ------------------------------------------------------------------
# Regional performance
# ------------------------------------------------------------------
region_summary = (df.groupby("Region")
                   .agg(Sales=("Sales", "sum"), Profit=("Profit", "sum"))
                   .sort_values("Sales", ascending=False))
region_summary.to_csv(f"{OUT_DIR}/region_summary.csv")

plt.figure(figsize=(7, 5))
plt.bar(region_summary.index, region_summary["Sales"], color="#4C72B0")
plt.title("Total Sales by Region")
plt.ylabel("Sales (USD)")
plt.tight_layout()
plt.savefig(f"{OUT_DIR}/sales_by_region.png", dpi=150)
plt.close()

# ------------------------------------------------------------------
# Top 10 customers by sales
# ------------------------------------------------------------------
top_customers = (df.groupby("Customer Name")["Sales"]
                  .sum()
                  .sort_values(ascending=False)
                  .head(10))
top_customers.to_csv(f"{OUT_DIR}/top10_customers.csv")

plt.figure(figsize=(8, 5))
top_customers.sort_values().plot(kind="barh", color="#55A868")
plt.title("Top 10 Customers by Sales")
plt.xlabel("Sales (USD)")
plt.tight_layout()
plt.savefig(f"{OUT_DIR}/top10_customers.png", dpi=150)
plt.close()

# ------------------------------------------------------------------
# Discount vs Profit relationship (helps flag discount-driven losses)
# ------------------------------------------------------------------
plt.figure(figsize=(7, 5))
plt.scatter(df["Discount"], df["Profit"], alpha=0.3, s=10, color="#C44E52")
plt.axhline(0, color="black", linewidth=0.8)
plt.title("Discount vs Profit")
plt.xlabel("Discount")
plt.ylabel("Profit (USD)")
plt.tight_layout()
plt.savefig(f"{OUT_DIR}/discount_vs_profit.png", dpi=150)
plt.close()

print("\nAll KPI tables and charts saved to output/")
