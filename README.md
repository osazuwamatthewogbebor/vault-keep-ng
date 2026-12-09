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

## Backblaze B2 Storage Setup (S3-Compatible API)

VaultKeep uses Restic's S3-compatible backend (`s3:`) with Backblaze B2, isolating each enrolled endpoint into its own encrypted prefix (`<CLOUD_REPO>/<device-uuid>`).

1. **Create a private B2 bucket**:
   - In Backblaze B2 Console → **Buckets** → **Create a Bucket** (e.g., `vaultkeep-backups`, Files in Bucket: **Private**, Object Lock optional for immutability).
   - Copy the bucket's **Endpoint** shown on the bucket card (for example `s3.us-west-004.backblazeb2.com` or `s3.eu-central-003.backblazeb2.com`). The middle segment (e.g., `us-west-004`) is your region.
2. **Create a bucket-scoped Application Key** (do not use your Master Application Key):
   - Go to **Application Keys** → **Add a New Application Key**.
   - **Allow access to Bucket(s)**: select your `vaultkeep-backups` bucket.
   - **Type of Access**: **Read and Write** (enable **Allow List All Bucket Names** if you prefer, though path-style URLs work with bucket-scoped keys).
   - Copy **`keyID`** and **`applicationKey`** immediately (`applicationKey` is only shown once).
3. **Configure `server/.env`**:
   ```env
   CLOUD_REPO=s3:https://s3.us-west-004.backblazeb2.com/vaultkeep-backups
   AWS_ACCESS_KEY_ID=<your-b2-keyID>
   AWS_SECRET_ACCESS_KEY=<your-b2-applicationKey>
   AWS_DEFAULT_REGION=us-west-004
   ```
   - Do not include a trailing slash on `CLOUD_REPO`.
   - If `AWS_DEFAULT_REGION` is omitted, both the server and Go agent automatically infer it from `s3.<region>.backblazeb2.com`.
   - Wrap `AWS_SECRET_ACCESS_KEY` in single/double quotes if exporting in shell scripts, as B2 keys may contain `+` or `/`.
4. **Verify**:
   - Start the server (`npm start` in `server/`) and confirm it logs `Cloud storage: Backblaze B2 (region=...) | credentials=configured`.
   - Rebuild the agent (`sh build.sh` or `go build`) so newly enrolled endpoints receive `awsRegion` and pass `AWS_DEFAULT_REGION` / `AWS_REGION` to `restic`.

## Supabase Auth Email Limits

Supabase's built-in email sender is intended for testing: it currently allows 2 messages per hour and sends only to project team addresses. Configure custom SMTP under Supabase Dashboard → Authentication → SMTP Settings for normal signup/confirmation email delivery. Avoid repeatedly retrying signup while the project email limit is exhausted; the login screen now explains this rate limit and the signup confirmation state.

## Deployment

- **Database/Auth**: Supabase hosted project. Apply `supabase/schema.sql`, keep email confirmation disabled only when that is acceptable for the deployment, and restrict service-role keys to the server.
- **Frontend**: Vercel or Netlify. Set `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `NEXT_PUBLIC_API_URL` to the public API URL.
- **API and binaries**: Render, Railway, Fly.io, or a Linux VPS. The service needs persistent access to `dist/`, port `3001` (or `PORT`) exposed publicly, and `PUBLIC_URL` set to the public API origin. A VPS is the simplest option for serving the downloadable binaries alongside the API.
- **Object storage**: Configure `CLOUD_REPO`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_DEFAULT_REGION` for Backblaze B2 or S3-compatible repositories.

Before production: replace all placeholder environment values, use HTTPS, restrict CORS to the deployed frontend origin, rotate the service role and recovery credentials, and add backup/storage monitoring.

### Linux Agent Install

You do not need to deploy the server to install the agent on the same machine while the API is running locally. Build the Linux agent with `sh build.sh` (Go 1.21+ required), then place the matching official Restic executable at `dist/restic-linux-amd64` (or `restic-linux-arm64` for ARM64). The installer downloads both files from the API's `/bin/` endpoint. A remote machine needs a publicly reachable API and `PUBLIC_URL` set to that public HTTPS origin; `localhost` only refers to the machine running the installer.
