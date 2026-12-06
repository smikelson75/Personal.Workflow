import { parseGlossary } from '../glossary-model.mjs';
import { matchWord } from '../scan.mjs';

export const vocabularyDefinitionRules = [
  {
    id: 'vocabulary/retired-in-definition',
    severity: 'error',
    check: (folder) => {
      if (!folder.glossary || folder.glossary.unreadable) return [];
      const doc = parseGlossary(folder.glossary);
      const entries = [];
      const seen = new Set();
      for (const { old } of doc.retired) {
        const key = old.toLowerCase();
        if (seen.has(key)) continue;
        seen.add(key);
        entries.push(old);
      }
      const out = [];
      for (const term of doc.terms) {
        for (const old of entries) {
          if (!matchWord(term.definition, old)) continue;
          out.push({
            path: folder.glossary.path,
            line: term.line,
            message: `Term ${term.name} definition uses retired term ${old}`,
          });
        }
      }
      return out;
    },
  },
];
