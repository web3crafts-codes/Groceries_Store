/**
 * Collects one or more API keys from environment variables.
 * Supports comma-separated lists (e.g. GEMINI_API_KEYS=key1,key2,key3)
 * as well as single-key variables (e.g. GEMINI_API_KEY=key1).
 */
export function getApiKeys(pluralEnv: string, singleEnv?: string): string[] {
  const rawList = [
    process.env[pluralEnv] || '',
    singleEnv ? process.env[singleEnv] || '' : '',
  ]
    .join(',')
    .split(/[,\n]+/)
    .map(k => k.replace(/['"\s]+/g, '').trim())
    .filter(Boolean);

  return Array.from(new Set(rawList));
}
