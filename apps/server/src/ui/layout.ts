import { withBasePath } from '../lib/url';

export const renderLayout = (title: string, body: string, basePath: string, scripts: string[] = []): string => {
  const scriptTags = scripts.map((src) => `<script defer src="${withBasePath(basePath, src)}"></script>`).join('');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${title}</title>
  <link rel="stylesheet" href="${withBasePath(basePath, '/static/styles.css')}" />
  <script>window.__APP_BASE_PATH = ${JSON.stringify(basePath || '')};</script>
</head>
<body>
  <header class="topbar">
    <a href="${withBasePath(basePath, '/entries')}" class="brand">Voice Journal</a>
    <nav>
      <a href="${withBasePath(basePath, '/entries')}">Entries</a>
    </nav>
  </header>
  <main class="container">
    ${body}
  </main>
  ${scriptTags}
</body>
</html>`;
};
