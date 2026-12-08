import 'dotenv/config';

const args = Object.fromEntries(
  process.argv.slice(2).flatMap((arg, index, items) =>
    arg.startsWith('--') ? [[arg.slice(2), items[index + 1]]] : []
  )
);

const url = process.env.SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_KEY;
const adminEmail = args.email || process.env.ADMIN_EMAIL;
const adminPassword = args.password || process.env.ADMIN_PASSWORD;
const adminOrg = args.org || process.env.ADMIN_ORG || 'VaultKeep Administration';

if (!url || !serviceKey) {
  throw new Error('SUPABASE_URL and SUPABASE_SERVICE_KEY are required');
}
if (!adminEmail || !adminPassword) {
  throw new Error('Set ADMIN_EMAIL and ADMIN_PASSWORD, or pass --email and --password');
}

if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail)) {
  throw new Error('ADMIN_EMAIL must be a valid email address');
}
if (adminPassword.length < 6) {
  throw new Error('ADMIN_PASSWORD must be at least 6 characters');
}

const headers = {
  apikey: serviceKey,
  Authorization: `Bearer ${serviceKey}`,
  'Content-Type': 'application/json',
};

async function request(path, options = {}) {
  const response = await fetch(`${url}${path}`, { ...options, headers: { ...headers, ...options.headers } });
  const text = await response.text();
  let body = {};
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = { message: text };
    }
  }
  if (!response.ok) {
    throw new Error(body.msg || body.message || body.error_description || `Request failed (${response.status})`);
  }
  return body;
}

async function findUser(emailAddress) {
  for (let page = 1; page <= 100; page += 1) {
    const result = await request(`/auth/v1/admin/users?page=${page}&per_page=1000`);
    const user = (result.users || []).find((candidate) => candidate.email?.toLowerCase() === emailAddress.toLowerCase());
    if (user) return user;
    if (!result.users || result.users.length < 1000) return null;
  }
  throw new Error('Could not complete the Supabase user search');
}

const existing = await findUser(adminEmail);
let user = existing;

if (!existing) {
  user = await request('/auth/v1/admin/users', {
    method: 'POST',
    body: JSON.stringify({
      email: adminEmail,
      password: adminPassword,
      email_confirm: true,
      user_metadata: { org: adminOrg },
    }),
  });
  console.log(`Created admin auth user: ${adminEmail}`);
} else {
  console.log(`Found existing auth user: ${adminEmail}`);
}

await request(`/rest/v1/profiles?on_conflict=id`, {
  method: 'POST',
  headers: { Prefer: 'resolution=merge-duplicates,return=representation' },
  body: JSON.stringify({ id: user.id, org: adminOrg, admin: true }),
});
console.log(`Admin profile enabled for ${adminEmail}`);
