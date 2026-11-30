export const SECRET_MARK = '[secret removed]';

// A placeholder that cannot occur in log text, so a masked value is never matched again.
const HOLD = '\u0000';

const PEM = /-----BEGIN [A-Z ]*PRIVATE KEY-----(?:[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----|[\s\S]*$)/g;
const PREFIXED = /(?<![A-Za-z0-9_-])(?:sk-[A-Za-z0-9_-]{8,}|ghp_[A-Za-z0-9]{8,}|github_pat_[A-Za-z0-9_]{8,}|AKIA[A-Z0-9]{12,})/g;
// A value that is exactly SECRET_MARK and ends at end, whitespace, a quote, or . , ; is already masked and kept.
const ASSIGNED = /(password=|token=|secret=|key=)[ \t]*(?:(\[secret removed\])(?=$|[\s"'.,;])|\[secret removed\][^\s\u0000]*|\\"(?:[^\\\u0000]|\\(?!"))*(?:\\")?|"(?:\\.|[^"\\\u0000])*"?|'(?:\\.|[^'\\\u0000])*'?|[^\s\u0000]+)/gi;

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
