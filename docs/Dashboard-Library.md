# Saved Dashboard Library

Signed-in users can find saved dashboards by name, filter by dashboard theme, and sort by name, theme, or row count to organize the library. The library shows the stored theme, row count, and last modification time. Users can open, rename, duplicate, and delete account-owned dashboards.

Open saved dashboard is the primary action in each row. More actions contains rename, duplicate, version history, share management, and delete. Earlier browser drafts appear in their own section.

Dashboard contents remain in the validated dashboard draft, preserving theme, layout, charts, filters, metrics, analysis history, and chatbot history. Renaming changes the displayed dataset/dashboard name within that draft.

Updates to existing saved dashboards create account-scoped snapshots. Up to 50 recent versions are retained. The version history control lists snapshots and restores a selected version while saving the current content as a new version first. Deleting a dashboard cascades to its versions.

The account dashboard API enforces account ownership for reads, writes, deletes, and version restoration. Dashboard timestamps are returned by the API and displayed in the library. Workspace dashboards remain managed through workspace APIs.
