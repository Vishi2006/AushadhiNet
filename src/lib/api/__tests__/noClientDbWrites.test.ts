import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const FORBIDDEN_WRITE_METHODS = new Set([
  'insert',
  'update',
  'upsert',
  'delete',
]);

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

function chainContainsFromCall(expr: ts.Expression): boolean {
  let current: ts.Expression = expr;
  while (ts.isCallExpression(current) || ts.isPropertyAccessExpression(current)) {
    if (ts.isCallExpression(current)) {
      if (
        ts.isPropertyAccessExpression(current.expression) &&
        current.expression.name.text === 'from'
      ) {
        return true;
      }
      current = current.expression;
    } else {
      current = current.expression;
    }
  }
  return false;
}

describe('Client-side DB write guard (TypeScript AST)', () => {
  it('forbids .from(...).insert/update/upsert/delete and .rpc( inside "use client" files', () => {
    const srcDir = path.resolve(process.cwd(), 'src');
    const clientFiles = collectClientFiles(srcDir);
    expect(clientFiles.length).toBeGreaterThan(0);

    const violations: string[] = [];

    for (const file of clientFiles) {
      const content = fs.readFileSync(file, 'utf8');
      const sourceFile = ts.createSourceFile(
        file,
        content,
        ts.ScriptTarget.Latest,
        true
      );

      const visit = (node: ts.Node) => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression)
        ) {
          const methodName = node.expression.name.text;
          if (methodName === 'rpc') {
            violations.push(`${path.relative(process.cwd(), file)}: .rpc()`);
          } else if (
            FORBIDDEN_WRITE_METHODS.has(methodName) &&
            chainContainsFromCall(node.expression.expression)
          ) {
            violations.push(
              `${path.relative(process.cwd(), file)}: .from().${methodName}()`
            );
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sourceFile);
    }

    expect(violations).toEqual([]);
  });
});
