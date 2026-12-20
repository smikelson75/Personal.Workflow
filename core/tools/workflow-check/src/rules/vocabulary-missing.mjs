import { parseGlossary } from '../glossary-model.mjs';
import { sectionBody } from '../scan.mjs';
import { declaredTerms } from '../language-terms.mjs';
import { retirements, isExempt } from '../retirement.mjs';

export const vocabularyMissingRules = [
  {
    id: 'vocabulary/missing-term',
    severity: 'error',
    check: (folder) => {
      if (!folder.glossary || folder.glossary.unreadable) return [];
      const names = new Set(parseGlossary(folder.glossary).terms.map((t) => t.name.toLowerCase()));
      const retired = retirements(folder.glossary, folder.sessions.map((s) => s.name));
      const out = [];
      for (const session of folder.sessions) {
        if (session.unreadable) continue;
        for (const { text, line } of sectionBody(session, 'Language') ?? []) {
          for (const term of declaredTerms(text)) {
            if (names.has(term.toLowerCase())) continue;
            if (isExempt(retired, term, session.name)) continue;
            out.push({ path: session.path, line, message: `Language term ${term} has no Glossary Term` });
          }
        }
      }
      return out;
    },
  },
];
