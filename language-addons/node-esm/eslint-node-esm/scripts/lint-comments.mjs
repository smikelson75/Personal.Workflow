// Turns ESLint's SourceCode into the plain facts that the exception rules read. It decides nothing about them.

const FUNCTIONS = new Set(['FunctionDeclaration', 'FunctionExpression', 'ArrowFunctionExpression']);
const EXPORTS = new Set(['ExportNamedDeclaration', 'ExportDefaultDeclaration']);
const MEMBERS = new Set(['MethodDefinition', 'PropertyDefinition', 'Property']);

const isFunction = (node) => FUNCTIONS.has(node?.type);
const isFunctionAssignment = (node) => node?.type === 'AssignmentExpression' && isFunction(node.right);

// A declaration, bare function value, or assignment that holds one function and nothing else.
function isFunctionStatement(node) {
  if (isFunction(node)) return true;
  if (node.type === 'ExpressionStatement') return isFunction(node.expression) || isFunctionAssignment(node.expression);
  return node.type === 'VariableDeclaration' && node.declarations.length === 1 && isFunction(node.declarations[0].init);
}

// True for a node that is exactly one function, with its `export` part.
function isWholeFunction(node) {
  if (MEMBERS.has(node.type)) return isFunction(node.value);
  if (!EXPORTS.has(node.type)) return isFunctionStatement(node);
  const { declaration } = node;
  if (!declaration) return false;
  return isFunctionStatement(declaration) || isFunctionAssignment(declaration);
}

const childrenOf = (node, visitorKeys) =>
  (visitorKeys[node.type] ?? []).flatMap((key) => node[key]).filter((child) => child?.range !== undefined);

function allNodes({ ast, visitorKeys }) {
  const nodes = [ast];
  for (const node of nodes) nodes.push(...childrenOf(node, visitorKeys));
  return nodes;
}

const holds = (node, [start, end]) => node.range[0] <= start && end <= node.range[1];

// The first node after the comment among the children of the smallest node around it, or null.
function coveredBy({ ast, visitorKeys }, comment) {
  let around = ast;
  let inner = ast;
  while (inner !== undefined) {
    around = inner;
    inner = childrenOf(around, visitorKeys).find((child) => holds(child, comment.range));
  }
  const after = childrenOf(around, visitorKeys).filter((child) => child.range[0] >= comment.range[1]);
  const [first] = after.sort((a, b) => a.range[0] - b.range[0]);
  if (first === undefined) return null;
  return { range: first.range, oneLine: first.loc.start.line === first.loc.end.line };
}

const placeOf = (comment) => ({ range: comment.range, line: comment.loc.start.line });

// The text of the line comment that ends on the line directly above, or null.
function lineCommentAbove(comments, comment) {
  const line = comment.loc.start.line - 1;
  const above = comments.find((other) => other.type === 'Line' && other.loc.end.line === line);
  return above === undefined ? null : above.value;
}

function ignoreComments(sourceCode) {
  const comments = sourceCode.getAllComments();
  return comments
    .filter((comment) => comment.type !== 'Shebang' && comment.value.trim() === 'prettier-ignore')
    .map((comment) => ({
      ...placeOf(comment),
      covered: coveredBy(sourceCode, comment),
      above: lineCommentAbove(comments, comment),
    }));
}

// Every comment that ESLint reads as configuration, with the rule names that it sets as severities.
function configComments(sourceCode) {
  const { configs } = sourceCode.applyInlineConfig();
  return sourceCode.getInlineConfigNodes().map((comment) => ({
    ...placeOf(comment),
    text: comment.value,
    rules: Object.keys(configs.find(({ loc }) => loc === comment.loc)?.config.rules ?? {}),
  }));
}

export function readComments(sourceCode) {
  const nodes = allNodes(sourceCode);
  return {
    tokens: sourceCode.ast.tokens.map((token) => token.range),
    functions: nodes.filter(isFunction).map((node) => node.range),
    wholeFunctions: nodes.filter(isWholeFunction).map((node) => node.range),
    directives: sourceCode.getDisableDirectives().directives.map(({ type, value, justification, node }) => ({
      ...placeOf(node),
      type,
      value,
      justification,
    })),
    configs: configComments(sourceCode),
    ignores: ignoreComments(sourceCode),
  };
}
