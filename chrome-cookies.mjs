import { createDecipheriv, pbkdf2Sync } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Reads a Chrome user-data dir from its files on disk: no browser is started and no debugging port is used.
// shortcut: only the `v10` cookie encryption (Linux `--password-store=basic`); a keyring-backed `v11` cookie is skipped, add a secret-tool lookup if ever needed.

export function chromeUserAgent(profile) {
  let major = '159';  // the old fixed UA, for a profile without a readable `Last Version`
  try { major = readFileSync(join(profile, 'Last Version'), 'utf8').split('.')[0] || major; } catch {}
  return `Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major}.0.0.0 Safari/537.36`;
}

// Cookies of `domain` (and its subdomains) as {name, value, domain, path, secure, expires}; expires is Unix seconds, -1 for a session cookie.
export async function chromeCookies(profile, domain) {
  const source = ['Default/Network/Cookies', 'Default/Cookies'].map(p => join(profile, p)).find(existsSync);
  if (!source) return [];
  const { DatabaseSync } = await import('node:sqlite');
  const scratch = mkdtempSync(join(tmpdir(), 'chrome-cookies-'));
  try {
    const copy = join(scratch, 'Cookies');
    copyFileSync(source, copy);  // Chrome keeps the live file locked
    const db = new DatabaseSync(copy, { readOnly: true });
    const stripHash = Number(db.prepare("select value from meta where key = 'version'").get()?.value) >= 24;  // v24+ prefixes the host's SHA-256
    const key = pbkdf2Sync('peanuts', 'saltysalt', 1, 16, 'sha1');
    const rows = db.prepare('select host_key, name, value, encrypted_value, path, is_secure, case when expires_utc = 0 then -1 else expires_utc / 1000000 - 11644473600 end as expires from cookies where host_key = ? or host_key like ?').all(domain, '%.' + domain);
    db.close();
    return rows.flatMap(row => {
      let value = row.value;
      if (!value && row.encrypted_value.length > 3) {
        const blob = Buffer.from(row.encrypted_value);
        if (blob.subarray(0, 3).toString() !== 'v10') return [];
        try {
          const decipher = createDecipheriv('aes-128-cbc', key, Buffer.alloc(16, ' '));
          const plain = Buffer.concat([decipher.update(blob.subarray(3)), decipher.final()]);
          value = plain.subarray(stripHash ? 32 : 0).toString();
        } catch { return []; }
      }
      return [{ name: row.name, value, domain: row.host_key, path: row.path, secure: Boolean(row.is_secure), expires: row.expires }];
    });
  } finally { rmSync(scratch, { recursive: true, force: true }); }
}
