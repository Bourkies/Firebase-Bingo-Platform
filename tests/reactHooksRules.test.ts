import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

interface HookViolation {
  file: string;
  fn: string;
  hook: string;
  line: number;
  reason: string;
}

const HOOK_CALL_RE = /^use[A-Z]/;

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkSourceFiles(fullPath, out);
    } else if (/\.(ts|tsx)$/.test(entry.name)) {
      out.push(fullPath);
    }
  }
  return out;
}

function containsReturn(node: ts.Node): boolean {
  if (ts.isFunctionLike(node) || ts.isClassLike(node)) return false;
  if (ts.isReturnStatement(node)) return true;
  let found = false;
  ts.forEachChild(node, (child) => {
    if (!found && containsReturn(child)) {
      found = true;
    }
  });
  return found;
}

function getHookCalleeName(expr: ts.LeftHandSideExpression): string | null {
  if (ts.isIdentifier(expr) && HOOK_CALL_RE.test(expr.text)) {
    return expr.text;
  }
  if (
    ts.isPropertyAccessExpression(expr) &&
    ts.isIdentifier(expr.expression) &&
    expr.expression.text === 'React' &&
    HOOK_CALL_RE.test(expr.name.text)
  ) {
    return `React.${expr.name.text}`;
  }
  return null;
}

function scanSourceForHookViolations(fileLabel: string, code: string): HookViolation[] {
  const scriptKind = fileLabel.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(fileLabel, code, ts.ScriptTarget.Latest, true, scriptKind);
  const violations: HookViolation[] = [];

  function checkFunctionBody(fnName: string, body: ts.Block): void {
    let seenReturn = false;
    let firstReturnLine = -1;

    function visitTopLevel(node: ts.Node, inConditional: boolean): void {
      if (ts.isFunctionLike(node) || ts.isClassLike(node)) return;

      if (ts.isCallExpression(node)) {
        const hookName = getHookCalleeName(node.expression);
        if (hookName) {
          const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
          if (seenReturn) {
            violations.push({
              file: fileLabel,
              fn: fnName,
              hook: hookName,
              line,
              reason: `after return on line ${firstReturnLine}`,
            });
          } else if (inConditional) {
            violations.push({
              file: fileLabel,
              fn: fnName,
              hook: hookName,
              line,
              reason: 'inside conditional/loop',
            });
          }
        }
      }

      const nextCond =
        inConditional ||
        ts.isIfStatement(node) ||
        ts.isConditionalExpression(node) ||
        ts.isSwitchStatement(node) ||
        ts.isForStatement(node) ||
        ts.isForOfStatement(node) ||
        ts.isForInStatement(node) ||
        ts.isWhileStatement(node) ||
        ts.isDoStatement(node) ||
        (ts.isBinaryExpression(node) &&
          (node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken ||
            node.operatorToken.kind === ts.SyntaxKind.BarBarToken ||
            node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken));

      ts.forEachChild(node, (child) => visitTopLevel(child, nextCond));
    }

    for (const stmt of body.statements) {
      visitTopLevel(stmt, false);
      if (
        !seenReturn &&
        (ts.isReturnStatement(stmt) ||
          (ts.isIfStatement(stmt) && containsReturn(stmt)) ||
          (ts.isSwitchStatement(stmt) && containsReturn(stmt)))
      ) {
        seenReturn = true;
        firstReturnLine = sf.getLineAndCharacterOfPosition(stmt.getStart(sf)).line + 1;
      }
    }
  }

  function walkAst(node: ts.Node): void {
    if (ts.isFunctionLike(node) && node.body && ts.isBlock(node.body)) {
      let name = '(anonymous)';
      if (node.name && ts.isIdentifier(node.name)) {
        name = node.name.text;
      } else if (
        node.parent &&
        ts.isVariableDeclaration(node.parent) &&
        ts.isIdentifier(node.parent.name)
      ) {
        name = node.parent.name.text;
      }
      checkFunctionBody(name, node.body);
    }
    ts.forEachChild(node, walkAst);
  }

  walkAst(sf);
  return violations;
}

describe('React Rules of Hooks AST guard', () => {
  it('detects hooks called after early returns and inside conditionals while allowing valid patterns', () => {
    const afterReturnSnippet = `
      export function BadAfterReturn({ ready }: { ready: boolean }) {
        const a = useState(0);
        if (!ready) return null;
        const b = useMemo(() => a[0], [a]);
        return <div>{b}</div>;
      }
    `;
    const afterReturnViolations = scanSourceForHookViolations('BadAfterReturn.tsx', afterReturnSnippet);
    expect(afterReturnViolations).toHaveLength(1);
    expect(afterReturnViolations[0]).toMatchObject({
      fn: 'BadAfterReturn',
      hook: 'useMemo',
      reason: 'after return on line 4',
    });

    const conditionalSnippet = `
      export const BadConditional = ({ show }: { show: boolean }) => {
        if (show) {
          React.useEffect(() => {}, []);
        }
        return null;
      };
    `;
    const conditionalViolations = scanSourceForHookViolations('BadConditional.tsx', conditionalSnippet);
    expect(conditionalViolations).toHaveLength(1);
    expect(conditionalViolations[0]).toMatchObject({
      fn: 'BadConditional',
      hook: 'React.useEffect',
      reason: 'inside conditional/loop',
    });

    const validSnippet = `
      export function GoodComponent({ ready }: { ready: boolean }) {
        const val = useMemo(() => 42, []);
        if (!ready) return null;
        const Inner = () => {
          const [open] = useState(false);
          return open ? <span>{val}</span> : null;
        };
        return <Inner />;
      }
    `;
    expect(scanSourceForHookViolations('GoodComponent.tsx', validSnippet)).toEqual([]);
  });

  it('has zero hook-ordering violations across all files in src/', () => {
    const repoRoot = path.resolve(__dirname, '..');
    const srcDir = path.join(repoRoot, 'src');
    const files = walkSourceFiles(srcDir);
    const allViolations: HookViolation[] = [];

    for (const file of files) {
      const relative = path.relative(repoRoot, file).replace(/\\/g, '/');
      const code = fs.readFileSync(file, 'utf8');
      allViolations.push(...scanSourceForHookViolations(relative, code));
    }

    const formatted = allViolations
      .map((v) => `${v.file}:${v.line} ${v.fn} -> ${v.hook} (${v.reason})`)
      .join('\n');

    expect(allViolations, formatted || undefined).toEqual([]);
  });
});
