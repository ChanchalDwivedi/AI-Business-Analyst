# Analyst Tools

Open **Analyst tools** while signed in to use the read-only SQL editor, query history, KPI alerts, and AI formula and SQL assistance.

The page opens in **SQL query editor**. Switch to **Query history** or **KPI targets and alerts** using the controls at the top. Loading a query from history brings you back to the editor and puts focus in the query field. Expand **Dataset columns** or **AI SQL helper** from the editor when you need them.

## SQL workspace

Choose an account-owned saved dataset. Its rows are exposed to the query as a temporary DuckDB table named `dataset`; columns are inferred as numeric or date types where possible. The editor accepts one `SELECT` statement. It runs in a fresh in-memory DuckDB connection with external access disabled, a 6-second execution limit, a 128 MiB memory limit, and at most 500 returned rows. Database credentials and other users' datasets are not available to the query.

Successful and failed executions are recorded in account-scoped query history, up to the latest 100 runs. Load a previous query back into the editor or clear the history. The saved dataset must still exist to appear in the catalog.

## Formula and SQL assistance

The local Ollama model can suggest a formula from exact dataset column names or a read-only SQL query for a selected saved dataset. Suggestions are not run or applied automatically. Formula suggestions are validated by the same restricted calculator used for dashboard metrics; SQL suggestions pass the one-`SELECT` validation and the same sandbox when run.

## KPI targets and alerts

Create an alert for a KPI defined on a saved dashboard. Choose whether to trigger above or below a threshold, optionally record a target, select hourly, daily, or weekly checks, and choose in-app history and/or email notifications. Scheduled checks use the saved dashboard data and KPI formula. The worker checks due alerts every minute and dispatches evaluations at the configured interval. Email goes only to the dashboard owner's account address and only after an alert transitions into the triggered state.

The dashboard workspace displays the latest in-app evaluation for enabled alerts. The Analyst tools page can run an immediate evaluation and show the bounded alert history. Email delivery uses the existing SMTP configuration.

## Language

Choose English or Hindi from the language selector. The selection is saved in this browser. Navigation, route headings, analyst tools, and key upload, account, report, and workspace controls are translated. Some detailed dashboard chart, layout, and analytics controls remain in English.
