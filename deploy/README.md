# Production deployment

This deployment uses Docker Compose on a Linux server with a public IPv4 address, a domain name, and inbound TCP ports 80 and 443 available. DNS for `DOMAIN` must point to the server before Caddy can obtain HTTPS certificates.

## Configure the server

1. Install Docker Engine with the Compose plugin on the server.
2. Clone this repository to the server and check out the intended release commit.
3. Copy `deploy/production.env.example` to `.env.production`. Set the domain, three independent URL-safe database passwords of at least 40 characters (`POSTGRES_PASSWORD`, `POSTGRES_API_PASSWORD`, and `POSTGRES_WORKER_PASSWORD`), and real SMTP settings. Keep `.env.production` private and out of Git.
4. Ensure the domain's A record points to the server. Add an AAAA record only if the server has working public IPv6.
5. Allow inbound TCP 80 and 443 in the provider firewall and host firewall. Do not publish PostgreSQL, Redis, API, worker, or Mailpit ports publicly.

## Start the application

From the repository root on the server, start with:

```sh
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml up -d --build
```

Caddy serves `https://$DOMAIN`, obtains and renews its certificate, and redirects HTTP to HTTPS. Compose runs database migrations before the API and worker start. PostgreSQL data and Caddy certificates use persistent named volumes.

For local Ollama inference, start the `ai` profile and download the configured model:

```sh
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml --profile ai up -d --build
docker compose --env-file .env.production -f compose.yaml -f compose.production.yaml exec ollama ollama pull qwen2.5:1.5b
```

Ollama model inference can require substantial disk and memory. For a smaller server, keep the AI profile disabled until a suitable inference host is available.

## Before public launch

- Verify signup, sign-in, password recovery email delivery, dataset uploads, reports, and the required AI workflows over HTTPS.
- Use a dedicated production database and test a backup restore before relying on the service.
- Keep application secrets in the server's environment file or secret manager. Never commit them or paste them into chat.
- Choose an SMTP sender/domain authorized by the mail provider. Mailpit is for local development and is not used in this production overlay.
- The included PostgreSQL container persists data but does not itself provide off-site backups or high availability.
