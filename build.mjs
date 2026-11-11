import * as esbuild from 'esbuild';
import { cpSync, mkdirSync, rmSync } from 'node:fs';

rmSync('dist', { recursive: true, force: true });
mkdirSync('dist', { recursive: true });

await esbuild.build({
  entryPoints: {
    background: 'src/background.ts',
    offscreen: 'src/offscreen.ts',
    content: 'src/content.ts',
    options: 'src/options-page.ts',
  },
  bundle: true,
  outdir: 'dist',
  format: 'iife',
  target: 'chrome120',
  platform: 'browser',
  legalComments: 'none',
  logLevel: 'info',
});

cpSync('manifest.json', 'dist/manifest.json');
cpSync('src/offscreen.html', 'dist/offscreen.html');
cpSync('src/options.html', 'dist/options.html');
cpSync('dict', 'dist/dict', { recursive: true });
cpSync('model', 'dist/model', { recursive: true });
