import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

function collectClientFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectClientFiles(fullPath));
    } else if (
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      const content = fs.readFileSync(fullPath, 'utf8');
      if (/^['"]use client['"]/.test(content.trimStart())) {
        results.push(fullPath);
      }
    }
  }
  return results;
}

describe('Client-side DB write guard', () => {
  it('ensures no "use client" file calls .from(...).insert/update/upsert/delete or .rpc(', () => {
    const srcDir = path.resolve(process.cwd(), 'src');
    const clientFiles = collectClientFiles(srcDir);
    expect(clientFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const file of clientFiles) {
      const content = fs.readFileSync(file, 'utf8');
      if (/\.from\([^)]*\)[\s\S]{0,120}\.(insert|update|upsert|delete)\(/.test(content)) {
        violations.push(`${path.relative(process.cwd(), file)}: direct .from().write()`);
      }
      if (/\.rpc\(/.test(content)) {
        violations.push(`${path.relative(process.cwd(), file)}: direct .rpc()`);
      }
    }

    expect(violations).toEqual([]);
  });
});
