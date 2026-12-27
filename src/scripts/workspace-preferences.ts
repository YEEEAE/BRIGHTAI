const key = 'brightai:prefs:v1';
export const defaults = { density: 'comfortable', motion: 'system', scale: '100', theme: 'light' };

type Preferences = typeof defaults;

function normalize(values: Partial<Preferences> | null | undefined): Preferences {
  return {
    density: values?.density === 'compact' ? 'compact' : defaults.density,
    motion: values?.motion === 'reduce' ? 'reduce' : defaults.motion,
    scale: values?.scale === '112' || values?.scale === '125' ? values.scale : defaults.scale,
    theme: values?.theme === 'dark' ? 'dark' : defaults.theme,
  };
}

function applyTheme(theme: Preferences['theme']) {
  document.body.dataset.aigasTheme = theme;
  document.documentElement.dataset.colorScheme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function applyWorkspacePreferences(values: Partial<Preferences> | null) {
  const next = normalize(values);
  const { dataset } = document.documentElement;
  dataset.density = next.density;
  dataset.motion = next.motion;
  dataset.textScale = next.scale;
  if (document.body) applyTheme(next.theme);
  return next;
}

export function restoreWorkspacePreferences() {
  try {
    return applyWorkspacePreferences(JSON.parse(localStorage.getItem(key) ?? 'null'));
  } catch {
    return applyWorkspacePreferences(defaults);
  }
}

export function saveWorkspacePreferences(values: Preferences | null) {
  if (values) localStorage.setItem(key, JSON.stringify(values));
  else localStorage.removeItem(key);
}

export function toggleWorkspaceTheme() {
  const current = restoreWorkspacePreferences();
  const next = applyWorkspacePreferences({ ...current, theme: current.theme === 'dark' ? 'light' : 'dark' });
  try { saveWorkspacePreferences(next); } catch { /* Theme stays applied for this session. */ }
  return next.theme;
}
