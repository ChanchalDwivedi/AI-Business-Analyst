# Automatic dashboard generation

On **Data upload**, select a file, open a saved dataset or choose a unified result. The upload panel shows the active dashboard source and row count beside **Generate dashboard**. Choose it to open a dashboard using the selected theme.

To review the recommended charts and KPIs first, open **Automatic dashboard** and choose **Preview automatic dashboard**. The preview shows suggested KPIs, chart titles, descriptions, and groups. Choose **Generate from preview** to create the dashboard.

The planner selects charts from the available fields and observed values. It supports bar, line, pie, donut, area, scatter, funnel, waterfall, histogram, and coordinate maps. Each chart uses values from the selected dataset. Charts are arranged into named pages, accessible from the dashboard page switcher.

**Ask local AI to choose a theme** uses Ollama with domain and column names. If the model is unavailable, the local planner still prepares the chart layout. You can override the theme in the preview. [Local AI setup](Guest-Dashboards.md)

Maps use ECharts and an offline basemap so the point layer stays compatible with the dashboard's Canvas-based export. The basemap is Natural Earth 1:110m Land, v5.1.2, in the public domain. [Source data](https://github.com/nvkelso/natural-earth-vector/blob/v5.1.2/geojson/ne_110m_land.geojson) · [Terms of use](https://www.naturalearthdata.com/about/terms-of-use/)

Saving the dashboard preserves its chart specifications and grouped pages. PNG, PDF and HTML can capture the current page, selected pages or the entire dashboard. [Export guide](Dashboard-Export.md)
