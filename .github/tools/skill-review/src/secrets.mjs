export const SECRET_MARK = '[secret removed]';

// A placeholder that cannot occur in log text, so a masked value is never matched again.
const HOLD = '\u0000';

const PEM = /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|[\s\S]*$)/g;
// A key right after `.workflow/<folder>/` is a file name, so it is not matched.
const PREFIXED = /(?<![A-Za-z0-9_-])(?<!\.workflow[\\/](?:incubations|sessions|specs|plans)[\\/])(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[A-Z0-9]{12,})/g;
// A value that is exactly SECRET_MARK and ends at end, whitespace, a quote, or . , ; is already masked and kept.
// Any number of quote characters that end the text (one trailing \r allowed) are not a value, so nothing after them is removed.
// A quote before a line break starts a value that may run over the following lines; a backslash may escape a line break.
// A value that starts with """ or ''' runs to the next same three quotes, or to the end of the text.
const ASSIGNED = /(password=|token=|secret=|key=)[ \t]*(?!(?:\\"|["'])+\r?$)(?:(\[secret removed\])(?=$|[\s"'.,;])|\[secret removed\][^\s\u0000]*|"""(?:[\s\S]*?"""|[\s\S]*$)|'''(?:[\s\S]*?'''|[\s\S]*$)|\\"(?:[^\\\u0000]|\\(?!"))*(?:\\")?|"(?:\\[\s\S]|[^"\\\u0000])*"?|'(?:\\[\s\S]|[^'\\\u0000])*'?|[^\s\u0000]+)/gi;

// Replaces each secret in text with SECRET_MARK; returns {text, count}. Masking twice changes nothing.
export function maskSecrets(text) {
  let count = 0;
  const hold = () => {
    count++;
    return HOLD;
  };
  const out = String(text)
    .split(HOLD).join('')
    .replace(PEM, hold)
    .replace(ASSIGNED, (match, label, mark) => (mark !== undefined ? match : `${label}${hold()}`))
    .replace(PREFIXED, hold);
  return { text: out.split(HOLD).join(SECRET_MARK), count };
}

// Masks private-key blocks over the whole text, then each line on its own; returns {text, count}.
export function maskLines(text) {
  let count = 0;
  const whole = String(text).replace(PEM, () => {
    count++;
    return SECRET_MARK;
  });
  const lines = whole.split('\n').map((line) => {
    const masked = maskSecrets(line);
    count += masked.count;
    return masked.text;
  });
  return { text: lines.join('\n'), count };
}
