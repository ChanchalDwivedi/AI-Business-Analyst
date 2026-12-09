# File imports

On **Data upload**, drop files or use **Select files**. The page stages up to five files, with separate transfer progress, processing status and errors. Select a file to see up to ten preview rows, inferred column types, and total row and column counts. Select a worksheet to preview a different tab in the workbook. **Generate dashboard** uses the selected preview.

| Format | Behavior |
| --- | --- |
| CSV and TSV | Parsed in the browser. CSV detects commas, tabs, semicolons and pipes. Text supports UTF-8, UTF-16 with a byte-order mark, and Windows-1252. Limit 1 MiB. |
| XLS and XLSX | Processed by the local API. Each selected worksheet imports separately. Limit 8 MiB. |
| PDF | Processed by the local API. Imports the first usable table or returns page text. Scanned pages use English Tesseract OCR. Limit 8 MiB. |

Previews support up to 3,000 data rows, 30 columns and 2 MiB of normalized data. PDF imports support up to 20 pages, including up to three pages processed with OCR. Review extracted values in the preview, especially when the PDF has a complex layout or scan artifacts.

Sign in before importing if you want to save datasets. **Save dataset** stores the normalized rows and column names in your private account, with up to 20 saved datasets. Reopen a saved dataset on Data upload and use it to create another dashboard. Workbook sheets can be saved separately. Original source files are discarded after processing. Guest previews last while the upload page is open, and generated guest dashboards follow the usual temporary dashboard rules.

The Docker API image includes Tesseract with English language data. For a native API run, install Tesseract with English data and put its executable on the API process's `PATH`.
