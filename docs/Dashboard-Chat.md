# Dashboard chatbot

Open **Chat** at the bottom of the dashboard. Use **Ask about data** for calculated summaries, **Dashboard edits** to propose changes to charts, KPIs, filters or page layout, and **AI chart assistant** for bar and line chart suggestions. **Advanced analytics** accepts requests such as “Forecast Revenue for 3 months” and offers manual settings for comparisons, grouping and forecast horizons.

Review the proposed operations before you apply or reject them. If the relevant dashboard settings change while a proposal is open, request a fresh proposal. Undo and redo use the dashboard layout history. Save the dashboard to retain up to 30 chat messages with it. Pending proposals are available during the current visit.

The assistant uses local Ollama. For dashboard questions, the app calculates totals, averages, and counts from the current view. Ollama sees the question, recent questions, and eligible field labels, then selects the statistic and fields. The app formats the answer from the calculations. A measure requires at least five numeric observations, and source rows, group values, and calculated totals stay out of the model prompt. Edit requests send recent messages and dashboard metadata. The chat blocks common private identifiers, credentials, and requests for guarantees. Keep confidential context out of messages and column labels. [Local AI setup](Guest-Dashboards.md)

Open **Dashboard layout editor** separately from the toolbar to edit pages, chart placement and KPI cards manually.
