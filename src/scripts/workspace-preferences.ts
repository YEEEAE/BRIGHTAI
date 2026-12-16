const key = 'brightai:prefs:v1';
export const defaults = { density: 'comfortable', motion: 'system', scale: '100' };

export function applyWorkspacePreferences(values: Partial<typeof defaults> | null) {
  const next = {
    density: values?.density === 'compact' ? 'compact' : defaults.density,
    motion: values?.motion === 'reduce' ? 'reduce' : defaults.motion,
    scale: values?.scale === '112' || values?.scale === '125' ? values.scale : defaults.scale,
  };
  const { dataset } = document.documentElement;
  dataset.density = next.density;
  dataset.motion = next.motion;
  dataset.textScale = next.scale;
  return next;
}

export function restoreWorkspacePreferences() {
  try {
    return applyWorkspacePreferences(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return applyWorkspacePreferences(defaults);
  }
}

export function saveWorkspacePreferences(values: typeof defaults | null) {
  if (values) localStorage.setItem(key, JSON.stringify(values));
  else localStorage.removeItem(key);
}
