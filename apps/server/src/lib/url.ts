const normalizePath = (value: string): string => {
  if (!value || value === '/') return '';
  const trimmed = value.trim();
  if (!trimmed) return '';
  const withLeading = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const noTrailing = withLeading.replace(/\/+$/, '');
  return noTrailing === '/' ? '' : noTrailing;
};

export const appBasePathFromUrl = (appUrl: string | undefined): string => {
  if (!appUrl) return '';
  const raw = appUrl.trim();
  if (!raw) return '';

  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      return normalizePath(new URL(raw).pathname);
    } catch {
      return '';
    }
  }

  return normalizePath(raw);
};

export const withBasePath = (basePath: string, routePath: string): string => {
  const base = normalizePath(basePath);
  const clean = routePath.startsWith('/') ? routePath : `/${routePath}`;
  return `${base}${clean}`;
};
