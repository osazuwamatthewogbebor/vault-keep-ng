# VaultKeep NG

## Setup
1. **Supabase**: Run `supabase/schema.sql` in SQL Editor. Disable **Confirm email** under Auth → Providers → Email for demo signups.
2. **Agent**: Run `sh build.sh` (requires Go 1.21+) and add official `restic` binaries into `dist/`.
3. **Server (ESM + dotenv)**:
   ```bash
   cd server
   cp .env.example .env
   npm install
   npm start
   ```
4. **Frontend (Next.js 15 ESM)**:
   ```bash
   cd frontend
   cp .env.local.example .env.local
   npm install
   npm run dev
   ```
   With both `.env` files configured and dependencies installed, you can start the API and frontend together from the repository root with `npm run dev`.
5. **Admin**: Create or promote an admin account from the `server` directory:
   ```bash
   npm run admin:seed -- --email admin@vaultkeep.ng --password 'CHANGE-ME-NOW' --org 'VaultKeep Administration'
   ```

   The script uses `SUPABASE_URL` and `SUPABASE_SERVICE_KEY` from `server/.env`. It creates the Auth user if needed, confirms it, and sets `profiles.admin = true`. `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `ADMIN_ORG` can be used instead of command-line arguments.

   If a seed run reports `permission denied for table profiles`, run [supabase/grants.sql](supabase/grants.sql) once in the Supabase SQL Editor. Then rerun `npm run admin:seed`. This grants the service role access to PostgREST tables while RLS continues to control browser access.

## Supabase Auth Email Limits

Supabase's built-in email sender is intended for testing: it currently allows 2 messages per hour and sends only to project team addresses. Configure custom SMTP under Supabase Dashboard → Authentication → SMTP Settings for normal signup/confirmation email delivery. Avoid repeatedly retrying signup while the project email limit is exhausted; the login screen now explains this rate limit and the signup confirmation state.

## Deployment

- **Database/Auth**: Supabase hosted project. Apply `supabase/schema.sql`, keep email confirmation disabled only when that is acceptable for the deployment, and restrict service-role keys to the server.
- **Frontend**: Vercel or Netlify. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_API_URL` to the public API URL.
- **API and binaries**: Render, Railway, Fly.io, or a Linux VPS. The service needs persistent access to `dist/`, port `3001` (or `PORT`) exposed publicly, and `PUBLIC_URL` set to the public API origin. A VPS is the simplest option for serving the downloadable binaries alongside the API.
- **Object storage**: Configure `CLOUD_REPO` and AWS-compatible credentials for Restic cloud repositories.

Before production: replace all placeholder environment values, use HTTPS, restrict CORS to the deployed frontend origin, rotate the service role and recovery credentials, and add backup/storage monitoring.

### Linux Agent Install

You do not need to deploy the server to install the agent on the same machine while the API is running locally. Build the Linux agent with `sh build.sh` (Go 1.21+ required), then place the matching official Restic executable at `dist/restic-linux-amd64` (or `restic-linux-arm64` for ARM64). The installer downloads both files from the API's `/bin/` endpoint. A remote machine needs a publicly reachable API and `PUBLIC_URL` set to that public HTTPS origin; `localhost` only refers to the machine running the installer.
