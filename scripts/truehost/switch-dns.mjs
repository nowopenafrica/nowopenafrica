// node scripts/truehost/switch-dns.mjs <status|ttl|to-truehost|to-vercel> [--confirm]
//
// The switch between Vercel (normal) and the Truehost backup copy. The DNS
// zone for nowopenafrica.com is hosted in the same Truehost cPanel account
// (nameservers ns*.cloudoon.*), so this edits it with cPanel's own `uapi`
// over SSH (host alias nowopen-truehost, key auth). Nothing else is needed.
//
// EVERY mode except `status` changes live DNS and does nothing without
// --confirm. Run it only on the founder's word.
//
//   status       print the bare-domain and www records (read only)
//   ttl          lower both TTLs to 300 s, destinations unchanged. Do this
//                ahead of time: with the original 14400 s TTL a switch takes
//                up to 4 hours to reach everyone.
//   to-truehost  bare A → Truehost, www CNAME → bare domain, and serve the
//                backup copy from public_html (the old Laravel app there is
//                moved aside once, to ~/public_html.laravel-original).
//   to-vercel    restore the Vercel records exactly as they were on
//                2026-11-29. public_html is left as is (no traffic reaches it).
//
// Vercel keeps the domain configured while DNS points elsewhere, so switching
// back needs no change on Vercel.

import { spawnSync } from 'node:child_process';

const HOST = process.env.NOWOPEN_TRUEHOST_SSH || 'nowopen-truehost';
const ZONE = 'nowopenafrica.com';
const TRUEHOST_IP = '102.212.247.51';
// The production records as found on 2026-11-29 (cPanel zone editor).
const VERCEL = { apex: '216.198.79.1', www: 'd64140687d78bf3f.vercel-dns-017.com.' };
const FAST_TTL = 300;

const [mode, ...flags] = process.argv.slice(2);
const confirm = flags.includes('--confirm');

function ssh(command) {
  const r = spawnSync('ssh', ['-o', 'BatchMode=yes', HOST, command], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ssh failed: ${(r.stderr || '').split('\n').filter((l) => l && !/post-quantum|store now|upgraded|^\*\*/i.test(l)).join(' ')}`);
  return r.stdout;
}

const b64 = (s) => Buffer.from(s, 'base64').toString('utf8');
const shq = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

function readZone() {
  const out = JSON.parse(ssh(`uapi --output=json DNS parse_zone zone=${ZONE}`));
  const rows = out.result.data;
  const soa = rows.find((r) => r.record_type === 'SOA');
  const serial = b64(soa.data_b64[2]);
  const find = (name, type) => rows.find((r) => r.type === 'record' && r.record_type === type && b64(r.dname_b64) === name);
  const apex = find(`${ZONE}.`, 'A');
  const www = find('www', 'CNAME');
  if (!apex || !www) throw new Error('could not find the bare A record and the www CNAME');
  return {
    serial,
    apex: { line: apex.line_index, data: b64(apex.data_b64[0]), ttl: apex.ttl },
    www: { line: www.line_index, data: b64(www.data_b64[0]), ttl: www.ttl },
  };
}

function edit(zone, changes) {
  const edits = changes.map((c) => `edit=${shq(JSON.stringify(c))}`).join(' ');
  const out = JSON.parse(ssh(`uapi --output=json DNS mass_edit_zone zone=${ZONE} serial=${zone.serial} ${edits}`));
  if (out.result.status !== 1) throw new Error(`mass_edit_zone refused: ${JSON.stringify(out.result.errors)}`);
}

function show(label, z) {
  const where = z.apex.data === TRUEHOST_IP ? 'TRUEHOST' : z.apex.data === VERCEL.apex ? 'VERCEL' : 'OTHER';
  process.stdout.write(`${label}: ${where}\n  ${ZONE}  A      ${z.apex.data}  ttl ${z.apex.ttl}\n  www     CNAME  ${z.www.data}  ttl ${z.www.ttl}\n`);
}

const zone = readZone();
show('now', zone);
if (!mode || mode === 'status') process.exit(0);
if (!['ttl', 'to-truehost', 'to-vercel'].includes(mode)) {
  process.stderr.write('mode must be status, ttl, to-truehost or to-vercel\n');
  process.exit(2);
}
if (!confirm) {
  process.stdout.write(`\n"${mode}" changes live DNS. Nothing was changed. Re-run with --confirm on the founder's word.\n`);
  process.exit(0);
}

const apex = (data, ttl) => ({ line_index: zone.apex.line, dname: `${ZONE}.`, ttl, record_type: 'A', data: [data] });
const www = (data, ttl) => ({ line_index: zone.www.line, dname: 'www', ttl, record_type: 'CNAME', data: [data] });

if (mode === 'ttl') {
  edit(zone, [apex(zone.apex.data, FAST_TTL), www(zone.www.data, FAST_TTL)]);
} else if (mode === 'to-truehost') {
  // Serve the backup copy for www/bare first, then move DNS.
  process.stdout.write(ssh(`set -e; cd ~
if [ -d public_html ] && [ ! -L public_html ]; then mv public_html public_html.laravel-original; fi
ln -sfn backup.nowopenafrica.com public_html.next && mv -Tf public_html.next public_html
echo "public_html -> $(readlink public_html)"`));
  edit(zone, [apex(TRUEHOST_IP, FAST_TTL), www(`${ZONE}.`, FAST_TTL)]);
} else if (mode === 'to-vercel') {
  edit(zone, [apex(VERCEL.apex, FAST_TTL), www(VERCEL.www, FAST_TTL)]);
}
show('after', readZone());
