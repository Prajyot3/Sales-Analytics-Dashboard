-- =====================================================================
-- STEP 3: SQL SCHEMA & LOAD
-- Sales Analytics Dashboard Project
-- Target: PostgreSQL (works with minor tweaks in MySQL / SQLite too)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Staging table: one-to-one with the cleaned CSV (flat, denormalized)
-- ---------------------------------------------------------------------
DROP TABLE IF EXISTS sales_staging;

CREATE TABLE sales_staging (
    row_id            INT,
    order_id          VARCHAR(20),
    order_date        DATE,
    ship_date         DATE,
    shipping_days     INT,
    ship_mode         VARCHAR(30),
    customer_id       VARCHAR(20),
    customer_name     VARCHAR(100),
    segment           VARCHAR(30),
    country           VARCHAR(50),
    city              VARCHAR(60),
    state             VARCHAR(60),
    postal_code       VARCHAR(10),
    region            VARCHAR(20),
    product_id        VARCHAR(30),
    category          VARCHAR(30),
    sub_category      VARCHAR(30),
    product_name      VARCHAR(150),
    sales             NUMERIC(12,2),
    quantity          INT,
    unit_price        NUMERIC(12,2),
    discount          NUMERIC(4,2),
    profit            NUMERIC(12,2),
    profit_margin     NUMERIC(6,4),
    order_year        INT,
    order_month       INT,
    order_month_name  VARCHAR(10),
    order_quarter     INT
);

-- Load the cleaned CSV (psql client-side load; for server-side COPY use the
-- absolute path and run as a superuser, or use \copy from psql which reads
-- the file from the machine running psql)
\copy sales_staging FROM 'data/superstore_sales_clean.csv' WITH (FORMAT csv, HEADER true);

-- ---------------------------------------------------------------------
-- 2. Normalize into a simple star schema: dimension tables + fact table
--    (This is what you'd actually connect Power BI / Tableau to)
-- ---------------------------------------------------------------------

DROP TABLE IF EXISTS dim_customer CASCADE;
CREATE TABLE dim_customer AS
SELECT DISTINCT
    customer_id,
    customer_name,
    segment
FROM sales_staging;
ALTER TABLE dim_customer ADD PRIMARY KEY (customer_id);

DROP TABLE IF EXISTS dim_product CASCADE;
CREATE TABLE dim_product AS
SELECT DISTINCT
    product_id,
    product_name,
    category,
    sub_category
FROM sales_staging;
ALTER TABLE dim_product ADD PRIMARY KEY (product_id);

DROP TABLE IF EXISTS dim_location CASCADE;
CREATE TABLE dim_location AS
SELECT DISTINCT
    city,
    state,
    postal_code,
    region,
    country
FROM sales_staging;
ALTER TABLE dim_location ADD COLUMN location_id SERIAL PRIMARY KEY;

DROP TABLE IF EXISTS dim_date CASCADE;
CREATE TABLE dim_date AS
SELECT DISTINCT
    order_date AS date_key,
    order_year,
    order_month,
    order_month_name,
    order_quarter
FROM sales_staging;
ALTER TABLE dim_date ADD PRIMARY KEY (date_key);

DROP TABLE IF EXISTS fact_sales CASCADE;
CREATE TABLE fact_sales AS
SELECT
    s.row_id,
    s.order_id,
    s.order_date,
    s.ship_date,
    s.shipping_days,
    s.ship_mode,
    s.customer_id,
    s.product_id,
    l.location_id,
    s.sales,
    s.quantity,
    s.unit_price,
    s.discount,
    s.profit,
    s.profit_margin
FROM sales_staging s
JOIN dim_location l
  ON s.city = l.city AND s.state = l.state AND s.postal_code = l.postal_code;

ALTER TABLE fact_sales ADD PRIMARY KEY (row_id);
ALTER TABLE fact_sales ADD FOREIGN KEY (customer_id) REFERENCES dim_customer(customer_id);
ALTER TABLE fact_sales ADD FOREIGN KEY (product_id) REFERENCES dim_product(product_id);
ALTER TABLE fact_sales ADD FOREIGN KEY (order_date) REFERENCES dim_date(date_key);

-- Helpful indexes for dashboard query performance
CREATE INDEX idx_fact_sales_date ON fact_sales(order_date);
CREATE INDEX idx_fact_sales_customer ON fact_sales(customer_id);
CREATE INDEX idx_fact_sales_product ON fact_sales(product_id);
