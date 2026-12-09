# Dataset profiling

On **Data upload**, open **Dataset profile** after selecting an uploaded, saved, cleaned or unified dataset. The profile estimates its domain and classification, and describes field types, analytical roles, meanings, units, missing values, distinct values and candidate relationships.

The profile is inferred from headers, values and relationships visible in the selected data. Treat domains, units and candidate keys as interpretations to verify, especially for generic or abbreviated headings. Use **Correct field interpretation** to revise field metadata, and **Apply dataset profile** to attach the result to the current dashboard input. **Save dataset profile** on a signed-in file or saved dataset retains the corrections for future analysis. Saving edits to an existing dataset uses its version history.

**Explain structure with local AI** sends column-level metadata and aggregate counts to the configured Ollama model. It produces advisory prose. Raw rows are processed in the browser. [Local AI setup](Guest-Dashboards.md)
