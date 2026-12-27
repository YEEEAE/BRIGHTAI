import { parse } from 'parse5';

const ignored = new Set(['script', 'style', 'template', 'noscript']);
const normalize = value => value.replace(/\s+/gu, ' ').trim();
const attr = (node, name) => node.attrs?.find(attribute => attribute.name === name)?.value;
const hidden = node => attr(node, 'hidden') !== undefined || attr(node, 'inert') !== undefined ||
  /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*hidden)\b/iu.test(attr(node, 'style') ?? '');

function text(node, { accessible = false, includeHidden = false } = {}) {
  if (!node || ignored.has(node.tagName)) return '';
  if (!includeHidden && (hidden(node) || (accessible && attr(node, 'aria-hidden') === 'true'))) return '';
  if (node.nodeName === '#text') return node.value;
  if (accessible && node.tagName === 'img') return attr(node, 'alt') ?? '';
  return (node.childNodes ?? []).map(child => text(child, { accessible, includeHidden })).join('');
}

export function resolveSiteHref(href, base, origin) {
  try {
    const url = new URL(href.trim(), base);
    if (url.origin !== origin || !/^https?:$/u.test(url.protocol)) return null;
    let rawPath = url.pathname;
    let malformedEncoding = false;
    try { rawPath = decodeURIComponent(rawPath); } catch { malformedEncoding = true; }
    const path = rawPath === '/' || rawPath.endsWith('/') ? rawPath : rawPath + '/';
    return { href, rawPath, path, search: url.search, hash: url.hash, malformedEncoding };
  } catch {
    return null;
  }
}

export function readLinkDocument(html, source, origin) {
  const document = parse(html);
  const ids = new Map();
  const elements = [];
  function visit(node) {
    if (ignored.has(node.tagName)) return;
    if (node.tagName) {
      elements.push(node);
      const id = attr(node, 'id');
      if (id && !ids.has(id)) ids.set(id, node);
      const name = node.tagName === 'a' ? attr(node, 'name') : undefined;
      if (name && !ids.has(name)) ids.set(name, node);
    }
    for (const child of node.childNodes ?? []) visit(child);
  }
  visit(document);

  const first = (tag, predicate = () => true) => elements.find(node => node.tagName === tag && predicate(node));
  const metadata = name => attr(first('meta', node => attr(node, 'name')?.toLowerCase() === name) ?? {}, 'content') ?? '';
  const main = first('main');
  let base = new URL(source, origin);
  try { base = new URL(attr(first('base') ?? {}, 'href') ?? base, base); } catch { /* invalid base */ }
  const anchors = elements.filter(node => ['a', 'area'].includes(node.tagName) && attr(node, 'href') !== undefined);
  const links = anchors.map(node => {
    const ancestors = [];
    for (let parent = node; parent; parent = parent.parentNode) ancestors.push(parent);
    const inMain = ancestors.some(parent => parent.tagName === 'main');
    const landmark = ancestors.find(parent => ['header', 'footer', 'nav'].includes(parent.tagName));
    const breadcrumb = landmark?.tagName === 'nav' && /\bbreadcrumbs?\b/iu.test(attr(landmark, 'class') ?? '');
    const placement = breadcrumb ? 'breadcrumb' : landmark?.tagName === 'nav' ? 'nav' : inMain ? 'content' :
      ancestors.some(parent => parent.tagName === 'footer') ? 'footer' :
      ancestors.some(parent => parent.tagName === 'header') ? 'header' : 'template';
    const region = inMain ? 'main' : ancestors.some(parent => parent.tagName === 'footer') ? 'footer' :
      ancestors.some(parent => parent.tagName === 'header') ? 'header' : 'other';
    const href = attr(node, 'href');
    const labels = (attr(node, 'aria-labelledby') ?? '').split(/\s+/u).map(id => ids.get(id)).filter(Boolean);
    const name = labels.map(label => text(label, { accessible: true, includeHidden: true })).join(' ') ||
      attr(node, 'aria-label') || text(node, { accessible: true }) || attr(node, 'alt') || attr(node, 'title') || '';
    const contextNode = ancestors.find(parent => ['p', 'li', 'article', 'td'].includes(parent.tagName));
    return {
      source, href, resolved: resolveSiteHref(href, base, origin), inMain, placement, region,
      hidden: ancestors.some(hidden),
      anchor: normalize(text(node) || name), accessibleName: normalize(name),
      context: normalize(text(contextNode)).slice(0, 500),
    };
  });
  const canonical = first('link', node => (attr(node, 'rel') ?? '').toLowerCase().split(/\s+/u).includes('canonical'));
  return {
    links, ids: new Set(ids.keys()), hasMain: Boolean(main), mainText: normalize(text(main)),
    meta: {
      title: normalize(text(first('title'))), description: metadata('description'),
      canonical: attr(canonical ?? {}, 'href') ?? '', robots: metadata('robots'),
      h1: normalize(text(first('h1'))),
    },
  };
}
