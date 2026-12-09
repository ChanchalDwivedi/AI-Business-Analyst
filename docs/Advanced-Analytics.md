# Advanced analytics

In the dashboard workspace, open **Advanced analytics**. Select a numeric measure and optionally an ISO date, a second numeric field for correlation, and a group field to investigate changes. The report uses the dashboard's filtered rows and lists the evidence and calculation details for each result.

Time analysis compares observed monthly means. It uses least squares for trend and forecasting, residuals for monthly anomalies, and lag-12 correlation after detrending for annual seasonality. Forecasts require six observed months. Seasonality requires 24 consecutive months. Forecast bands are approximate and depend on the model and available observations. Group contributions and Pearson correlation help guide investigation. They do not establish causation.

Choose **Keep analysis in dashboard history** to retain up to ten computed reports. Save the dashboard to retain that history in your account. The optional Ollama assistant receives computed evidence, with breakdowns containing source group names omitted, and returns insights and recommendations with evidence references. [Local AI setup](Guest-Dashboards.md)
