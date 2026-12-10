# Accounts and workspaces

## Account and recovery

Open **Settings** to create an account or sign in. A password must have 12 to 128 characters. Your account stores your display name, and the header theme switcher syncs your website appearance to your account. **Sign out** ends the current session. **Sign out all devices** asks for your password and revokes every session for your account.

Use **Forgot password?** to request a reset link. With local Docker Compose, open the [Mailpit inbox](http://localhost:8025) to retrieve the message. A link expires after 20 minutes, works once, and invalidates prior sessions on a successful reset. The app uses the same recovery confirmation for registered and unregistered email addresses.

For deployment, configure the public HTTPS origin in `PUBLIC_APP_URL`, enable `SESSION_COOKIE_SECURE`, and point `SMTP_HOST`, `SMTP_PORT`, and `SMTP_FROM` to your mail service. Enable `SMTP_STARTTLS` for SMTP credentials, supplied through `SMTP_USERNAME` and `SMTP_PASSWORD`. Mailpit is a local test inbox. Omit it from production deployments.

## Workspaces and membership

Open **Workspaces** to create a shared workspace. The creator is an Admin. An Admin can grant access to an existing registered email address, change a role, or remove a member. Each workspace retains at least one Admin.

| Role | Permissions |
| --- | --- |
| Admin | Rename the workspace, manage membership, read, create, edit, and delete shared dashboards |
| Editor | Read, create, and edit shared dashboards |
| Viewer | Read and filter shared dashboards |

The workspace dashboard toolbar offers **Save shared copy** to Admins and Editors. It creates a separate dashboard in the selected workspace. Existing account dashboards stay private. Open a shared dashboard from its workspace to edit it if your role allows. All dashboard and membership permissions are enforced by the API.
