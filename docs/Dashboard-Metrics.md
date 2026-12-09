# Dashboard metrics and calculated columns

Open **KPIs and calculations** in a dashboard. Add a recommended metric or define your own. Recommendations use available numeric fields and the dataset's inferred or corrected domain. Metrics are recalculated when the dashboard filter changes, and formulas and descriptions appear with the results.

| Calculation | Formula |
| --- | --- |
| Sum, average, minimum, maximum | `SUM([Revenue])`, `AVG([Revenue])`, `MIN([Revenue])`, `MAX([Revenue])` |
| Count all rows or count filled values | `COUNT()`, `COUNT([Customer ID])` |
| Count distinct filled values | `DISTINCT([Customer ID])` |
| Ratio or percentage | `SUM([Profit]) / SUM([Revenue])`, `100 * SUM([Profit]) / SUM([Revenue])` |
| Row-level calculated column | `[Revenue] - [Cost]` |

Use exact column names in brackets, and double a closing bracket inside a column name. The formula language supports arithmetic, parentheses, and percentage literals such as `25%`. Missing numeric inputs and division by zero can produce blank results, shown as an em dash on KPI cards. Aggregations skip absent numeric observations.

For comparisons, select an ISO date or datetime column, choose a month, quarter, or year, and choose absolute change or percentage growth. The latest observed calendar period in the filtered data is compared with the immediately preceding period. A missing or zero comparison base produces a blank growth result.

Calculated columns are evaluated in the order added and can be used by charts, metrics, filters and tables. The original dataset remains intact. Save the dashboard to retain up to eight metric definitions and eight calculated columns. The combined table is limited to 30 columns.
