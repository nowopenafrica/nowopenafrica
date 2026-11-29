// Reads the result out of `supabase db query --linked` output.
//
// The CLI's output shape depends on how it is launched. From an interactive
// or agent session it prints one pretty-printed object; from Task Scheduler
// (no console) it printed several compact objects back to back, and
// JSON.parse on the whole stream failed with "non-whitespace after JSON"
// (2026-11-29, first scheduled run), and with no console at all it draws a
// box table instead of JSON. Callers therefore pass `--agent yes`, which pins
// the JSON form, and this still scans every top-level object, string-aware,
// returning the first that carries a `rows` array.

export function extractJsonObjects(text) {
  const out = [];
  let depth = 0;
  let start = -1;
  let inString = false;
  let escaped = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"' && depth > 0) inString = true;
    else if (ch === '{') {
      if (depth === 0) start = i;
      depth += 1;
    } else if (ch === '}' && depth > 0) {
      depth -= 1;
      if (depth === 0) {
        try {
          out.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          // Not JSON after all (a brace in a log line); keep scanning.
        }
      }
    }
  }
  return out;
}

export function queryRows(text) {
  const result = extractJsonObjects(text).find((o) => o && Array.isArray(o.rows));
  if (!result) {
    const error = extractJsonObjects(text).find((o) => o && o.error);
    // The head of the output is a CLI message, never row data (rows would
    // have parsed), so it is safe to quote and is the only way to diagnose.
    throw new Error(
      error
        ? `supabase db query failed: ${JSON.stringify(error.error).slice(0, 300)}`
        : `supabase db query returned no rows; output began: ${JSON.stringify(text.slice(0, 400))}`,
    );
  }
  return result.rows;
}
