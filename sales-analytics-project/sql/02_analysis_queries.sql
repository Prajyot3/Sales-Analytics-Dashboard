-- =====================================================================
-- STEP 4: ANALYSIS QUERIES (joins, window functions, KPIs)
-- Sales Analytics Dashboard Project
-- =====================================================================

-- ---------------------------------------------------------------------
-- Q1. Top-line KPIs
-- ---------------------------------------------------------------------
SELECT
    ROUND(SUM(sales), 2)                         AS total_sales,
    ROUND(SUM(profit), 2)                        AS total_profit,
    COUNT(DISTINCT order_id)                     AS total_orders,
    COUNT(DISTINCT customer_id)                  AS total_customers,
    ROUND(SUM(sales) / COUNT(DISTINCT order_id), 2)  AS avg_order_value,
    ROUND(100.0 * SUM(profit) / NULLIF(SUM(sales), 0), 2) AS profit_margin_pct
FROM fact_sales;

-- ---------------------------------------------------------------------
-- Q2. Sales & profit by category and sub-category (JOIN to dim_product)
-- ---------------------------------------------------------------------
SELECT
    p.category,
    p.sub_category,
    ROUND(SUM(f.sales), 2)   AS total_sales,
    ROUND(SUM(f.profit), 2)  AS total_profit,
    ROUND(100.0 * SUM(f.profit) / NULLIF(SUM(f.sales), 0), 2) AS profit_margin_pct,
    COUNT(DISTINCT f.order_id) AS orders
FROM fact_sales f
JOIN dim_product p ON f.product_id = p.product_id
GROUP BY p.category, p.sub_category
ORDER BY total_sales DESC;

-- ---------------------------------------------------------------------
-- Q3. Monthly sales trend with MoM growth % (WINDOW FUNCTION: LAG)
-- ---------------------------------------------------------------------
WITH monthly_sales AS (
    SELECT
        DATE_TRUNC('month', order_date) AS month,
        SUM(sales) AS total_sales
    FROM fact_sales
    GROUP BY DATE_TRUNC('month', order_date)
)
SELECT
    month,
    total_sales,
    LAG(total_sales) OVER (ORDER BY month) AS prev_month_sales,
    ROUND(
        100.0 * (total_sales - LAG(total_sales) OVER (ORDER BY month))
        / NULLIF(LAG(total_sales) OVER (ORDER BY month), 0), 2
    ) AS mom_growth_pct
FROM monthly_sales
ORDER BY month;

-- ---------------------------------------------------------------------
-- Q4. Running (cumulative) sales total per year (WINDOW FUNCTION: SUM OVER)
-- ---------------------------------------------------------------------
SELECT
    order_date,
    order_id,
    sales,
    SUM(sales) OVER (
        PARTITION BY EXTRACT(YEAR FROM order_date)
        ORDER BY order_date
        ROWS BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW
    ) AS running_total_sales
FROM fact_sales
ORDER BY order_date
LIMIT 100;

-- ---------------------------------------------------------------------
-- Q5. Top 5 customers per region by sales (WINDOW FUNCTION: RANK + JOIN)
-- ---------------------------------------------------------------------
WITH customer_region_sales AS (
    SELECT
        l.region,
        c.customer_name,
        SUM(f.sales) AS total_sales,
        RANK() OVER (PARTITION BY l.region ORDER BY SUM(f.sales) DESC) AS sales_rank
    FROM fact_sales f
    JOIN dim_customer c ON f.customer_id = c.customer_id
    JOIN dim_location l ON f.location_id = l.location_id
    GROUP BY l.region, c.customer_name
)
SELECT *
FROM customer_region_sales
WHERE sales_rank <= 5
ORDER BY region, sales_rank;

-- ---------------------------------------------------------------------
-- Q6. Customer lifetime value & order recency (JOIN + aggregate)
-- ---------------------------------------------------------------------
SELECT
    c.customer_id,
    c.customer_name,
    c.segment,
    COUNT(DISTINCT f.order_id)          AS total_orders,
    ROUND(SUM(f.sales), 2)              AS lifetime_sales,
    ROUND(SUM(f.profit), 2)             AS lifetime_profit,
    MAX(f.order_date)                   AS last_order_date,
    CURRENT_DATE - MAX(f.order_date)    AS days_since_last_order
FROM fact_sales f
JOIN dim_customer c ON f.customer_id = c.customer_id
GROUP BY c.customer_id, c.customer_name, c.segment
ORDER BY lifetime_sales DESC
LIMIT 20;

-- ---------------------------------------------------------------------
-- Q7. Discount impact on profit (bucketed, flags discount-driven losses)
-- ---------------------------------------------------------------------
SELECT
    CASE
        WHEN discount = 0 THEN 'No Discount'
        WHEN discount <= 0.2 THEN 'Low (0-20%)'
        WHEN discount <= 0.4 THEN 'Medium (20-40%)'
        ELSE 'High (40%+)'
    END AS discount_bucket,
    COUNT(*) AS num_orders,
    ROUND(SUM(sales), 2) AS total_sales,
    ROUND(SUM(profit), 2) AS total_profit,
    ROUND(AVG(profit), 2) AS avg_profit_per_order
FROM fact_sales
GROUP BY 1
ORDER BY MIN(discount);

-- ---------------------------------------------------------------------
-- Q8. Region x Category performance matrix (pivot-style aggregation)
-- ---------------------------------------------------------------------
SELECT
    l.region,
    p.category,
    ROUND(SUM(f.sales), 2)  AS total_sales,
    ROUND(SUM(f.profit), 2) AS total_profit
FROM fact_sales f
JOIN dim_location l ON f.location_id = l.location_id
JOIN dim_product p  ON f.product_id  = p.product_id
GROUP BY l.region, p.category
ORDER BY l.region, total_sales DESC;

-- ---------------------------------------------------------------------
-- Q9. Percent of total sales contributed by each sub-category
--     (WINDOW FUNCTION: ratio to grand total)
-- ---------------------------------------------------------------------
SELECT
    p.sub_category,
    ROUND(SUM(f.sales), 2) AS sub_category_sales,
    ROUND(100.0 * SUM(f.sales) / SUM(SUM(f.sales)) OVER (), 2) AS pct_of_total_sales
FROM fact_sales f
JOIN dim_product p ON f.product_id = p.product_id
GROUP BY p.sub_category
ORDER BY sub_category_sales DESC;
