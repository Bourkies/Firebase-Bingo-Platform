import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { execFileSync } from 'child_process';

interface BuildMetadata {
  version: string;
  buildDateIso: string;
  gitSha: string;
}

function resolveBuildMetadata(): BuildMetadata {
  const pkgPath = path.resolve(__dirname, './package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as { version?: string };
  const rawBase = (pkg.version || '2.0.0').trim().replace(/^v/i, '');
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(rawBase);
  const major = match ? Number(match[1]) : 2;
  const minor = match ? Number(match[2]) : 0;
  const basePatch = match ? Number(match[3]) : 0;

  let commitsSince = 0;
  let gitSha = '';

  try {
    gitSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();

    // If package.json's version line has uncommitted edits, anchor at 0 commits since bump
    const pkgDiff = execFileSync('git', ['diff', 'HEAD', '--', 'package.json'], {
      cwd: __dirname,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const hasUncommittedVersionChange = /^[+-]\s*"version"\s*:/m.test(pkgDiff);

    if (!hasUncommittedVersionChange) {
      const baseCommit = execFileSync(
        'git',
        [
          'log',
          '--first-parent',
          '-m',
          '-n',
          '1',
          '--format=%H',
          '-G',
          '"version"\\s*:',
          '--',
          'package.json',
        ],
        {
          cwd: __dirname,
          encoding: 'utf8',
          stdio: ['ignore', 'pipe', 'ignore'],
        }
      ).trim();

      if (baseCommit) {
        const countStr = execFileSync(
          'git',
          ['rev-list', '--first-parent', '--count', `${baseCommit}..HEAD`],
          {
            cwd: __dirname,
            encoding: 'utf8',
            stdio: ['ignore', 'pipe', 'ignore'],
          }
        ).trim();
        const parsedCount = Number(countStr);
        if (Number.isFinite(parsedCount) && parsedCount > 0) {
          commitsSince = Math.floor(parsedCount);
        }
      }
    }
  } catch {
    // Builds outside a git repository fall back cleanly to package.json's version
  }

  return {
    version: `${major}.${minor}.${basePatch + commitsSince}`,
    buildDateIso: new Date().toISOString(),
    gitSha,
  };
}

const buildMeta = resolveBuildMetadata();

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(buildMeta.version),
    __BUILD_DATE__: JSON.stringify(buildMeta.buildDateIso),
    __GIT_SHA__: JSON.stringify(buildMeta.gitSha),
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },
  optimizeDeps: {
    // Only scan index.html for dependencies, ignore _legacy_archive
    entries: ['index.html'],
  },
  build: {
    outDir: 'dist',
    sourcemap: true,
    rollupOptions: {
      input: 'index.html',
      output: {
        manualChunks(id) {
          const normalized = id.replace(/\\/g, '/');
          if (!normalized.includes('/node_modules/')) return undefined;
          if (normalized.includes('/firebase/') || normalized.includes('/@firebase/')) {
            return 'vendor-firebase';
          }
          if (
            normalized.includes('/react/') ||
            normalized.includes('/react-dom/') ||
            normalized.includes('/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (normalized.includes('/zod/')) {
            return 'vendor-zod';
          }
          return undefined;
        },
      },
    },
  },
  server: {
    port: 5173,
    host: true,
    watch: {
      ignored: ['**/_legacy_archive/**'],
    },
  },
});
