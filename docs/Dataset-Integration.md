# Dataset integration

In **Data upload**, expand **Combine datasets**. Select two to five staged files or saved datasets in the desired order. Each step combines the result so far with the next input. Saved SQL imports work alongside uploaded files.

Choose a join type and key columns, or choose **Union** to append rows by matching column names. Suggested keys use common names, uniqueness and overlapping values. These are inferred candidates rather than declared database constraints. The optional local Ollama assistant receives column names only. Review the preview and any duplicate-key or many-to-many warnings before using the result.

Guests can generate a dashboard from the result. Sign in and save every source first to save a unified dataset with lineage. To edit or refresh it, choose the saved output, load its relationship, then reload its source snapshots, preview and save. For a SQL source, refresh that source under **External SQL databases** first. Saving a refreshed result uses the same output ID. Existing dashboards retain their own data snapshots.

Integration supports up to 30 columns, 3,000 rows and 2 MiB per result. A saved unified dataset cannot itself be a saved integration source.
