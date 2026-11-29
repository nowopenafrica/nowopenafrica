// npm run truehost:deploy — uploads dist-truehost/ to the Truehost backup host.
//
// Uses the SSH host alias `nowopen-truehost` (~/.ssh/config: das126,
// port 1624, key ~/.ssh/nowopen_truehost, pinned host key). No password.
//
// Each upload lands in ~/nowopen-backup-releases/<stamp>/ and the docroot
// (~/backup.nowopenafrica.com) is a symlink switched only after the upload
// is complete, so a half-finished upload is never served. The last three
// releases are kept for rollback.
//
// Never touches ~/public_html (the old Laravel app lives there).

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const HOST = process.env.NOWOPEN_TRUEHOST_SSH || 'nowopen-truehost';
const DOCROOT = 'backup.nowopenafrica.com';
const RELEASES = 'nowopen-backup-releases';
const KEEP = 3;

if (!existsSync('dist-truehost/release.json')) {
  process.stderr.write('dist-truehost/ is missing: run npm run truehost:build first\n');
  process.exit(1);
}
const release = JSON.parse(readFileSync('dist-truehost/release.json', 'utf8'));
const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';

const remote = `set -e
cd ~
mkdir -p ${RELEASES}/${stamp}
tar -xzf - -C ${RELEASES}/${stamp}
NEW=${RELEASES}/${stamp}
# Carry cPanel's own files forward (PHP log settings, ACME .well-known) and
# keep its generated block at the top of .htaccess, as cPanel expects.
if [ -e ${DOCROOT} ]; then
  for f in .user.ini php.ini; do [ -f ${DOCROOT}/$f ] && cp ${DOCROOT}/$f $NEW/; done
  [ -d ${DOCROOT}/.well-known ] && cp -r ${DOCROOT}/.well-known $NEW/
  block=$(sed -n '/# BEGIN cPanel-generated/,/# END cPanel-generated/p' ${DOCROOT}/.htaccess 2>/dev/null || true)
  if [ -n "$block" ]; then { printf '%s\\n\\n' "$block"; cat $NEW/.htaccess; } > $NEW/.htaccess.tmp && mv $NEW/.htaccess.tmp $NEW/.htaccess; fi
fi
# First deploy: cPanel created the docroot as a real directory. Replace it
# only if it holds nothing but cPanel's defaults.
if [ -d ${DOCROOT} ] && [ ! -L ${DOCROOT} ]; then
  extra=$(ls -A ${DOCROOT} | grep -vxE 'cgi-bin|\\.htaccess|\\.user\\.ini|php\\.ini|\\.well-known' || true)
  if [ -n "$extra" ]; then echo "refusing: ${DOCROOT} holds files that are not cPanel defaults: $extra" >&2; exit 3; fi
  mv ${DOCROOT} ${RELEASES}/cpanel-original-docroot
fi
ln -sfn ${RELEASES}/${stamp} ${DOCROOT}.next && mv -Tf ${DOCROOT}.next ${DOCROOT}
cd ${RELEASES} && ls -1d */ | sed 's#/##' | sort | head -n -${KEEP} | xargs -r rm -rf
echo "live: $(readlink ~/${DOCROOT})"
`;

const tar = spawnSync('tar', ['-czf', '-', '-C', 'dist-truehost', '.'], { maxBuffer: 1024 * 1024 * 1024 });
if (tar.status !== 0) {
  process.stderr.write(`tar failed: ${tar.stderr}\n`);
  process.exit(1);
}
process.stdout.write(`uploading ${(tar.stdout.length / 1e6).toFixed(1)} MB (commit ${release.commit}, snapshot ${release.snapshot_generated_at})…\n`);
const ssh = spawnSync('ssh', ['-o', 'BatchMode=yes', HOST, remote], { input: tar.stdout, encoding: 'buffer', maxBuffer: 64 * 1024 * 1024 });
process.stdout.write(ssh.stdout.toString());
const err = ssh.stderr.toString().split('\n').filter((l) => l && !/post-quantum|store now|upgraded|^\*\*/i.test(l)).join('\n');
if (err) process.stderr.write(err + '\n');
process.exit(ssh.status ?? 1);
