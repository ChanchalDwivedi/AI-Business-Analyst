# External SQL imports

Batch 07 supports PostgreSQL and MySQL 8. Sign in, open **Data upload**, and add a connection under **External SQL databases**. Test it, then save it. Select a saved connection and discover its accessible tables and views. Choose a table, up to 30 columns and a row limit, then preview and import. The first ten rows of the selection are sampled during preview. The database determines row order, so samples can change if the source changes.

Imported rows appear under **Saved datasets** and can be used to generate a dashboard. **Refresh dataset** repeats the saved selection and replaces the existing dataset snapshot after a successful read. Previously generated dashboards keep their own snapshots. Deleting a connection removes its stored credentials and refresh links. Existing dataset snapshots remain available.

## Server setup

1. Create a dedicated login on the source database with only the permissions it needs to read the selected tables or views.
2. Set `EXTERNAL_SQL_ALLOWED_TARGETS` on the API to the exact comma-separated `host:port` pairs it may connect to. Use trusted endpoints that are reachable from the API process or container. Use bracketed addresses for IPv6.
3. Generate a Fernet key and store it as `EXTERNAL_SQL_SECRET_KEY` in the API environment or local Compose `.env`. Keep the key secure and stable across restarts. Replacing the key requires saving the connection credentials again.

```sh
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

Restart the API after setting the environment variables. TLS verifies the server identity by default. To use a private CA, set `EXTERNAL_SQL_CA_FILE` to the API-readable PEM path and mount the file when running in Compose. For development against a source running on the same host as a native API, a literal loopback endpoint can be added to both `EXTERNAL_SQL_ALLOWED_TARGETS` and `EXTERNAL_SQL_ALLOW_PLAINTEXT`. Loopback inside a Compose container refers to that container.

The app uses read-only transactions, accepts table and column selections, and limits concurrent external reads. Each account can save up to 10 connections. Imports share the 20-item saved dataset limit and are capped at 3,000 rows and 2 MiB of normalized data. Credentials are encrypted in PostgreSQL, and saved-connection responses omit the password.
