import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { APP_VERSION, BUILD_TAG } from '../src/sim/Version';

describe('M4-04 Version & License Hygiene', () => {
  it('keeps APP_VERSION synchronized with package.json and marks package UNLICENSED/private', () => {
    const pkgPath = path.resolve(process.cwd(), 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8')) as {
      version: string;
      private?: boolean;
      license?: string;
    };
    expect(APP_VERSION).toBe(pkg.version);
    expect(BUILD_TAG.startsWith(`${APP_VERSION}+`)).toBe(true);
    expect(pkg.private).toBe(true);
    expect(pkg.license).toBe('UNLICENSED');
  });
});
