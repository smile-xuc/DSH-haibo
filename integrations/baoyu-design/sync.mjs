#!/usr/bin/env node
/**
 * sync.mjs — tracks the upstream Open Artifacts DSH plugin (`dsh-open-artifacts`,
 * formerly the 4 `baoyu-design` `dsh-claude-*` plugins) from the npm registry,
 * records its release metadata in `integrations/baoyu-design/upstream.json`,
 * and installs/migrates it into a local DSH profile on `--install`.
 *
 * Usage:
 *   node integrations/baoyu-design/sync.mjs           # sync upstream metadata to upstream.json
 *   node integrations/baoyu-design/sync.mjs --check   # exit 2 if a newer version exists, 0 otherwise
 *   node integrations/baoyu-design/sync.mjs --install # sync metadata and install/migrate into DSH profile
 */

import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');
const MANIFEST_PATH = join(__dirname, 'upstream.json');

export const PACKAGE = 'dsh-open-artifacts';
export const LEGACY_PACKAGES = [
  'dsh-claude-slides',
  'dsh-claude-design',
  'dsh-claude-design-system',
  'dsh-claude-dashboard',
  'dsh-claude-data',
  'dsh-open-artifact',
];

const REGISTRIES = [
  'https://registry.npmjs.org',
  'https://registry.npmmirror.com',
];

async function fetchMetadata(pkgName) {
  let lastErr = null;
  for (const registry of REGISTRIES) {
    try {
      const url = `${registry}/${pkgName}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(10000),
      });
      if (res.ok) {
        return await res.json();
      }
      lastErr = new Error(`HTTP ${res.status} from ${registry}`);
    } catch (err) {
      lastErr = err;
    }
  }
  throw new Error(`Failed to fetch metadata for ${pkgName}: ${lastErr?.message || lastErr}`);
}

function readLocalManifest() {
  if (!existsSync(MANIFEST_PATH)) return null;
  try {
    return JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  } catch {
    return null;
  }
}

function buildManifest(meta, latestVer) {
  const verData = meta.versions?.[latestVer] || {};
  return {
    package: PACKAGE,
    version: latestVer,
    publishedAt: meta.time?.[latestVer] || null,
    description: verData.description || meta.description || null,
    homepage: verData.homepage || meta.homepage || 'https://github.com/openartifactsai/open-artifacts#readme',
    repository: verData.repository?.url || 'git+https://github.com/openartifactsai/open-artifacts.git',
    engines: verData.engines || null,
    dist: {
      tarball: verData.dist?.tarball || null,
      shasum: verData.dist?.shasum || null,
      integrity: verData.dist?.integrity || null,
    },
    replaces: LEGACY_PACKAGES,
  };
}

function syncProfileBundles(profileDir) {
  const pkgPath = join(profileDir, 'package.json');
  if (!existsSync(pkgPath)) return;
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const bundles = pkg?.dsh?.profile?.bundles;
  if (!Array.isArray(bundles)) return;

  const legacySet = new Set(LEGACY_PACKAGES);
  const filtered = bundles.filter((b) => !legacySet.has(b));
  if (!filtered.includes(PACKAGE)) {
    filtered.push(PACKAGE);
  }
  if (JSON.stringify(filtered) !== JSON.stringify(bundles)) {
    pkg.dsh.profile.bundles = filtered;
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n');
    console.log(`[sync] updated dsh.profile.bundles in ${pkgPath}`);
  }
}

function installIntoProfile(profile, version) {
  const dshHome = process.env.DSH_HOME || join(homedir(), '.dsh');
  const profileDir = join(dshHome, 'profiles', profile);
  const pkgPath = join(profileDir, 'package.json');

  if (existsSync(pkgPath)) {
    const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
    const installedDeps = Object.keys(pkg.dependencies || {});
    const installedLegacy = LEGACY_PACKAGES.filter((name) => installedDeps.includes(name));
    if (installedLegacy.length > 0) {
      console.log(`[sync] removing legacy plugins from profile '${profile}': ${installedLegacy.join(', ')}`);
      const rmRes = spawnSync('dsh', ['plugin', '--profile', profile, 'remove', ...installedLegacy], {
        stdio: 'inherit',
        cwd: ROOT,
      });
      if (rmRes.status !== 0) {
        console.error(`[sync] failed to remove legacy plugins from profile '${profile}'`);
        process.exit(rmRes.status || 1);
      }
    }
  }

  const spec = `${PACKAGE}@${version}`;
  console.log(`[sync] installing ${spec} into DSH profile '${profile}'...`);
  const addRes = spawnSync('dsh', ['plugin', '--profile', profile, 'add', spec], {
    stdio: 'inherit',
    cwd: ROOT,
  });
  if (addRes.status !== 0) {
    console.error(`[sync] failed to install ${spec} into DSH profile '${profile}'`);
    process.exit(addRes.status || 1);
  }

  syncProfileBundles(profileDir);
  console.log(`[sync] successfully installed ${spec} into profile '${profile}'.`);
}

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const installAfter = args.includes('--install');
  const profile = args.includes('--profile') ? args[args.indexOf('--profile') + 1] : 'web';

  console.log(`[sync] checking latest version of ${PACKAGE}...`);
  const local = readLocalManifest();
  const meta = await fetchMetadata(PACKAGE);
  const latestVer = meta['dist-tags']?.latest;
  if (!latestVer) {
    throw new Error(`No 'latest' dist-tag found for ${PACKAGE}`);
  }

  const localVer = local?.version || null;
  const nextManifest = buildManifest(meta, latestVer);
  const hasUpdate = !local || localVer !== latestVer || local.dist?.integrity !== nextManifest.dist.integrity;

  console.log(`[sync] ${PACKAGE}: local=${localVer || 'none'} latest=${latestVer}`);

  if (checkOnly) {
    if (hasUpdate) {
      console.log(`[sync] update available: ${PACKAGE} ${localVer || 'none'} -> ${latestVer}`);
      process.exit(2);
    }
    console.log(`[sync] ${PACKAGE} is up-to-date.`);
    process.exit(0);
  }

  if (hasUpdate) {
    writeFileSync(MANIFEST_PATH, JSON.stringify(nextManifest, null, 2) + '\n');
    console.log(`[sync] updated ${MANIFEST_PATH} -> ${PACKAGE}@${latestVer}`);
  } else {
    console.log(`[sync] ${PACKAGE} manifest is already at latest (${latestVer}).`);
  }

  if (installAfter) {
    installIntoProfile(profile, latestVer);
  }
}

main().catch((err) => {
  console.error('[sync] error:', err);
  process.exit(1);
});
