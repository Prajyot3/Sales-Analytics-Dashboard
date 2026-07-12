"""
STEP 1 — DATA CLEANING
Sales Analytics Dashboard Project

Input : data/superstore_sales_raw.csv
Output: data/superstore_sales_clean.csv

Run:  python 01_data_cleaning.py
"""
import pandas as pd
import numpy as np

RAW_PATH = "../data/superstore_sales_raw.csv"
CLEAN_PATH = "../data/superstore_sales_clean.csv"

print("Loading raw data...")
df = pd.read_csv(RAW_PATH)
print(f"Raw shape: {df.shape}")

# ------------------------------------------------------------------
# 1. Remove exact duplicate rows
# ------------------------------------------------------------------
before = len(df)
df = df.drop_duplicates()
print(f"Removed {before - len(df)} exact duplicate rows")

# ------------------------------------------------------------------
# 2. Standardize text columns (trim whitespace, fix casing)
# ------------------------------------------------------------------
text_cols = ["Category", "Sub-Category", "City", "State", "Region",
             "Segment", "Ship Mode", "Customer Name", "Product Name", "Country"]
for col in text_cols:
    df[col] = df[col].astype(str).str.strip().str.title()
    df[col] = df[col].replace({"Nan": np.nan})

# ------------------------------------------------------------------
# 3. Handle missing values
# ------------------------------------------------------------------
missing_before = df.isna().sum()
print("\nMissing values before handling:")
print(missing_before[missing_before > 0])

# Missing customer name -> label as Unknown (don't drop the transaction)
df["Customer Name"] = df["Customer Name"].fillna("Unknown Customer")

# ------------------------------------------------------------------
# 4. Fix data types
# ------------------------------------------------------------------
df["Order Date"] = pd.to_datetime(df["Order Date"], format="%m/%d/%Y", errors="coerce")
df["Ship Date"] = pd.to_datetime(df["Ship Date"], format="%m/%d/%Y", errors="coerce")
df["Postal Code"] = df["Postal Code"].astype(str)
df["Sales"] = pd.to_numeric(df["Sales"], errors="coerce")
df["Profit"] = pd.to_numeric(df["Profit"], errors="coerce")
df["Quantity"] = pd.to_numeric(df["Quantity"], errors="coerce").astype("Int64")
df["Discount"] = pd.to_numeric(df["Discount"], errors="coerce")

# Drop rows where critical fields failed to parse
before = len(df)
df = df.dropna(subset=["Order Date", "Ship Date", "Sales"])
print(f"\nDropped {before - len(df)} rows with unparseable dates/sales")

# ------------------------------------------------------------------
# 5. Sanity-check numeric ranges (remove impossible values)
# ------------------------------------------------------------------
before = len(df)
df = df[(df["Sales"] > 0) & (df["Quantity"] > 0) & (df["Discount"].between(0, 1))]
print(f"Dropped {before - len(df)} rows with invalid Sales/Quantity/Discount")

# ------------------------------------------------------------------
# 6. Feature engineering (useful for KPIs / dashboard)
# ------------------------------------------------------------------
df["Order Year"] = df["Order Date"].dt.year
df["Order Month"] = df["Order Date"].dt.month
df["Order Month Name"] = df["Order Date"].dt.strftime("%b")
df["Order Quarter"] = df["Order Date"].dt.quarter
df["Shipping Days"] = (df["Ship Date"] - df["Order Date"]).dt.days
df["Profit Margin"] = np.where(df["Sales"] != 0, df["Profit"] / df["Sales"], 0)
df["Unit Price"] = df["Sales"] / df["Quantity"]

# ------------------------------------------------------------------
# 7. Reorder & save
# ------------------------------------------------------------------
cols_order = [
    "Row ID", "Order ID", "Order Date", "Ship Date", "Shipping Days", "Ship Mode",
    "Customer ID", "Customer Name", "Segment", "Country", "City", "State", "Postal Code",
    "Region", "Product ID", "Category", "Sub-Category", "Product Name",
    "Sales", "Quantity", "Unit Price", "Discount", "Profit", "Profit Margin",
    "Order Year", "Order Month", "Order Month Name", "Order Quarter",
]
df = df[cols_order]

df.to_csv(CLEAN_PATH, index=False)
print(f"\nCleaned data saved to {CLEAN_PATH}")
print(f"Final shape: {df.shape}")
print("\nSample:")
print(df.head())
