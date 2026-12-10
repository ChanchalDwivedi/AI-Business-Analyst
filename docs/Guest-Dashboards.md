# Guest dashboards

Open **Data upload**, import a file, choose a theme, and generate a dashboard. Guests can view charts, filter or sort the rows, change the theme and chart layout, and download PNG images. There is no cumulative generation limit. Each tab keeps one temporary dashboard, and generating a new one replaces it. [Supported upload formats](File-Imports.md)

**Save to account**, **Download PDF**, and **Download HTML** open the sign-in and registration dialog for guests. Successful authentication transfers the active dashboard to the account library, then continues the requested download. The saved dashboard includes dataset rows, charts, filters, sort order, theme, and layout. Closing the dialog or entering incorrect credentials leaves the temporary dashboard available. If the account save fails, the signed-in user can retry with **Save to account** before the original expiry. The save uses the same dashboard ID for retries.

The browser keeps temporary data in session storage. The app removes it after 24 hours from generation, checks it on startup and tab visibility changes, and schedules expiry while the dashboard is open. The browser normally clears its tab session when the tab closes. Earlier drafts saved by previous versions stay accessible for 24 hours from the first visit with this version. Opening an earlier draft moves it into the current tab.

## Local chart assistant

With Docker Compose, start the stack and the optional AI service, then pull the local model once:

```sh
docker compose --profile ai up -d --build
docker compose --profile ai exec ollama ollama pull qwen2.5:1.5b
```

To use an existing local Ollama server, set the API process's `OLLAMA_BASE_URL` and `OLLAMA_MODEL` to the server address and the downloaded model. The Compose service disables Ollama's cloud features and keeps its API on the internal network. [Ollama Docker documentation](https://github.com/ollama/ollama/blob/main/docs/docker.mdx)

For a native PowerShell session on the same computer, set the following before starting Uvicorn. The model name must match one shown by `ollama list`.

```powershell
$env:OLLAMA_BASE_URL = "http://127.0.0.1:11434"
$env:OLLAMA_MODEL = "qwen2.5:1.5b"
```

In the workspace, open **AI chart assistant** and enter a request such as “Add a bar chart for Amount.” Review and apply the suggested chart configuration. The model receives the prompt, numeric column names and chart settings. The dashboard reads values directly from the uploaded dataset and recalculates charts from filtered and sorted rows.

CSV uploads are limited to 1 MiB, 3,000 rows and 30 columns. The chart assistant supports up to six line or bar charts per dashboard, 1,000-character prompts, and two concurrent requests per API process with a 45-second model timeout. CSV dashboard generation, editing and PNG downloads remain available while Ollama is offline.
