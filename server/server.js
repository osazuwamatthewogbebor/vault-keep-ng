import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const E = process.env;
const SB = E.SUPABASE_URL;
const DIST = path.join(__dirname, '..', 'dist');

if (!SB || !E.SUPABASE_ANON_KEY || !E.SUPABASE_SERVICE_KEY) {
  console.error('Missing SUPABASE_URL, SUPABASE_ANON_KEY, or SUPABASE_SERVICE_KEY');
  process.exit(1);
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
const hmac = (key, data) => crypto.createHmac('sha256', key).update(data).digest();
const q = encodeURIComponent;
const now = () => new Date().toISOString();
const isUuid = (v) =>
  typeof v === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

const pendingBrowse = new Map();

function normalizeOs(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (/^(win|win32|win64|windows)$/.test(v) || v.includes('windows')) return 'windows';
  if (/^(mac|macos|osx|darwin)$/.test(v) || v.includes('mac os') || v.includes('darwin')) return 'darwin';
  if (/^linux$/.test(v) || v.includes('linux')) return 'linux';
  return '';
}

function normalizeArch(raw) {
  const v = String(raw || '').trim().toLowerCase();
  if (/^(amd64|x86_64|x64|win64|x86-64)$/.test(v)) return 'amd64';
  if (/^(arm64|aarch64|arm64e)$/.test(v)) return 'arm64';
  return '';
}

/**
 * Resolve target OS + CPU architecture from explicit query params first,
 * falling back to Client Hints (Sec-CH-UA-*) and User-Agent headers.
 */
function detectRequestPlatform(req, searchParams) {
  const explicitOs = normalizeOs(searchParams.get('os'));
  const explicitArch = normalizeArch(searchParams.get('arch'));

  const chPlatform = String(req.headers['sec-ch-ua-platform'] || '').replace(/"/g, '');
  const chArch = String(req.headers['sec-ch-ua-arch'] || '').replace(/"/g, '');
  const ua = String(req.headers['user-agent'] || '');

  let os = explicitOs || normalizeOs(chPlatform);
  if (!os) {
    if (/windows/i.test(ua)) os = 'windows';
    else if (/macintosh|mac os x|darwin/i.test(ua)) os = 'darwin';
    else if (/linux|x11/i.test(ua)) os = 'linux';
  }

  let arch = explicitArch || normalizeArch(chArch);
  if (!arch) {
    if (/\b(aarch64|arm64)\b/i.test(ua)) arch = 'arm64';
    else if (/\b(x86_64|x64|win64|wow64|amd64)\b/i.test(ua)) arch = 'amd64';
  }

  return {
    os: os || 'windows',
    arch: arch || 'amd64',
    explicitArch,
  };
}

function listDistBinaries() {
  if (!fs.existsSync(DIST)) return { vaultkeep: [], restic: [] };
  const files = fs.readdirSync(DIST);
  return {
    vaultkeep: files.filter((f) => /^vaultkeep-(windows|linux|darwin)-(amd64|arm64)(\.exe)?$/.test(f)).sort(),
    restic: files.filter((f) => /^restic-(windows|linux|darwin)-(amd64|arm64)(\.exe)?$/.test(f)).sort(),
  };
}

function resolveStorageRegion(cloudRepo) {
  const explicit = (E.AWS_DEFAULT_REGION || E.AWS_REGION || E.B2_REGION || '').trim();
  if (explicit) return explicit;
  const match = String(cloudRepo || '').match(/s3\.([a-z0-9-]+)\.backblazeb2\.com/i);
  return match ? match[1].toLowerCase() : '';
}

function buildDeviceRepo(cloudRepo, deviceId) {
  const base = String(cloudRepo || '').trim().replace(/\/+$/, '');
  if (!base) return '';
  if (base.startsWith('b2:')) {
    const colonCount = (base.match(/:/g) || []).length;
    return colonCount === 1 ? `${base}:${deviceId}` : `${base}/${deviceId}`;
  }
  return `${base}/${deviceId}`;
}

/**
 * Verify S3 / Backblaze B2 credentials and bucket access using AWS SigV4 ListObjectsV2.
 */
async function testCloudBucket() {
  const raw = String(E.CLOUD_REPO || '').trim().replace(/\/+$/, '');
  if (!raw) return { ok: false, message: 'Cloud storage endpoint is not configured on the server.' };
  const keyId = (E.AWS_ACCESS_KEY_ID || '').trim();
  const secret = (E.AWS_SECRET_ACCESS_KEY || '').trim();
  if (!keyId || !secret) {
    return { ok: false, message: 'Cloud storage credentials are missing on the server.' };
  }
  if (!raw.startsWith('s3:http')) {
    return { ok: false, message: 'Live bucket test supports S3-compatible URLs (s3:https://...).' };
  }
  const u = new URL(raw.slice(3));
  const segs = u.pathname.split('/').filter(Boolean);
  const bucket = segs[0] || '';
  if (!bucket) return { ok: false, message: 'No bucket name found in cloud storage configuration.' };

  const region = resolveStorageRegion(raw) || 'us-east-1';
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const canonicalUri = `/${bucket}`;
  const canonicalQuery = 'list-type=2&max-keys=1';
  const payloadHash = sha('');
  const canonicalHeaders = `host:${u.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `GET\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha(canonicalRequest)}`;
  const kDate = hmac(`AWS4${secret}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const res = await fetch(`${u.origin}${canonicalUri}?${canonicalQuery}`, {
    method: 'GET',
    headers: {
      'x-amz-date': amzDate,
      'x-amz-content-sha256': payloadHash,
      Authorization: authorization,
    },
    signal: AbortSignal.timeout(10000),
  });
  if (res.ok) {
    return {
      ok: true,
      endpoint: u.host,
      bucket,
      region,
      message: `Connected cleanly to ${bucket} (${u.host}, region ${region}).`,
    };
  }
  const body = await res.text();
  return {
    ok: false,
    endpoint: u.host,
    bucket,
    region,
    status: res.status,
    message: `Storage returned HTTP ${res.status}: ${body.slice(0, 180)}`,
  };
}

function presignStorageObject(method, objectKey, expires = 3600) {
  const raw = String(E.CLOUD_REPO || '').trim().replace(/\/+$/, '');
  if (!raw.startsWith('s3:http')) {
    throw new Error('Only S3-compatible cloud storage supported for direct upload');
  }
  const keyId = (E.AWS_ACCESS_KEY_ID || '').trim();
  const secret = (E.AWS_SECRET_ACCESS_KEY || '').trim();
  if (!keyId || !secret) throw new Error('Cloud storage credentials not configured on server');

  const u = new URL(raw.slice(3));
  const segs = u.pathname.split('/').filter(Boolean);
  const bucket = segs[0] || '';
  if (!bucket || !objectKey) throw new Error('Bucket and key required');

  const region = resolveStorageRegion(raw) || 'us-east-1';
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const canonicalUri = `/${bucket}/${encodeURIComponent(objectKey)}`;
  const payloadHash = 'UNSIGNED-PAYLOAD';
  const canonicalHeaders = `host:${u.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = `${method}\n${canonicalUri}\n\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha(canonicalRequest)}`;
  const kDate = hmac(`AWS4${secret}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
  const signedUrl = `${u.origin}${canonicalUri}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=${encodeURIComponent(keyId + '/' + scope)}&X-Amz-Date=${amzDate}&X-Amz-Expires=${expires}&X-Amz-SignedHeaders=${signedHeaders}&X-Amz-Signature=${signature}`;
  return { signedUrl, bucket, key: objectKey, region, expires };
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Accept-CH': 'Sec-CH-UA-Platform, Sec-CH-UA-Arch, Sec-CH-UA-Bitness',
};

const send = (res, code, obj) => {
  res.writeHead(code, { ...cors, 'Content-Type': 'application/json' });
  res.end(JSON.stringify(obj));
};

async function db(pathq, method = 'GET', body) {
  const r = await fetch(`${SB}/rest/v1/${pathq}`, {
    method,
    body: body ? JSON.stringify(body) : undefined,
    headers: {
      apikey: E.SUPABASE_SERVICE_KEY,
      Authorization: `Bearer ${E.SUPABASE_SERVICE_KEY}`,
      'Content-Type': 'application/json',
      Prefer: 'return=representation',
    },
  });
  if (!r.ok) throw new Error(await r.text());
  return r.json();
}

const log = (user_id, what) => db('audit', 'POST', { user_id, what });

const readBody = (req) =>
  new Promise((resolve) => {
    let s = '';
    req.on('data', (d) => {
      s += d;
      if (s.length > 1e5) req.destroy();
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(s) || {});
      } catch {
        resolve({});
      }
    });
  });

