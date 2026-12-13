function stripFences(text) {
  let value = String(text || '').trim();
  value = value.replace(/^```(?:json|JSON)?\s*/m, '').replace(/```\s*$/m, '');
  return value.trim();
}

function extractBalanced(text) {
  const firstObject = text.indexOf('{');
  const firstArray = text.indexOf('[');
  let start = -1;
  let opener = '';
  if (firstObject === -1 && firstArray === -1) return '';
  if (firstObject === -1) {
    start = firstArray;
    opener = '[';
  } else if (firstArray === -1) {
    start = firstObject;
    opener = '{';
  } else if (firstArray < firstObject) {
    start = firstArray;
    opener = '[';
  } else {
    start = firstObject;
    opener = '{';
  }
  const closer = opener === '{' ? '}' : ']';
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let index = start; index < text.length; index += 1) {
    const char = text[index];
    if (inString) {
      if (escaped) escaped = false;
      else if (char === '\\') escaped = true;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === opener) depth += 1;
    else if (char === closer) {
      depth -= 1;
      if (depth === 0) return text.slice(start, index + 1);
    }
  }
  return '';
}

/**
 * Parses model output that may be wrapped in prose or code fences.
 * This is intentionally conservative: it never invents data, it only locates
 * and repairs a JSON object/array produced by the model.
 */
export function parseLooseJson(raw) {
  if (raw && typeof raw === 'object') return raw;
  if (typeof raw !== 'string') return null;

  const text = stripFences(raw);
  const candidates = [text, extractBalanced(text)].filter(Boolean);

  for (const candidate of candidates) {
    try {
      return JSON.parse(candidate);
    } catch {
      // Try a small set of safe repairs for common model mistakes.
      const repaired = candidate
        .replace(/,\s*([}\]])/g, '$1')
        .replace(/[\u201c\u201d]/g, '"')
        .replace(/[\u2018\u2019]/g, "'");
      try {
        return JSON.parse(repaired);
      } catch {
        // Continue to the next candidate.
      }
    }
  }
  return null;
}

export function asString(value, fallback = '') {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number') return String(value);
  return fallback;
}

export function asStringArray(value, { maxItems = 30, maxLength = 120 } = {}) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .map((item) => item.slice(0, maxLength))
    .slice(0, maxItems);
}

export function asObjectArray(value, mapper, { maxItems = 30 } = {}) {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maxItems)
    .map((item, index) => mapper(item, index))
    .filter((item) => item && item.title);
}
