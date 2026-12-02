import { recordClass } from './record-types.mjs';

const OTHER ={ role: 'other', text: '', tools: [], toolError: false, touches: [] };

function str(v) {
  return typeof v === 'string' ? v : '';
}

const COPILOT_WRITES = new Set(['create', 'edit']);
const CLAUDE_WRITES = new Set(['Write', 'Edit', 'MultiEdit']);

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Text of a form answer: a string as is, anything else compact JSON.
function answerText(v) {
  return typeof v === 'string' ? v : JSON.stringify(v) ?? '';
}

// Every string value of v, depth-first; keys are never included.
function stringValues(v, out = []) {
  if (typeof v === 'string') out.push(v);
  else if (Array.isArray(v)) for (const i of v) stringValues(i, out);
  else if (isObj(v)) for (const i of Object.values(v)) stringValues(i, out);
  return out;
}

// The answered Copilot CLI form of a record: {toolCallId, answer, values}, or null (no response, or a response with an action).
export function copilotFormAnswer(rec) {
  if (rec?.type !== 'human_response.recorded') return null;
  const response = rec.data?.response;
  if (!isObj(response) || response.action !== undefined) return null;
  return {
    toolCallId: typeof rec.data.toolCallId === 'string' ? rec.data.toolCallId : null,
    answer: answerText(response.content),
    values: stringValues(response.content),
  };
}

// The answers of a Claude Code AskUserQuestion result record: [{header, answer, note, values}] in question order, or null.
export function claudeFormAnswers(rec) {
  if (rec?.type !== 'user') return null;
  const result = rec.toolUseResult;
  if (!isObj(result) || !isObj(result.answers) || !Array.isArray(result.questions) || result.questions.length === 0) return null;
  const given = Object.values(result.answers);
  return result.questions.map((q, i) => {
    const question = typeof q?.question === 'string' ? q.question : null;
    const value = question !== null && Object.hasOwn(result.answers, question) ? result.answers[question] : given[i];
    const notes = question !== null && isObj(result.annotations) && isObj(result.annotations[question]) ? result.annotations[question].notes : undefined;
    const note = typeof notes === 'string' && notes !== '' ? notes : '';
    return {
      header: typeof q?.header === 'string' && q.header !== '' ? q.header : '',
      answer: answerText(value),
      note,
      values: [...stringValues(value), ...(note ? [note] : [])],
    };
  });
}

// The string content of a Claude Code user record, or its first text item; '' when it has neither.
function userText(rec) {
  if (rec === null || typeof rec !== 'object' || rec.type !== 'user') return '';
  const content = rec.message?.content;
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  const first = content.find((i) => i?.type === 'text');
  return typeof first?.text === 'string' ? first.text : '';
}

const LEFT_OUT_COMMAND = /<command-name>\s*\/?(?:model|effort|fast)\s*<\/command-name>/;
const COMMAND_OUTPUT = /^<local-command-(?:stdout|stderr)>/;

// The indexes of recs (one Claude Code log file, null for an unreadable line) that are a /model, /effort, or /fast command or its output.
export function leftOutCommands(recs) {
  const out = new Set();
  for (let i = 0; i < recs.length; i++) {
    if (!LEFT_OUT_COMMAND.test(userText(recs[i]))) continue;
    out.add(i);
    for (let j = i + 1; j < recs.length; j++) {
      const cls = recordClass('Claude Code', recs[j]);
      if (cls === 'ignore' || cls === 'unknown') continue;
      if (!COMMAND_OUTPUT.test(userText(recs[j]))) break;
      out.add(j);
    }
  }
  return out;
}

function classifyCopilot(rec) {
  const data = rec.data ?? {};
  switch (rec.type) {
    case 'human_response.recorded': {
      const form = copilotFormAnswer(rec);
      if (!form) return OTHER;
      return { role: 'form-answer', text: form.values.join('\n'), tools: [], toolError: false, touches: [] };
    }
    case 'user.message':
      return { role: 'user', text: str(data.content), tools: [], toolError: false, touches: [] };
    case 'assistant.message':
      return { role: 'assistant', text: str(data.content), tools: [], toolError: false, touches: [] };
    case 'tool.execution_start': {
      const toolName = typeof data.toolName === 'string' ? data.toolName : null;
      const path = typeof data.arguments?.path === 'string' ? data.arguments.path : null;
      const touches = path ? [{ path, write: toolName !== null && COPILOT_WRITES.has(toolName) }] : [];
      return { role: 'tool-start', text: '', tools: toolName ? [toolName] : [], toolError: false, touches };
    }
    case 'tool.execution_complete':
      return { role: 'tool-result', text: str(data.result?.content), tools: [], toolError: data.success === false, touches: [] };
    case 'abort':
      if (data.reason !== 'user_initiated') return OTHER;
      return { role: 'interrupt', text: '', tools: [], toolError: false, touches: [] };
    default:
      return OTHER;
  }
}