const binFile = (name) =>
  /^(vaultkeep|restic)-(windows|linux|darwin)-(amd64|arm64)(\.exe)?$/.test(name) &&
  fs.existsSync(path.join(DIST, name)) &&
  path.join(DIST, name);

const installScript = (url, code, forcedArch = '') => `#!/bin/sh
set -e
RAW_OS=$(uname -s)
OS=$(printf '%s' "$RAW_OS" | tr '[:upper:]' '[:lower:]')
case "$OS" in
  linux) OS=linux ;;
  darwin) OS=darwin ;;
  mingw*|msys*|cygwin*)
    echo "Windows detected ($RAW_OS). Download the Windows .exe installer from your VaultKeep dashboard instead." >&2
    exit 1
    ;;
  *)
    echo "Unsupported operating system: $RAW_OS" >&2
    exit 1
    ;;
esac

RAW_ARCH=$(uname -m)
ARCH="${forcedArch}"
if [ -z "$ARCH" ]; then
  case "$RAW_ARCH" in
    x86_64|amd64) ARCH=amd64 ;;
    arm64|aarch64) ARCH=arm64 ;;
    *)
      echo "Unsupported CPU architecture: $RAW_ARCH (supported: x86_64/amd64, arm64/aarch64)" >&2
      exit 1
      ;;
  esac
  if [ "$OS" = "darwin" ] && [ "$ARCH" = "amd64" ]; then
    if [ "$(sysctl -n hw.optional.arm64 2>/dev/null || echo 0)" = "1" ]; then
      ARCH=arm64
    fi
  fi
fi

echo "Detected platform: $OS-$ARCH (kernel=$RAW_OS, machine=$RAW_ARCH)"
D=/usr/local/lib/vaultkeep
mkdir -p "$D" /usr/local/bin /var/lib/vaultkeep
chmod 700 /var/lib/vaultkeep
for n in vaultkeep restic; do
  curl -fsSL "${url}/bin/$n-$OS-$ARCH" -o "$D/$n" || {
    echo "Failed to download $n-$OS-$ARCH from ${url}/bin/$n-$OS-$ARCH" >&2
    exit 1
  }
  chmod 755 "$D/$n"
done
ln -sf "$D/vaultkeep" /usr/local/bin/vaultkeep
if [ -e /dev/tty ]; then
  "$D/vaultkeep" enroll "${url}" "${code}" < /dev/tty
else
  "$D/vaultkeep" enroll "${url}" "${code}"
fi
if [ "$OS" = "darwin" ]; then
  P=/Library/LaunchDaemons/ng.vaultkeep.plist
  echo '<plist version="1.0"><dict><key>Label</key><string>ng.vaultkeep</string><key>ProgramArguments</key><array><string>/usr/local/lib/vaultkeep/vaultkeep</string><string>run</string></array><key>RunAtLoad</key><true/><key>KeepAlive</key><true/></dict></plist>' > "$P"
  launchctl load -w "$P"
else
  printf '[Service]\nExecStart=%s run\nRestart=always\n[Install]\nWantedBy=multi-user.target\n' "$D/vaultkeep" > /etc/systemd/system/vaultkeep.service
  systemctl daemon-reload
  systemctl enable --now vaultkeep
fi
echo "Protected. Recovery key saved in /var/lib/vaultkeep/config.json (Key)."
`;

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, cors);
    return res.end();
  }

  try {
    const url = new URL(req.url, 'http://localhost');
    const p = url.pathname;
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';

    // Stream encrypted bytes through the API so browsers do not need cross-origin
    // PUT permission on the user's S3/B2 bucket.
    const storageUpload = p === '/api/storage/upload' && req.method === 'POST';
    const storageDownload = p === '/api/storage/download' && req.method === 'GET';
    if (storageUpload || storageDownload) {
      if (!token) {
        if (storageUpload) req.resume();
        return send(res, 401, { error: 'Please sign in to continue.' });
      }
      const authRes = await fetch(`${SB}/auth/v1/user`, {
        headers: { apikey: E.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
      });
      if (!authRes.ok) {
        if (storageUpload) req.resume();
        return send(res, 401, { error: 'Your session expired. Please sign in again.' });
      }
      const u = await authRes.json();
      const deviceId = url.searchParams.get('device') || '';
      const objectKey = url.searchParams.get('key') || '';
      if (!isUuid(deviceId) || !objectKey.startsWith(`${deviceId}/`)) {
        if (storageUpload) req.resume();
        return send(res, 400, { error: 'Invalid device or object key.' });
      }
      const [d] = await db(`devices?id=eq.${q(deviceId)}`);
      if (!d) {
        if (storageUpload) req.resume();
        return send(res, 404, { error: 'Device not found.' });
      }
      if (d.user_id !== u.id) {
        if (storageUpload) req.resume();
        return send(res, 403, { error: 'Forbidden' });
      }
      try {
        const { signedUrl } = presignStorageObject(storageUpload ? 'PUT' : 'GET', objectKey);
        const storageRes = storageUpload
          ? await fetch(signedUrl, {
              method: 'PUT',
              headers: {
                'Content-Type': String(url.searchParams.get('contentType') || 'application/octet-stream').slice(0, 255),
                ...(req.headers['content-length'] ? { 'Content-Length': req.headers['content-length'] } : {}),
              },
              body: req,
              duplex: 'half',
            })
          : await fetch(signedUrl);
        if (!storageRes.ok) {
          const storageError = (await storageRes.text()).slice(0, 300);
          console.error(`Cloud ${storageUpload ? 'upload' : 'download'} failed (${storageRes.status}): ${storageError}`);
          return send(res, 502, { error: `Cloud storage ${storageUpload ? 'upload' : 'download'} failed (HTTP ${storageRes.status}).` });
        }
        if (storageUpload) return send(res, 200, { ok: true });
        res.writeHead(200, {
          ...cors,
          'Content-Type': 'application/octet-stream',
          ...(storageRes.headers.get('content-length') ? { 'Content-Length': storageRes.headers.get('content-length') } : {}),
        });
        if (!storageRes.body) return res.end();
        return Readable.fromWeb(storageRes.body).pipe(res);
      } catch (err) {
        console.error(`Cloud ${storageUpload ? 'upload' : 'download'} proxy failed:`, err);
        return send(res, 502, { error: `Could not ${storageUpload ? 'upload' : 'download'} from cloud storage. Check the server connection and storage configuration.` });
      }
    }

    const b = req.method === 'POST' ? await readBody(req) : {};
    const host = req.headers.host;
    const base = E.PUBLIC_URL || `http://${/^[\w.:-]+$/.test(host || '') ? host : 'localhost:3001'}`;

    if (p === '/health') return send(res, 200, { ok: true });
    if (p === '/config') return send(res, 200, { url: SB, key: E.SUPABASE_ANON_KEY });
    if (p === '/binaries' || p === '/api/binaries') {
      return send(res, 200, {
        ...listDistBinaries(),
        detected: detectRequestPlatform(req, url.searchParams),
      });
    }

    if (p.startsWith('/bin/')) {
      const f = binFile(p.slice(5));
      if (!f) return send(res, 404, { error: 'Installer file not found' });
      res.writeHead(200, cors);
      return fs.createReadStream(f).pipe(res);
    }

    if (p === '/version') {
      const f = binFile(url.searchParams.get('f') || '');
      return send(res, 200, { sha: f ? sha(fs.readFileSync(f)) : '' });
    }

    if (p === '/download' || p === '/install.sh') {
      const code = url.searchParams.get('code') || '';
      if (!/^VK-[0-9A-F]{4}-[0-9A-F]{4}$/.test(code)) return send(res, 400, { error: 'Invalid code' });
      const detected = detectRequestPlatform(req, url.searchParams);

      if (p === '/install.sh') {
        res.writeHead(200, { ...cors, 'Content-Type': 'text/plain; charset=utf-8' });
        return res.end(installScript(base, code, detected.explicitArch));
      }

      const requestedArch = detected.arch === 'arm64' ? 'arm64' : 'amd64';
      const preferredName = `vaultkeep-windows-${requestedArch}.exe`;
      const f = binFile(preferredName) || binFile('vaultkeep-windows-amd64.exe');
      if (!f) {
        return send(res, 404, {
          error: 'The installer for this platform is not available right now. Please contact your administrator.',
        });
      }
      const resolvedArch = path.basename(f).includes('-arm64') ? 'arm64' : 'amd64';
      res.writeHead(200, {
        ...cors,
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="VaultKeepSetup_${code}_${resolvedArch}.exe"`,
      });
      return res.end(Buffer.concat([fs.readFileSync(f), Buffer.from('VKCFG::' + JSON.stringify({ url: base, code }))]));
    }

    if (p === '/api/agent/enroll') {
      const code = String(b.code || '').trim().toUpperCase();
      if (!/^VK-[0-9A-F]{4}-[0-9A-F]{4}$/.test(code)) {
        return send(res, 400, { error: 'Invalid enrollment code format' });
      }

      const [k] = await db(`codes?code=eq.${q(code)}&used=eq.false&expires=gt.${now()}`, 'PATCH', { used: true });
      if (!k) return send(res, 400, { error: 'Code expired or already used' });

      const old = k.source ? (await db(`devices?id=eq.${k.source}`))[0] : null;
      const osLabel = b.arch ? `${String(b.os || 'unknown')}/${String(b.arch)}` : String(b.os || 'unknown');
      const [d] = await db('devices', 'POST', {
        user_id: k.user_id,
        name: String(b.hostname || 'Endpoint').slice(0, 128),
        os: osLabel.slice(0, 32),
        folder: old?.folder || '',
      });
      const repo = old ? old.repo : buildDeviceRepo(E.CLOUD_REPO, d.id);
      await db(`devices?id=eq.${d.id}`, 'PATCH', { repo });

      const last = old
        ? (await db(`runs?device_id=eq.${old.id}&kind=eq.backup&ok=is.true&order=id.desc&limit=1`))[0]?.snapshot
        : '';
      if (last) await db('commands', 'POST', { device_id: d.id, kind: 'restore', snapshot: last });

      const t = crypto.randomBytes(24).toString('hex');
      await db('secrets', 'POST', { device_id: d.id, token_hash: sha(t) });
      await log(k.user_id, `${old ? 'recovery enrolled' : 'enrolled'} ${b.hostname}`);

      return send(res, 200, {
        token: t,
        cloud: repo,
        last: last || '',
        recover: !!old,
        awsId: (E.AWS_ACCESS_KEY_ID || '').trim(),
        awsKey: (E.AWS_SECRET_ACCESS_KEY || '').trim(),
        awsRegion: resolveStorageRegion(repo || E.CLOUD_REPO),
      });
    }

    if (p.startsWith('/api/agent/')) {
      if (!token) return send(res, 401, { error: 'Device unauthorized' });
      const [s] = await db(`secrets?token_hash=eq.${sha(token)}`);
      const [d] = s ? await db(`devices?id=eq.${s.device_id}`) : [];
      if (!d || d.suspended) return send(res, 401, { error: 'Device unauthorized' });

      if (p === '/api/agent/ping') {
        const folder = d.folder || String(b.folder || '');
        await db(`devices?id=eq.${d.id}`, 'PATCH', { seen: now(), folder });
        const [cmd] = b.busy ? [] : await db(`commands?device_id=eq.${d.id}&order=id&limit=1`);
        if (cmd) await db(`commands?id=eq.${cmd.id}`, 'DELETE');
        return send(res, 200, {
          folder,
          local: d.local,
          intervalHours: typeof d.interval_hours === 'number' ? d.interval_hours : 24,
          cmd: cmd || null,
        });
      }

      if (p === '/api/agent/browse') {
        const entry = pendingBrowse.get(String(b.reqId || ''));
        if (entry) {
          clearTimeout(entry.timer);
          pendingBrowse.delete(String(b.reqId || ''));
          entry.resolve({
            path: String(b.path || ''),
            parent: String(b.parent || ''),
            quick: String(b.quick || ''),
            dirs: Array.isArray(b.dirs) ? b.dirs : [],
            error: b.error ? String(b.error) : '',
          });
        }
        return send(res, 200, { ok: true });
      }

      if (p === '/api/agent/report') {
        if (!['backup', 'verify', 'restore', 'restart'].includes(b.kind)) {
          return send(res, 400, { error: 'Invalid run kind' });
        }
        await db('runs', 'POST', {
          device_id: d.id,
          kind: b.kind,
          ok: !!b.ok,
          snapshot: String(b.snapshot || ''),
          ms: Math.max(0, Math.round(Number(b.ms) || 0)),
          detail: String(b.detail || ''),
        });
        await log(d.user_id, `${d.name}: ${b.kind} ${b.ok ? 'verified' : 'failed'}`);
        return send(res, 200, {});
      }

      return send(res, 404, { error: 'Unknown agent endpoint' });
    }

    if (!token) return send(res, 401, { error: 'Please sign in to continue.' });
    const authRes = await fetch(`${SB}/auth/v1/user`, {
      headers: { apikey: E.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    });
    if (!authRes.ok) return send(res, 401, { error: 'Your session expired. Please sign in again.' });
    const u = await authRes.json();

    if (p === '/api/profile') {
      const org = String(b.org || '').trim().slice(0, 120) || 'SME Workspace';
      await db(`profiles?id=eq.${u.id}`, 'PATCH', { org });
      await log(u.id, `updated workspace name to ${org}`);
      return send(res, 200, { org });
    }

    if (p === '/api/storage/test') {
      const result = await testCloudBucket();
      return send(res, 200, result);
    }

    if (p === '/api/storage/presign') {
      const raw = String(E.CLOUD_REPO || '').trim().replace(/\/+$/, '');
      if (!raw.startsWith('s3:http')) {
        return send(res, 400, { error: 'Only S3-compatible cloud storage supported for direct upload' });
      }
      const keyId = (E.AWS_ACCESS_KEY_ID || '').trim();
      const secret = (E.AWS_SECRET_ACCESS_KEY || '').trim();
      if (!keyId || !secret) {
        return send(res, 400, { error: 'Cloud storage credentials not configured on server' });
      }
      const u = new URL(raw.slice(3));
      const segs = u.pathname.split('/').filter(Boolean);
      const bucket = segs[0] || '';
      const objectKey = String(b.key || '').trim();
      if (!bucket || !objectKey) {
        return send(res, 400, { error: 'Bucket and key required' });
      }
      const contentType = String(b.contentType || 'application/octet-stream');
      const expires = Math.min(Math.max(Number(b.expires || 3600), 60), 86400);

      const region = resolveStorageRegion(raw) || 'us-east-1';
      const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
      const dateStamp = amzDate.slice(0, 8);
      const canonicalUri = `/${bucket}/${encodeURIComponent(objectKey)}`;
      const canonicalQuery = '';
      const payloadHash = 'UNSIGNED-PAYLOAD';
      const canonicalHeaders = `host:${u.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
      const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
      const canonicalRequest = `PUT\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
      const scope = `${dateStamp}/${region}/s3/aws4_request`;
      const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha(canonicalRequest)}`;
      const kDate = hmac(`AWS4${secret}`, dateStamp);
      const kRegion = hmac(kDate, region);
      const kService = hmac(kRegion, 's3');
      const kSigning = hmac(kService, 'aws4_request');
      const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');
      const authorization = `AWS4-HMAC-SHA256 Credential=${keyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

      const signedUrl = `${u.origin}${canonicalUri}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=${encodeURIComponent(keyId + '/' + scope)}&X-Amz-Date=${amzDate}&X-Amz-Expires=${expires}&X-Amz-SignedHeaders=${signedHeaders}&X-Amz-Signature=${signature}`;

      return send(res, 200, { signedUrl, bucket, key: objectKey, region, expires });
    }

    if (p === '/api/storage/presign-get') {
      const raw = String(E.CLOUD_REPO || '').trim().replace(/\/+$/, '');
      if (!raw.startsWith('s3:http')) {
        return send(res, 400, { error: 'Only S3-compatible cloud storage supported for direct download' });
      }
      const keyId = (E.AWS_ACCESS_KEY_ID || '').trim();
      const secret = (E.AWS_SECRET_ACCESS_KEY || '').trim();
      if (!keyId || !secret) {
        return send(res, 400, { error: 'Cloud storage credentials not configured on server' });
      }
      const u = new URL(raw.slice(3));
      const segs = u.pathname.split('/').filter(Boolean);
      const bucket = segs[0] || '';
      const objectKey = String(b.key || '').trim();
      if (!bucket || !objectKey) {
        return send(res, 400, { error: 'Bucket and key required' });
      }
      const expires = Math.min(Math.max(Number(b.expires || 3600), 60), 86400);

      const region = resolveStorageRegion(raw) || 'us-east-1';
      const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
      const dateStamp = amzDate.slice(0, 8);
      const canonicalUri = `/${bucket}/${encodeURIComponent(objectKey)}`;
      const canonicalQuery = '';
      const payloadHash = 'UNSIGNED-PAYLOAD';
      const canonicalHeaders = `host:${u.host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
      const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
      const canonicalRequest = `GET\n${canonicalUri}\n${canonicalQuery}\n${canonicalHeaders}\n${signedHeaders}\n${payloadHash}`;
      const scope = `${dateStamp}/${region}/s3/aws4_request`;
      const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${sha(canonicalRequest)}`;
      const kDate = hmac(`AWS4${secret}`, dateStamp);
      const kRegion = hmac(kDate, region);
      const kService = hmac(kRegion, 's3');
      const kSigning = hmac(kService, 'aws4_request');
      const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

      const signedUrl = `${u.origin}${canonicalUri}?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=${encodeURIComponent(keyId + '/' + scope)}&X-Amz-Date=${amzDate}&X-Amz-Expires=${expires}&X-Amz-SignedHeaders=${signedHeaders}&X-Amz-Signature=${signature}`;

      return send(res, 200, { signedUrl, bucket, key: objectKey, region, expires });
    }

    if (b.device !== undefined && b.device !== null && !isUuid(b.device)) {
      return send(res, 400, { error: 'Invalid device ID' });
    }
    const [d] = b.device ? await db(`devices?id=eq.${q(b.device)}`) : [];

    if (p === '/api/suspend') {
      const [me] = await db(`profiles?id=eq.${u.id}`);
      if (!me?.admin || !d) return send(res, 403, { error: 'Admin access required' });
      await db(`devices?id=eq.${d.id}`, 'PATCH', { suspended: !d.suspended });
      await log(u.id, `suspended=${!d.suspended} on ${d.name}`);
      return send(res, 200, {});
    }

    if (b.device && d?.user_id !== u.id) return send(res, 403, { error: 'Forbidden' });

    if (p === '/api/code') {
      const hex = () => crypto.randomBytes(2).toString('hex').toUpperCase();
      let code = '';
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const candidate = `VK-${hex()}-${hex()}`;
        try {
          await db('codes', 'POST', {
            code: candidate,
            user_id: u.id,
            source: d?.id || null,
            expires: new Date(Date.now() + 18e5).toISOString(),
          });
          code = candidate;
          break;
        } catch (err) {
          if (attempt === 2 || !String(err.message || '').includes('duplicate')) throw err;
        }
      }
      await log(u.id, d ? `recovery code for ${d.name}` : 'enrollment code generated');
      return send(res, 200, { code, base });
    }

    if (p === '/api/device/create') {
      const name = String(b.name || '').trim().slice(0, 128);
      if (!name) return send(res, 400, { error: 'Device name required' });
      const [d] = await db('devices', 'POST', {
        user_id: u.id,
        name,
        os: 'browser',
        folder: '',
        local: '',
        repo: '',
      });
      await log(u.id, `self-enrolled device ${name}`);
      return send(res, 200, { device: d });
    }

    if (!d) return send(res, 404, { error: 'Device not found' });

    if (p === '/api/device/delete') {
      await db(`codes?source=eq.${d.id}`, 'PATCH', { source: null });
      await db(`devices?id=eq.${d.id}`, 'DELETE');
      await log(u.id, `removed device ${d.name || d.id}`);
      return send(res, 200, { deleted: true });
    }

    if (p === '/api/browse') {
      const online = Date.now() - new Date(d.seen).getTime() < 90 * 1000;
      if (!online || d.suspended) {
        return send(res, 409, {
          error: d.suspended
            ? 'This device is suspended.'
            : 'This computer is currently offline. Start the VaultKeep background service on the machine to browse folders.',
        });
      }
      const reqId = crypto.randomUUID();
      const resultPromise = new Promise((resolve) => {
        const timer = setTimeout(() => {
          pendingBrowse.delete(reqId);
          resolve({ error: 'The device did not respond in time. Make sure the VaultKeep agent is running.' });
        }, 10000);
        pendingBrowse.set(reqId, { resolve, timer });
      });
      await db('commands', 'POST', {
        device_id: d.id,
        kind: 'browse',
        snapshot: JSON.stringify({ reqId, path: String(b.path || '') }),
      });
      const result = await resultPromise;
      return send(res, result.error && !result.dirs?.length ? 504 : 200, result);
    }

    if (p === '/api/settings') {
      const rawInterval = Number(b.intervalHours);
      const intervalHours = Number.isFinite(rawInterval) ? Math.max(0, Math.min(720, Math.round(rawInterval))) : 24;
      const patch = {
        folder: String(b.folder || '').trim(),
        local: String(b.local || '').trim(),
        interval_hours: intervalHours,
      };
      try {
        await db(`devices?id=eq.${d.id}`, 'PATCH', patch);
      } catch (err) {
        if (String(err.message || '').includes('interval_hours')) {
          await db(`devices?id=eq.${d.id}`, 'PATCH', {
            folder: patch.folder,
            local: patch.local,
          });
          await log(u.id, `settings on ${d.name}`);
          return send(res, 200, { intervalColumnMissing: true });
        }
        throw err;
      }
      await log(u.id, `settings on ${d.name} (interval=${intervalHours}h)`);
      return send(res, 200, {});
    }

    if (p === '/api/quick-backup') {
      const snap = String(b.snapshot || '').trim();
      const key = String(b.key || '').trim();
      const files = Array.isArray(b.files) ? b.files : [];
      if (!snap || !key || files.length === 0) {
        return send(res, 400, { error: 'snapshot, key, and files[] required' });
      }
      // Store file metadata in detail as JSON
      const detailJson = JSON.stringify({ key, files });
      await db('runs', 'POST', {
        device_id: d.id,
        kind: 'backup',
        ok: true,
        snapshot: snap,
        ms: 0,
        detail: detailJson,
      });
      await log(u.id, `quick backup ${snap} (${files.length} files) on ${d.name}`);
      return send(res, 200, { ok: true });
    }

    if (p === '/api/quick-restore') {
      const snap = String(b.snapshot || '').trim();
      if (!snap) {
        return send(res, 400, { error: 'snapshot required' });
      }
      const [run] = await db(
        `runs?device_id=eq.${d.id}&snapshot=eq.${q(snap)}&order=id.desc&limit=1`
      );
      if (!run) {
        return send(res, 404, { error: 'Snapshot not found' });
      }
      // Parse the detail JSON to get files and key
      let metadata = { key: '', files: [] };
      try {
        metadata = JSON.parse(run.detail || '{}');
      } catch {
        // Fallback if detail is not JSON
      }
      return send(res, 200, { run: { ...run, key: metadata.key, files: metadata.files } });
    }

    if (p === '/api/command' && ['backup', 'verify', 'restore', 'restart'].includes(b.kind)) {
      const online = Date.now() - new Date(d.seen).getTime() < 3 * 60 * 1000;
      let snapshot = String(b.snapshot || '').trim();
      if (!snapshot && (b.kind === 'verify' || b.kind === 'restore')) {
        const [latest] = await db(
          `runs?device_id=eq.${d.id}&kind=eq.backup&ok=is.true&order=id.desc&limit=1`
        );
        snapshot = latest?.snapshot || '';
      }
      const [inserted] = await db('commands', 'POST', {
        device_id: d.id,
        kind: b.kind,
        snapshot,
      });
      await log(u.id, `${b.kind} queued on ${d.name}`);
      return send(res, 200, { queued: true, online, commandId: inserted?.id || null });
    }

    return send(res, 400, { error: 'Unsupported operation' });
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: 'Something went wrong on the server. Please try again.' });
  }
});

server.listen(E.PORT || 3001, () => {
  const cloudConfigured = Boolean((E.CLOUD_REPO || '').trim());
  const region = resolveStorageRegion(E.CLOUD_REPO);
  const b2Detected = /backblazeb2\.com|^b2:/i.test(E.CLOUD_REPO || '');
  console.log(`VaultKeep ESM API running on :${E.PORT || 3001}`);
  if (cloudConfigured) {
    const mode = b2Detected ? 'Backblaze B2' : 'S3-compatible';
    console.log(
      `Cloud storage: ${mode}${region ? ` (region=${region})` : ''} | credentials=${
        E.AWS_ACCESS_KEY_ID && E.AWS_SECRET_ACCESS_KEY ? 'configured' : 'MISSING'
      }`
    );
  } else {
    console.log('Cloud storage: not configured (local backup only)');
  }
});
