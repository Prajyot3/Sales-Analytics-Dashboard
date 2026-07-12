// ======================================================================
// GLOBALS & STATE
// ======================================================================
let allData = [];
let filteredData = [];
let currentTab = 'dashboard';

// Chart instances
let trendChart = null;
let categoryChart = null;

// Filter States
let filterRegion = 'all';
let filterSegment = 'all';
let filterCategories = ['Furniture', 'Office Supplies', 'Technology'];
let filterMinDate = null;
let filterMaxDate = null;
let minDateLimit = null;
let maxDateLimit = null;

// Data Explorer Table State
let currentPage = 1;
let pageSize = 15; // Set to 15 for compact screen fit
let currentSortColumn = 'Order Date';
let currentSortDir = 'desc';
let searchQuery = '';

// SQL Queries catalog
const sqlQueries = {
    q1: {
        sql: `-- Q1. Top-line KPIs
SELECT
    ROUND(SUM(sales), 2)                         AS total_sales,
    ROUND(SUM(profit), 2)                        AS total_profit,
    COUNT(DISTINCT order_id)                     AS total_orders,
    COUNT(DISTINCT customer_id)                  AS total_customers,
    ROUND(SUM(sales) / COUNT(DISTINCT order_id), 2)  AS avg_order_value,
    ROUND(100.0 * SUM(profit) / NULLIF(SUM(sales), 0), 2) AS profit_margin_pct
FROM fact_sales;`,
        explanation: "Computes total top-line sales, profit, order counts, unique customers, average transaction size, and net margins across the entire dataset.",
        execute: (data) => {
            const totalSales = data.reduce((acc, row) => acc + row.Sales, 0);
            const totalProfit = data.reduce((acc, row) => acc + row.Profit, 0);
            const orders = new Set(data.map(row => row['Order ID']));
            const customers = new Set(data.map(row => row['Customer ID']));
            const avgOrderVal = totalSales / orders.size;
            const margin = (totalProfit / totalSales) * 100;
            return [{
                'total_sales': `$${totalSales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                'total_profit': `$${totalProfit.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                'total_orders': orders.size.toLocaleString(),
                'total_customers': customers.size.toLocaleString(),
                'avg_order_value': `$${avgOrderVal.toFixed(2)}`,
                'profit_margin_pct': `${margin.toFixed(2)}%`
            }];
        }
    },
    q2: {
        sql: `-- Q2. Sales & profit by category and sub-category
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
ORDER BY total_sales DESC;`,
        explanation: "Joins the product dimension and aggregates sales, net profit, margin percentages, and order counts grouped by category and sub-category, ordered by total sales descending.",
        execute: (data) => {
            const groups = {};
            data.forEach(row => {
                const key = `${row.Category}|||${row['Sub-Category']}`;
                if (!groups[key]) {
                    groups[key] = { category: row.Category, sub_category: row['Sub-Category'], sales: 0, profit: 0, orders: new Set() };
                }
                groups[key].sales += row.Sales;
                groups[key].profit += row.Profit;
                groups[key].orders.add(row['Order ID']);
            });

            return Object.values(groups)
                .map(g => ({
                    'category': g.category,
                    'sub_category': g.sub_category,
                    'total_sales': `$${g.sales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                    'total_profit': `$${g.profit.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                    'profit_margin_pct': `${((g.profit / g.sales) * 100).toFixed(2)}%`,
                    'orders': g.orders.size
                }))
                .sort((a, b) => {
                    const salesA = parseFloat(a.total_sales.replace(/[\$,]/g, ''));
                    const salesB = parseFloat(b.total_sales.replace(/[\$,]/g, ''));
                    return salesB - salesA;
                });
        }
    },
    q3: {
        sql: `-- Q3. Monthly sales trend with MoM growth % (LAG window function)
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
ORDER BY month;`,
        explanation: "Uses a Common Table Expression (CTE) to calculate monthly sales and applies the `LAG()` window function to reference the previous month's revenue and calculate month-over-month growth percentage.",
        execute: (data) => {
            const months = {};
            data.forEach(row => {
                const date = new Date(row['Order Date']);
                const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
                if (!months[key]) months[key] = 0;
                months[key] += row.Sales;
            });

            const sortedKeys = Object.keys(months).sort();
            const results = [];
            for (let i = 0; i < sortedKeys.length; i++) {
                const key = sortedKeys[i];
                const sales = months[key];
                const prevSales = i > 0 ? months[sortedKeys[i - 1]] : null;
                const momGrowth = prevSales ? ((sales - prevSales) / prevSales) * 100 : null;

                results.push({
                    'month': key,
                    'total_sales': `$${sales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                    'prev_month_sales': prevSales ? `$${prevSales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}` : 'NULL',
                    'mom_growth_pct': momGrowth ? `${momGrowth.toFixed(2)}%` : 'NULL'
                });
            }
            return results;
        }
    },
    q4: {
        sql: `-- Q4. Running cumulative sales total per year (Window function with PARTITION)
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
LIMIT 100;`,
        explanation: "Computes a running cumulative sum of sales over time, partitioned by order year. It resets at the beginning of each calendar year.",
        execute: (data) => {
            const sorted = [...data].sort((a, b) => new Date(a['Order Date']) - new Date(b['Order Date']));
            const runningTotals = {};
            const results = sorted.slice(0, 100).map(row => {
                const year = new Date(row['Order Date']).getFullYear();
                if (!runningTotals[year]) runningTotals[year] = 0;
                runningTotals[year] += row.Sales;
                return {
                    'order_date': row['Order Date'],
                    'order_id': row['Order ID'],
                    'sales': `$${row.Sales.toFixed(2)}`,
                    'running_total_sales': `$${runningTotals[year].toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`
                };
            });
            return results;
        }
    },
    q5: {
        sql: `-- Q5. Top 5 customers per region by sales (RANK + CTE + JOIN)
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
ORDER BY region, sales_rank;`,
        explanation: "Aggregates revenue by customer and region, ranks them descending via the `RANK() OVER (PARTITION BY Region...)` window function, and filters for only the top 5 customers per region.",
        execute: (data) => {
            const rGroup = {};
            data.forEach(row => {
                const region = row.Region;
                const customer = row['Customer Name'];
                if (!rGroup[region]) rGroup[region] = {};
                if (!rGroup[region][customer]) rGroup[region][customer] = 0;
                rGroup[region][customer] += row.Sales;
            });

            const results = [];
            Object.keys(rGroup).sort().forEach(region => {
                const custArray = Object.keys(rGroup[region]).map(c => ({
                    customer_name: c,
                    sales: rGroup[region][c]
                })).sort((a, b) => b.sales - a.sales);

                // Rank handling
                let rank = 0;
                let prevSales = -1;
                custArray.forEach((c, idx) => {
                    if (c.sales !== prevSales) {
                        rank = idx + 1;
                        prevSales = c.sales;
                    }
                    if (rank <= 5) {
                        results.push({
                            'region': region,
                            'customer_name': c.customer_name,
                            'total_sales': `$${c.sales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                            'sales_rank': rank
                        });
                    }
                });
            });
            return results;
        }
    },
    q6: {
        sql: `-- Q6. Customer lifetime value & order recency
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
LIMIT 20;`,
        explanation: "Calculates Customer Lifetime Value (CLV) by aggregating order frequency, total spending, total profit, and recency of their last purchase. Presumes current date is 2026-07-12.",
        execute: (data) => {
            const custGroup = {};
            data.forEach(row => {
                const cId = row['Customer ID'];
                if (!custGroup[cId]) {
                    custGroup[cId] = {
                        customer_id: cId,
                        customer_name: row['Customer Name'],
                        segment: row.Segment,
                        orders: new Set(),
                        sales: 0,
                        profit: 0,
                        last_date: new Date(0)
                    };
                }
                custGroup[cId].sales += row.Sales;
                custGroup[cId].profit += row.Profit;
                custGroup[cId].orders.add(row['Order ID']);
                const rowDate = new Date(row['Order Date']);
                if (rowDate > custGroup[cId].last_date) {
                    custGroup[cId].last_date = rowDate;
                }
            });

            const refDate = new Date("2026-07-12");

            return Object.values(custGroup)
                .map(c => {
                    const diffTime = Math.abs(refDate - c.last_date);
                    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
                    return {
                        'customer_id': c.customer_id,
                        'customer_name': c.customer_name,
                        'segment': c.segment,
                        'total_orders': c.orders.size,
                        'lifetime_sales': `$${c.sales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                        'lifetime_profit': `$${c.profit.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                        'last_order_date': c.last_date.toISOString().split('T')[0],
                        'days_since_last_order': diffDays
                    };
                })
                .sort((a, b) => {
                    const salesA = parseFloat(a.lifetime_sales.replace(/[\$,]/g, ''));
                    const salesB = parseFloat(b.lifetime_sales.replace(/[\$,]/g, ''));
                    return salesB - salesA;
                })
                .slice(0, 20);
        }
    },
    q7: {
        sql: `-- Q7. Discount impact on profit (bucketing with CASE)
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
ORDER BY MIN(discount);`,
        explanation: "Categorizes transactions into distinct discount buckets using CASE conditional logic, highlighting profit margins erosion under high promotional discounts.",
        execute: (data) => {
            const buckets = {
                'No Discount': { num: 0, sales: 0, profit: 0, minD: 0.0 },
                'Low (0-20%)': { num: 0, sales: 0, profit: 0, minD: 0.01 },
                'Medium (20-40%)': { num: 0, sales: 0, profit: 0, minD: 0.21 },
                'High (40%+)': { num: 0, sales: 0, profit: 0, minD: 0.41 }
            };

            data.forEach(row => {
                const disc = row.Discount;
                let bKey = '';
                if (disc === 0) bKey = 'No Discount';
                else if (disc <= 0.2) bKey = 'Low (0-20%)';
                else if (disc <= 0.4) bKey = 'Medium (20-40%)';
                else bKey = 'High (40%+)';

                buckets[bKey].num++;
                buckets[bKey].sales += row.Sales;
                buckets[bKey].profit += row.Profit;
            });

            const keysOrder = ['No Discount', 'Low (0-20%)', 'Medium (20-40%)', 'High (40%+)'];
            return keysOrder.map(k => ({
                'discount_bucket': k,
                'num_orders': buckets[k].num,
                'total_sales': `$${buckets[k].sales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                'total_profit': `$${buckets[k].profit.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`,
                'avg_profit_per_order': `$${(buckets[k].profit / (buckets[k].num || 1)).toFixed(2)}`
            }));
        }
    }
};

// ======================================================================
// APPLICATION INITIALIZATION
// ======================================================================
document.addEventListener('DOMContentLoaded', () => {
    initApp();
});

function initApp() {
    setupTabNavigation();
    setupThemeToggle();
    setupFilters();
    loadSalesData();
    setupSqlSandbox();
    setupPipelineGuide();
}

// ======================================================================
// TAB NAVIGATION
// ======================================================================
function setupTabNavigation() {
    const menuItems = document.querySelectorAll('.menu-item');
    const tabPanes = document.querySelectorAll('.tab-pane');
    const sidebarFilters = document.getElementById('sidebar-filters-container');
    const headerTitle = document.getElementById('current-tab-title');
    const headerSubtitle = document.getElementById('current-tab-subtitle');

    menuItems.forEach(item => {
        item.addEventListener('click', (e) => {
            e.preventDefault();
            const tabId = item.getAttribute('data-tab');
            currentTab = tabId;

            // Update active menu item
            menuItems.forEach(mi => mi.classList.remove('active'));
            item.classList.add('active');

            // Update active tab pane
            tabPanes.forEach(pane => pane.classList.remove('active'));
            document.getElementById(`tab-${tabId}`).classList.add('active');

            // Show/Hide filters based on active tab
            if (tabId === 'dashboard') {
                sidebarFilters.style.display = 'flex';
                headerTitle.textContent = 'Executive Dashboard';
                headerSubtitle.textContent = 'Dynamic real-time sales performance and business insights';
            } else {
                sidebarFilters.style.display = 'none';
                if (tabId === 'explorer') {
                    headerTitle.textContent = 'Transactions Explorer';
                    headerSubtitle.textContent = 'Browse, search, sort, and export the cleaned superstore transactions';
                    renderDataTable();
                } else if (tabId === 'sql-sandbox') {
                    headerTitle.textContent = 'SQL Analysis Sandbox';
                    headerSubtitle.textContent = 'Test relational schema queries and watch results render live';
                } else if (tabId === 'pipeline') {
                    headerTitle.textContent = 'Project Step-by-Step Guide';
                    headerSubtitle.textContent = 'Walkthrough of cleaning, schema design, and Excel building steps';
                }
            }
        });
    });
}

// ======================================================================
// THEME SWITCHER
// ======================================================================
function setupThemeToggle() {
    const switchInput = document.getElementById('theme-switch');
    const themeLabel = document.querySelector('.theme-toggle span');
    const themeIcon = document.querySelector('.theme-toggle i');

    switchInput.addEventListener('change', () => {
        const theme = switchInput.checked ? 'dark' : 'light';
        document.documentElement.setAttribute('data-theme', theme);
        
        if (theme === 'dark') {
            themeLabel.textContent = 'Dark Mode';
            themeIcon.className = 'fa-solid fa-moon';
            themeIcon.style.color = 'var(--color-warning)';
        } else {
            themeLabel.textContent = 'Light Mode';
            themeIcon.className = 'fa-solid fa-sun';
            themeIcon.style.color = 'var(--color-warning)';
        }

        // Re-draw charts with new text colors
        updateChartThemes();
    });
}

function getChartTextColor() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    return currentTheme === 'light' ? '#475569' : '#94a3b8';
}

function getChartGridColor() {
    const currentTheme = document.documentElement.getAttribute('data-theme');
    return currentTheme === 'light' ? 'rgba(0, 0, 0, 0.05)' : 'rgba(255, 255, 255, 0.05)';
}

function updateChartThemes() {
    if (trendChart && categoryChart) {
        const textColor = getChartTextColor();
        const gridColor = getChartGridColor();

        // Apply grid/text changes
        [trendChart, categoryChart].forEach(chart => {
            chart.options.scales.x.grid.color = gridColor;
            chart.options.scales.y.grid.color = gridColor;
            chart.options.scales.x.ticks.color = textColor;
            chart.options.scales.y.ticks.color = textColor;
            if (chart.options.plugins.legend) {
                chart.options.plugins.legend.labels.color = textColor;
            }
            chart.update();
        });
    }
}

// ======================================================================
// DATA INGESTION
// ======================================================================
function loadSalesData() {
    const cleanCsvPath = 'sales-analytics-project/data/superstore_sales_clean.csv';
    const statusText = document.getElementById('data-status');

    Papa.parse(cleanCsvPath, {
        download: true,
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
            if (results.errors.length > 0) {
                console.error("PapaParse error:", results.errors);
                statusText.textContent = "Error parsing CSV";
                return;
            }

            // Convert raw strings into proper formats
            allData = results.data.map(row => {
                return {
                    ...row,
                    'Sales': parseFloat(row.Sales) || 0,
                    'Quantity': parseInt(row.Quantity) || 0,
                    'Discount': parseFloat(row.Discount) || 0,
                    'Profit': parseFloat(row.Profit) || 0,
                    'Profit Margin': parseFloat(row['Profit Margin']) || 0,
                    'Shipping Days': parseInt(row['Shipping Days']) || 0,
                    'Unit Price': parseFloat(row['Unit Price']) || 0,
                    'Order Date': row['Order Date'],
                    'Order Year': parseInt(row['Order Year']),
                    'Order Month': parseInt(row['Order Month'])
                };
            });

            // Set up date slider constraints
            const dates = allData.map(r => new Date(r['Order Date'])).sort((a,b) => a-b);
            minDateLimit = dates[0];
            maxDateLimit = dates[dates.length - 1];
            filterMinDate = minDateLimit;
            filterMaxDate = maxDateLimit;

            document.getElementById('date-start').textContent = formatDate(minDateLimit);
            document.getElementById('date-end').textContent = formatDate(maxDateLimit);

            statusText.textContent = `Connected: ${allData.length.toLocaleString()} rows`;
            
            // Initial calculations
            applyFilters();
            initCharts();
        },
        error: (err) => {
            console.error("Fetch failed:", err);
            statusText.textContent = "CSV not found.";
        }
    });

    // Wire up download Excel report button
    document.getElementById('download-excel-btn').addEventListener('click', () => {
        window.location.href = 'sales-analytics-project/output/Sales_Analytics_Workbook.xlsx';
    });
}

function formatDate(date) {
    if (!date) return '';
    return date.toISOString().split('T')[0];
}

// ======================================================================
// DYNAMIC FILTER ENGINE
// ======================================================================
function setupFilters() {
    // Region Filter Pills
    const regionPills = document.querySelectorAll('#filter-region .pill');
    regionPills.forEach(pill => {
        pill.addEventListener('click', () => {
            regionPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            filterRegion = pill.getAttribute('data-value');
            applyFilters();
        });
    });

    // Segment Filter Pills
    const segmentPills = document.querySelectorAll('#filter-segment .pill');
    segmentPills.forEach(pill => {
        pill.addEventListener('click', () => {
            segmentPills.forEach(p => p.classList.remove('active'));
            pill.classList.add('active');
            filterSegment = pill.getAttribute('data-value');
            applyFilters();
        });
    });

    // Category checkboxes
    const categoryCheckboxes = document.querySelectorAll('#filter-category input');
    categoryCheckboxes.forEach(cb => {
        cb.addEventListener('change', () => {
            filterCategories = Array.from(categoryCheckboxes)
                .filter(c => c.checked)
                .map(c => c.value);
            applyFilters();
        });
    });

    // Date range slider (Single slider mapped linearly to dates)
    const dateSlider = document.getElementById('date-slider');
    dateSlider.addEventListener('input', (e) => {
        if (!minDateLimit || !maxDateLimit) return;
        
        const pct = parseFloat(e.target.value) / 100;
        const totalSpan = maxDateLimit.getTime() - minDateLimit.getTime();
        
        // Move startDate forward based on slider pct
        const newStart = new Date(minDateLimit.getTime() + totalSpan * pct);
        filterMinDate = newStart;

        document.getElementById('date-start').textContent = formatDate(newStart);
        applyFilters();
    });

    // Reset button
    document.getElementById('reset-filters').addEventListener('click', () => {
        // Reset regions
        regionPills.forEach(p => p.classList.remove('active'));
        document.querySelector('#filter-region [data-value="all"]').classList.add('active');
        filterRegion = 'all';

        // Reset segments
        segmentPills.forEach(p => p.classList.remove('active'));
        document.querySelector('#filter-segment [data-value="all"]').classList.add('active');
        filterSegment = 'all';

        // Reset categories
        categoryCheckboxes.forEach(c => c.checked = true);
        filterCategories = ['Furniture', 'Office Supplies', 'Technology'];

        // Reset date slider
        dateSlider.value = 0;
        filterMinDate = minDateLimit;
        document.getElementById('date-start').textContent = formatDate(minDateLimit);

        applyFilters();
    });
}

function applyFilters() {
    if (allData.length === 0) return;

    filteredData = allData.filter(row => {
        // Region
        if (filterRegion !== 'all' && row.Region !== filterRegion) return false;

        // Segment
        if (filterSegment !== 'all' && row.Segment !== filterSegment) return false;

        // Category
        if (!filterCategories.includes(row.Category)) return false;

        // Order Date
        const rowDate = new Date(row['Order Date']);
        if (rowDate < filterMinDate || rowDate > filterMaxDate) return false;

        return true;
    });

    updateKpis();
    updateCharts();
    if (currentTab === 'explorer') {
        currentPage = 1;
        renderDataTable();
    }
}

// ======================================================================
// KPI CALCULATION & INSERTS
// ======================================================================
function updateKpis() {
    const totalSales = filteredData.reduce((acc, row) => acc + row.Sales, 0);
    const totalProfit = filteredData.reduce((acc, row) => acc + row.Profit, 0);
    const ordersCount = new Set(filteredData.map(row => row['Order ID'])).size;
    const margin = totalSales !== 0 ? (totalProfit / totalSales) * 100 : 0;

    // Set layout
    document.querySelector('#kpi-sales .kpi-value').textContent = 
        `$${totalSales.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

    const profitEl = document.querySelector('#kpi-profit .kpi-value');
    profitEl.textContent = `$${totalProfit.toLocaleString('en-US', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
    if (totalProfit >= 0) {
        profitEl.className = "kpi-value text-success";
    } else {
        profitEl.className = "kpi-value text-danger";
    }

    document.querySelector('#kpi-margin .kpi-value').textContent = `${margin.toFixed(1)}%`;
    document.querySelector('#kpi-orders .kpi-value').textContent = ordersCount.toLocaleString();
}

// ======================================================================
// CHARTS DEFINITIONS
// ======================================================================
function initCharts() {
    const textColor = getChartTextColor();
    const gridColor = getChartGridColor();

    // 1. Monthly sales & profit trend
    const ctxTrend = document.getElementById('chart-trend').getContext('2d');
    trendChart = new Chart(ctxTrend, {
        type: 'line',
        data: {
            labels: [],
            datasets: [
                {
                    label: 'Sales',
                    data: [],
                    borderColor: '#5f63f2',
                    backgroundColor: 'rgba(95, 99, 242, 0.1)',
                    borderWidth: 2,
                    fill: true,
                    tension: 0.3
                },
                {
                    label: 'Profit',
                    data: [],
                    borderColor: '#10b981',
                    backgroundColor: 'transparent',
                    borderWidth: 2,
                    fill: false,
                    tension: 0.3
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: { color: textColor, boxWidth: 12, font: { family: 'Plus Jakarta Sans', weight: 500 } }
                },
                tooltip: { mode: 'index', intersect: false }
            },
            scales: {
                x: {
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 10 } }
                },
                y: {
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 10 } }
                }
            }
        }
    });

    // 2. Sales by Category & Sub-Category
    const ctxCat = document.getElementById('chart-categories').getContext('2d');
    categoryChart = new Chart(ctxCat, {
        type: 'bar',
        data: {
            labels: [],
            datasets: [{
                label: 'Sales',
                data: [],
                backgroundColor: '#a855f7',
                borderRadius: 4
            }]
        },
        options: {
            indexAxis: 'y',
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false },
                tooltip: { intersect: false }
            },
            scales: {
                x: {
                    grid: { color: gridColor },
                    ticks: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 10 } }
                },
                y: {
                    grid: { display: false },
                    ticks: { color: textColor, font: { family: 'Plus Jakarta Sans', size: 10 } }
                }
            }
        }
    });

    // Hook up trend toggle buttons
    const btnSales = document.getElementById('toggle-trend-sales');
    const btnProfit = document.getElementById('toggle-trend-profit');

    btnSales.addEventListener('click', () => {
        btnSales.classList.toggle('active');
        trendChart.setDatasetVisibility(0, btnSales.classList.contains('active'));
        trendChart.update();
    });

    btnProfit.addEventListener('click', () => {
        btnProfit.classList.toggle('active');
        trendChart.setDatasetVisibility(1, btnProfit.classList.contains('active'));
        trendChart.update();
    });

    updateCharts();
}

function updateCharts() {
    if (!trendChart) return;

    // --- 1. Update Monthly Trend ---
    const monthlyGroups = {};
    filteredData.forEach(row => {
        const d = new Date(row['Order Date']);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
        if (!monthlyGroups[key]) monthlyGroups[key] = { sales: 0, profit: 0 };
        monthlyGroups[key].sales += row.Sales;
        monthlyGroups[key].profit += row.Profit;
    });

    const sortedMonths = Object.keys(monthlyGroups).sort();
    trendChart.data.labels = sortedMonths;
    trendChart.data.datasets[0].data = sortedMonths.map(m => monthlyGroups[m].sales);
    trendChart.data.datasets[1].data = sortedMonths.map(m => monthlyGroups[m].profit);
    trendChart.update();

    // --- 2. Update Sub-category Bar ---
    const subcatGroups = {};
    filteredData.forEach(row => {
        const sc = row['Sub-Category'];
        if (!subcatGroups[sc]) subcatGroups[sc] = 0;
        subcatGroups[sc] += row.Sales;
    });

    const sortedSubcats = Object.keys(subcatGroups).sort((a,b) => subcatGroups[b] - subcatGroups[a]).slice(0, 8); // limit to 8 for neat UI
    categoryChart.data.labels = sortedSubcats;
    categoryChart.data.datasets[0].data = sortedSubcats.map(sc => subcatGroups[sc]);
    categoryChart.update();
}

// ======================================================================
// DATA EXPLORER INTERFACE
// ======================================================================
function renderDataTable() {
    const tableBody = document.getElementById('table-body');
    const searchInput = document.getElementById('table-search');
    const limitSelect = document.getElementById('table-limit');
    
    // Set up search trigger once
    if (!searchInput.dataset.wired) {
        searchInput.addEventListener('input', (e) => {
            searchQuery = e.target.value.toLowerCase().trim();
            currentPage = 1;
            renderDataTable();
        });
        limitSelect.addEventListener('change', (e) => {
            pageSize = parseInt(e.target.value);
            currentPage = 1;
            renderDataTable();
        });
        
        // Column sorting listeners
        const headers = document.querySelectorAll('#sales-grid th[data-sort]');
        headers.forEach(h => {
            h.addEventListener('click', () => {
                const col = h.getAttribute('data-sort');
                if (currentSortColumn === col) {
                    currentSortDir = currentSortDir === 'asc' ? 'desc' : 'asc';
                } else {
                    currentSortColumn = col;
                    currentSortDir = 'desc';
                }
                
                // Update sorting icons
                headers.forEach(header => {
                    const icon = header.querySelector('i');
                    if (header.getAttribute('data-sort') === currentSortColumn) {
                        icon.className = currentSortDir === 'asc' ? 'fa-solid fa-sort-up' : 'fa-solid fa-sort-down';
                    } else {
                        icon.className = 'fa-solid fa-sort';
                    }
                });

                renderDataTable();
            });
        });

        // Export button
        document.getElementById('export-csv-btn').addEventListener('click', exportCsvFile);

        searchInput.dataset.wired = "true";
    }

    if (filteredData.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="8" class="text-center py-5 text-muted">No transactions match filters</td></tr>`;
        updatePagination(0);
        return;
    }

    // Filter by search query
    let explorerRows = filteredData;
    if (searchQuery) {
        explorerRows = filteredData.filter(row => {
            return (
                row['Order ID'].toLowerCase().includes(searchQuery) ||
                row['Customer Name'].toLowerCase().includes(searchQuery) ||
                row['Product Name'].toLowerCase().includes(searchQuery) ||
                row.Category.toLowerCase().includes(searchQuery) ||
                row['Sub-Category'].toLowerCase().includes(searchQuery) ||
                row.City.toLowerCase().includes(searchQuery)
            );
        });
    }

    // Sort rows
    explorerRows.sort((a, b) => {
        let valA = a[currentSortColumn];
        let valB = b[currentSortColumn];

        if (currentSortColumn === 'Order Date') {
            valA = new Date(valA);
            valB = new Date(valB);
        }

        if (typeof valA === 'string') {
            return currentSortDir === 'asc' 
                ? valA.localeCompare(valB) 
                : valB.localeCompare(valA);
        } else {
            return currentSortDir === 'asc' ? valA - valB : valB - valA;
        }
    });

    // Paginate
    const totalCount = explorerRows.length;
    const startIdx = (currentPage - 1) * pageSize;
    const endIdx = Math.min(startIdx + pageSize, totalCount);
    const paginatedRows = explorerRows.slice(startIdx, endIdx);

    tableBody.innerHTML = paginatedRows.map(row => {
        const profitClass = row.Profit >= 0 ? 'text-success' : 'text-danger';
        return `
            <tr>
                <td class="font-mono" style="font-size:11px;">${row['Order ID']}</td>
                <td class="font-mono" style="font-size:11px;">${row['Order Date']}</td>
                <td>${row['Customer Name']}</td>
                <td>${row.Region}</td>
                <td>${row.Category}</td>
                <td class="text-truncate" style="max-width: 250px;" title="${row['Product Name']}">${row['Product Name']}</td>
                <td class="num-col">$${row.Sales.toFixed(2)}</td>
                <td class="num-col ${profitClass}">$${row.Profit.toFixed(2)}</td>
            </tr>
        `;
    }).join('');

    updatePagination(totalCount);
}

function updatePagination(totalCount) {
    const startEntry = totalCount === 0 ? 0 : (currentPage - 1) * pageSize + 1;
    const endEntry = Math.min(currentPage * pageSize, totalCount);
    
    document.getElementById('pagination-status').textContent = 
        `Showing ${startEntry.toLocaleString()} to ${endEntry.toLocaleString()} of ${totalCount.toLocaleString()} entries`;

    const totalPages = Math.ceil(totalCount / pageSize);
    const prevBtn = document.getElementById('page-prev');
    const nextBtn = document.getElementById('page-next');

    prevBtn.disabled = currentPage === 1;
    nextBtn.disabled = currentPage === totalPages || totalPages === 0;

    // Re-wire buttons
    prevBtn.onclick = () => {
        if (currentPage > 1) {
            currentPage--;
            renderDataTable();
        }
    };

    nextBtn.onclick = () => {
        if (currentPage < totalPages) {
            currentPage++;
            renderDataTable();
        }
    };

    // Draw pagination numbers
    const numContainer = document.getElementById('page-numbers-container');
    numContainer.innerHTML = '';
    
    let startPage = Math.max(1, currentPage - 2);
    let endPage = Math.min(totalPages, startPage + 4);
    if (endPage - startPage < 4) {
        startPage = Math.max(1, endPage - 4);
    }

    for (let p = startPage; p <= endPage; p++) {
        const btn = document.createElement('button');
        btn.className = `btn-pagination ${p === currentPage ? 'active' : ''}`;
        btn.textContent = p;
        btn.onclick = () => {
            currentPage = p;
            renderDataTable();
        };
        numContainer.appendChild(btn);
    }
}

function exportCsvFile() {
    if (filteredData.length === 0) return;
    
    // Create CSV header
    const headers = Object.keys(filteredData[0]);
    let csvContent = headers.join(',') + '\n';
    
    // Append rows
    filteredData.forEach(row => {
        const values = headers.map(header => {
            const val = String(row[header] || '');
            if (val.includes(',') || val.includes('"') || val.includes('\n')) {
                return `"${val.replace(/"/g, '""')}"`;
            }
            return val;
        });
        csvContent += values.join(',') + '\n';
    });

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `sales_export_${formatDate(new Date())}.csv`);
    link.style.visibility = 'hidden';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

// ======================================================================
// SQL SANDBOX CONSOLE
// ======================================================================
function setupSqlSandbox() {
    const listContainer = document.getElementById('sql-query-selector');
    const codeDisplay = document.getElementById('sql-code-display');
    const explDisplay = document.getElementById('sql-explanation-text');
    const runBtn = document.getElementById('btn-run-sql');
    
    let activeQueryId = 'q1';

    // Set initial display
    codeDisplay.textContent = sqlQueries.q1.sql;
    explDisplay.textContent = sqlQueries.q1.explanation;

    // Handle clicks
    listContainer.querySelectorAll('.query-item').forEach(item => {
        item.addEventListener('click', () => {
            listContainer.querySelectorAll('.query-item').forEach(qi => qi.classList.remove('active'));
            item.classList.add('active');
            
            const qId = item.getAttribute('data-query-id');
            activeQueryId = qId;
            
            codeDisplay.textContent = sqlQueries[qId].sql;
            explDisplay.textContent = sqlQueries[qId].explanation;

            clearSqlOutput();
        });
    });

    // Run trigger
    runBtn.addEventListener('click', () => {
        if (allData.length === 0) return;

        const outTable = document.getElementById('sql-output-table');
        outTable.innerHTML = `
            <thead>
                <tr><th>Status</th></tr>
            </thead>
            <tbody>
                <tr>
                    <td class="text-center py-4">
                        <div class="spinner"></div>
                        <p style="margin-top: 6px; font-size:11px;">Query executing...</p>
                    </td>
                </tr>
            </tbody>
        `;

        const tStart = performance.now();
        
        setTimeout(() => {
            try {
                const results = sqlQueries[activeQueryId].execute(allData);
                const tEnd = performance.now();
                const runTime = (tEnd - tStart).toFixed(1);
                
                document.getElementById('sql-execution-time').textContent = `Executed in ${runTime}ms`;
                renderSqlResults(results);
            } catch (err) {
                console.error("SQL Simulated runtime error:", err);
                outTable.innerHTML = `
                    <thead>
                        <tr><th>Error</th></tr>
                    </thead>
                    <tbody>
                        <tr><td class="text-danger py-4">${err.message}</td></tr>
                    </tbody>
                `;
            }
        }, 120);
    });
}

function clearSqlOutput() {
    const outTable = document.getElementById('sql-output-table');
    document.getElementById('sql-execution-time').textContent = 'Executed in 0ms';
    outTable.innerHTML = `
        <thead>
            <tr><th>Status</th></tr>
        </thead>
        <tbody>
            <tr><td class="text-center py-4 text-muted">Console ready. Click "Execute Query"</td></tr>
        </tbody>
    `;
}

function renderSqlResults(results) {
    const outTable = document.getElementById('sql-output-table');
    if (!results || results.length === 0) {
        outTable.innerHTML = `
            <thead><tr><th>Result</th></tr></thead>
            <tbody><tr><td class="text-center py-4 text-muted">Query returned 0 rows</td></tr></tbody>
        `;
        return;
    }

    const headers = Object.keys(results[0]);
    const headRow = headers.map(h => `<th>${h}</th>`).join('');
    const tableHeader = `<thead><tr>${headRow}</tr></thead>`;

    const bodyRows = results.map(row => {
        const cols = headers.map(h => {
            const val = row[h];
            const isNum = typeof val === 'number' || String(val).startsWith('$') || String(val).endsWith('%');
            return `<td class="${isNum ? 'num-col' : ''}">${val}</td>`;
        }).join('');
        return `<tr>${cols}</tr>`;
    }).join('');

    const tableBody = `<tbody>${bodyRows}</tbody>`;
    outTable.innerHTML = tableHeader + tableBody;
}

// ======================================================================
// PROJECT PIPELINE WALKTHROUGH
// ======================================================================
function setupPipelineGuide() {
    const navItems = document.querySelectorAll('.pipeline-nav-item');
    const panes = document.querySelectorAll('.step-pane');

    navItems.forEach(item => {
        item.addEventListener('click', () => {
            navItems.forEach(ni => ni.classList.remove('active'));
            item.classList.add('active');

            panes.forEach(pane => pane.classList.remove('active'));
            const stepId = item.getAttribute('data-step');
            document.getElementById(`pipeline-${stepId}`).classList.add('active');
        });
    });
}