// A string, or the joined text items of a content array.
function contentText(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((i) => i?.type === 'text').map((i) => str(i.text)).join('');
}

// Claude Code writes these marks when the Developer stops the agent's turn.
const INTERRUPT_MARKS = new Set(['[Request interrupted by user]', '[Request interrupted by user for tool use]']);
const isInterruptText = (t) => typeof t === 'string' && INTERRUPT_MARKS.has(t.trim());

// True when a Claude Code user content holds an interrupt mark as its string, a text item, or a tool_result content.
function claudeInterrupt(content) {
  if (typeof content === 'string') return isInterruptText(content);
  if (!Array.isArray(content)) return false;
  return content.some(
    (i) => (i?.type === 'text' && isInterruptText(i.text)) || (i?.type === 'tool_result' && isInterruptText(contentText(i.content))),
  );
}

function classifyClaude(rec) {
  const content = rec.message?.content;
  if (rec.type === 'user') {
    const forms = claudeFormAnswers(rec);
    if (forms) return { role: 'form-answer', text: forms.flatMap((f) => f.values).join('\n'), tools: [], toolError: false, touches: [] };
    if (claudeInterrupt(content)) return { role: 'interrupt', text: '', tools: [], toolError: false, touches: [] };
    if (typeof content === 'string') return { role: 'user', text: content, tools: [], toolError: false, touches: [] };
    if (Array.isArray(content)) {
      const results = content.filter((i) => i?.type === 'tool_result');
      if (results.length) {
        return {
          role: 'tool-result',
          text: contentText(results[0].content),
          tools: [],
          toolError: results.some((i) => i.is_error === true),
          touches: [],
        };
      }
      return { role: 'user', text: contentText(content), tools: [], toolError: false, touches: [] };
    }
    return OTHER;
  }
  if (rec.type === 'assistant') {
    const items = Array.isArray(content) ? content : [];
    const touches = [];
    for (const item of items) {
      if (item?.type === 'tool_use' && typeof item.input?.file_path === 'string') {
        touches.push({ path: item.input.file_path, write: typeof item.name === 'string' && CLAUDE_WRITES.has(item.name) });
      }
    }
    return {
      role: 'assistant',
      text: items.filter((i) => i?.type === 'text').map((i) => str(i.text)).join(''),
      tools: items.filter((i) => i?.type === 'tool_use' && typeof i.name === 'string').map((i) => i.name),
      toolError: false,
      touches,
    };
  }
  return OTHER;
}

export function classify(rec, harness) {
  if (rec === null || typeof rec !== 'object') return OTHER;
  return harness === 'Claude Code' ? classifyClaude(rec) : classifyCopilot(rec);
}

function flat(text) {
  return text.replace(/\r\n|\r|\n/g, ' ');
}

// Splits a rendered record into its label and content; `rec` is null for an unparseable line.
export function renderParts(rec, harness) {
  if (rec === null) return { label: 'other', content: 'unparseable' };
  const { role, text, tools, toolError } = classify(rec, harness);
  const type = typeof rec.type === 'string' ? rec.type : '';
  switch (role) {
    case 'user':
      return { label: 'user', content: flat(text) };
    case 'assistant':
      if (text === '' && tools.length) return { label: 'tool', content: tools.join(', ') };
      return { label: 'assistant', content: flat(text) + (tools.length ? ` [tools: ${tools.join(', ')}]` : '') };
    case 'tool-start':
      return { label: 'tool', content: tools.join(', ') };
    case 'tool-result':
      return { label: 'tool-result', content: `${toolError ? 'ERROR ' : ''}${flat(text)}` };
    default:
      return { label: 'other', content: type };
  }
}

export function renderRecord(rec, harness) {
  const { label, content } = renderParts(rec, harness);
  return `${label}: ${content}`;
}
