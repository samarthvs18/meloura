export function validatePublicEnv(
  values: Record<string, string | undefined>,
  local: boolean,
) {
  const invalid: string[] = [];
  for (const [key, value] of Object.entries(values)) {
    if (!value) continue;
    if (key.endsWith('_KEY')) {
      if (!value.startsWith('sb_publishable_')) invalid.push(key);
      continue;
    }
    try {
      const url = new URL(value);
      if (
        url.username ||
        url.password ||
        !['http:', 'https:'].includes(url.protocol) ||
        (local &&
          key.endsWith('_SUPABASE_URL') &&
          !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
      )
        invalid.push(key);
    } catch {
      invalid.push(key);
    }
  }
  if (invalid.length)
    throw Error('Invalid public configuration: ' + invalid.join(', '));
}

export function validateStageBuild(
  mode: string | undefined,
  site: string | undefined,
  api: string | undefined,
  db: string | undefined,
  key: string | undefined,
) {
  if (mode === undefined) return;
  if (
    mode !== 'read-only' ||
    !site ||
    site !== api ||
    !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}$/.test(site) ||
    db !== 'https://emnutbzxelwmbqpbyfep.supabase.co' ||
    !key?.startsWith('sb_publishable_')
  )
    throw Error('Invalid protected staging build');
}
