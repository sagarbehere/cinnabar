// Splits SQL at its `?` placeholders, ignoring any inside string literals, quoted identifiers or
// comments, so a query can be rebuilt as a Kysely template with bound values.

/** `n` placeholders give `n + 1` parts. */
export function splitAtPlaceholders(sql: string): string[] {
  const parts: string[] = [];
  let start = 0;
  let i = 0;
  while (i < sql.length) {
    const ch = sql[i] as string;
    if (ch === "'" || ch === '"' || ch === '`' || ch === '[') {
      const close = ch === '[' ? ']' : ch;
      i++;
      while (i < sql.length) {
        if (sql[i] === close) {
          if (close !== ']' && sql[i + 1] === close) i += 2;
          else break;
        } else i++;
      }
      i++;
      continue;
    }
    if (ch === '-' && sql[i + 1] === '-') {
      while (i < sql.length && sql[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end === -1 ? sql.length : end + 2;
      continue;
    }
    if (ch === '?') {
      parts.push(sql.slice(start, i));
      start = i + 1;
    }
    i++;
  }
  parts.push(sql.slice(start));
  return parts;
}
