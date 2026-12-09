/**
 * Sanitizes HR-authored HTML for job descriptions and requirements
 * by stripping dangerous tags (script, iframe, object, embed, style)
 * and inline event handlers / javascript: URLs.
 */
export function sanitizeJobHtml(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/<\s*(script|iframe|object|embed|style|link|meta)[^>]*>[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|iframe|object|embed|style|link|meta)[^>]*\/?\s*>/gi, "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|src)\s*=\s*(["'])\s*javascript:[^"']*\2/gi, '$1="#"');
}

export function containsHtmlTags(text: string): boolean {
  return /<\/?[a-z][\s\S]*>/i.test(text);
}
