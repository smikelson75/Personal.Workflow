import { parseGlossary } from '../glossary-model.mjs';
import { matchWord, scanLines } from '../scan.mjs';
import { retirements, isExempt } from '../retirement.mjs';

export const vocabularyRetiredRules = [
  {
    id: 'vocabulary/retired-term',
    severity: 'warning',
    check: (folder) => {
      if (!folder.glossary || folder.glossary.unreadable) return [];
      const entries = [];
      const seen = new Set();
      for (const { old } of parseGlossary(folder.glossary).retired) {
        const key = old.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push(old);
      }
      const retired = retirements(folder.glossary, folder.sessions.map((s) => s.name));
      const out = [];
      for (const session of folder.sessions) {
        if (session.unreadable) continue;
        for (const { text, line } of scanLines(session)) {
          const hits = entries.filter(
            (entry) => matchWord(text, entry) && !isExempt(retired, entry, session.name),
          );
          if (hits.length === 0) continue;
          const message = `Retired term(s): ${hits.join(', ')} - see Glossary Retired`.slice(0, 160);
          out.push({ path: session.path, line, message });
        }
      }
      return out;
    },
  },
];
