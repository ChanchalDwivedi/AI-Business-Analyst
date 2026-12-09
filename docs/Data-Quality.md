# Data quality and cleaning

Open **Data upload**, select or reopen a dataset, and expand **Data quality and cleaning**. Review the score and findings, queue suggested or custom rules, then preview the result. Approve changes to use the cleaned data for dashboard generation, or reject them to keep the current version. Outliers are flagged for review and remain in the dataset unless you explicitly remove them.

The score summarizes checks that can be performed on the supplied data, such as completeness, uniqueness and format consistency. It cannot establish whether the data accurately reflects the real world or is suitable for a particular decision. Exact duplicate headers are rejected at import, and the quality panel can flag additional naming inconsistencies.

The local AI assistant provides advisory text based on column names and aggregate findings. It requires the same Ollama setup as the chart assistant. [Local AI setup](Guest-Dashboards.md)

Guest cleaning history is available for the current review. Signed-in users can save a cleaned version, preview saved snapshots, and approve and save a recovered version. The original saved snapshot and the latest 19 later versions are retained. Refreshing a SQL-backed dataset records a new version when its contents change.
