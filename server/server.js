import 'dotenv/config';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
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
const q = encodeURIComponent;
const now = () => new Date().toISOString();

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

const installScript = (url, code) => `#!/bin/sh
set -e
OS=$(uname -s | tr A-Z a-z); ARCH=$(uname -m); case $ARCH in x86_64) ARCH=amd64;; *) ARCH=arm64;; esac
D=/usr/local/lib/vaultkeep; mkdir -p $D /usr/local/bin /var/lib/vaultkeep; chmod 700 /var/lib/vaultkeep
for n in vaultkeep restic; do curl -fsSL ${url}/bin/$n-$OS-$ARCH -o $D/$n; chmod 755 $D/$n; done
ln -sf $D/vaultkeep /usr/local/bin/vaultkeep
$D/vaultkeep enroll ${url} ${code} < /dev/tty
if [ $OS = darwin ]; then
P=/Library/LaunchDaemons/ng.vaultkeep.plist
echo '<plist version="1.0"><dict><key>Label</key><string>ng.vaultkeep</string><key>ProgramArguments</key><array><string>/usr/local/lib/vaultkeep/vaultkeep</string><string>run</string></array><key>RunAtLoad</key><true/><key>KeepAlive</key><true/></dict></plist>' > $P
launchctl load -w $P
else
printf '[Service]\nExecStart=%s run\nRestart=always\n[Install]\nWantedBy=multi-user.target\n' $D/vaultkeep > /etc/systemd/system/vaultkeep.service
systemctl daemon-reload; systemctl enable --now vaultkeep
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
    const b = req.method === 'POST' ? await readBody(req) : {};
    const token = (req.headers.authorization || '').slice(7);
    const host = req.headers.host;
    const base = E.PUBLIC_URL || `http://${/^[\w.:-]+$/.test(host || '') ? host : 'localhost:3001'}`;

    if (p === '/health') return send(res, 200, { ok: true });
    if (p === '/config') return send(res, 200, { url: SB, key: E.SUPABASE_ANON_KEY });

    if (p.startsWith('/bin/')) {
      const f = binFile(p.slice(5));
      if (!f) return send(res, 404, { error: 'Binary not found' });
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
      if (p === '/install.sh') {
        res.writeHead(200, { ...cors, 'Content-Type': 'text/plain' });
        return res.end(installScript(base, code));
      }
      const f = binFile('vaultkeep-windows-amd64.exe');
      if (!f) return send(res, 404, { error: 'Run build.sh first' });
      res.writeHead(200, {
        ...cors,
        'Content-Disposition': `attachment; filename="VaultKeepSetup_${code}.exe"`,
      });
      return res.end(Buffer.concat([fs.readFileSync(f), Buffer.from('VKCFG::' + JSON.stringify({ url: base, code }))]));
    }

    if (p === '/api/agent/enroll') {
      const [k] = await db(`codes?code=eq.${q(b.code)}&used=eq.false&expires=gt.${now()}`, 'PATCH', { used: true });
      if (!k) return send(res, 400, { error: 'Code expired or already used' });

      const old = k.source ? (await db(`devices?id=eq.${k.source}`))[0] : null;
      const [d] = await db('devices', 'POST', {
        user_id: k.user_id,
        name: b.hostname,
        os: b.os,
        folder: old?.folder || '',
      });
      const repo = old ? old.repo : E.CLOUD_REPO ? `${E.CLOUD_REPO}/${d.id}` : '';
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
        awsId: E.AWS_ACCESS_KEY_ID || '',
        awsKey: E.AWS_SECRET_ACCESS_KEY || '',
      });
    }

    if (p.startsWith('/api/agent/')) {
      const [s] = await db(`secrets?token_hash=eq.${sha(token)}`);
      const [d] = s ? await db(`devices?id=eq.${s.device_id}`) : [];
      if (!d || d.suspended) return send(res, 401, { error: 'Device unauthorized' });

      if (p === '/api/agent/ping') {
        const folder = d.folder || String(b.folder || '');
        await db(`devices?id=eq.${d.id}`, 'PATCH', { seen: now(), folder });
        const [cmd] = b.busy ? [] : await db(`commands?device_id=eq.${d.id}&order=id&limit=1`);
        if (cmd) await db(`commands?id=eq.${cmd.id}`, 'DELETE');
        return send(res, 200, { folder, local: d.local, cmd: cmd || null });
      }

      await db('runs', 'POST', {
        device_id: d.id,
        kind: b.kind,
        ok: !!b.ok,
        snapshot: b.snapshot,
        ms: b.ms,
        detail: b.detail,
      });
      await log(d.user_id, `${d.name}: ${b.kind} ${b.ok ? 'verified' : 'failed'}`);
      return send(res, 200, {});
    }

    const authRes = await fetch(`${SB}/auth/v1/user`, {
      headers: { apikey: E.SUPABASE_ANON_KEY, Authorization: `Bearer ${token}` },
    });
    if (!authRes.ok) return send(res, 401, { error: 'Unauthorized' });
    const u = await authRes.json();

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
      const code = `VK-${hex()}-${hex()}`;
      await db('codes', 'POST', {
        code,
        user_id: u.id,
        source: d?.id || null,
        expires: new Date(Date.now() + 18e5).toISOString(),
      });
      await log(u.id, d ? `recovery code for ${d.name}` : 'enrollment code generated');
      return send(res, 200, { code, base });
    }

    if (!d) return send(res, 404, { error: 'Device not found' });

    if (p === '/api/settings') {
      await db(`devices?id=eq.${d.id}`, 'PATCH', {
        folder: String(b.folder || ''),
        local: String(b.local || ''),
      });
    } else if (p === '/api/command' && ['backup', 'verify', 'restore'].includes(b.kind)) {
      await db('commands', 'POST', {
        device_id: d.id,
        kind: b.kind,
        snapshot: String(b.snapshot || ''),
      });
    }

    await log(u.id, `${b.kind || 'settings'} on ${d.name}`);
    return send(res, 200, {});
  } catch (err) {
    console.error(err);
    return send(res, 500, { error: 'Server error' });
  }
});

server.listen(E.PORT || 3001, () => {
  console.log(`VaultKeep ESM API running on :${E.PORT || 3001}`);
});
