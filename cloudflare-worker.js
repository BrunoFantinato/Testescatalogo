const KEYS = {
  catalog: 'catalog:published',
  imports: 'imports:pending',
  backupIndex: 'backups:index',
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    try {
      if (!env.CATALOG_KV) throw new Error('Binding CATALOG_KV não configurado.');
      const route = `${request.method} ${url.pathname}`;

      if (route === 'GET /api/health') return json({ ok: true, service: 'JB3D Catalog API', now: new Date().toISOString() }, 200, cors);

      if (route === 'GET /api/catalog') {
        const catalog = await env.CATALOG_KV.get(KEYS.catalog, 'json');
        if (!catalog) return json({ ok: true, catalog: null, empty: true }, 200, cors);
        return json({ ok: true, catalog }, 200, { ...cors, 'Cache-Control': 'public, max-age=30, s-maxage=60' });
      }

      if (route === 'POST /api/import') {
        requireToken(request, env.IMPORT_TOKEN, 'Token de importação inválido.');
        const body = await readJson(request, 2_000_000);
        const incoming = Array.isArray(body.products) ? body.products : [];
        if (!incoming.length) throw httpError(400, 'Nenhum produto recebido.');
        if (incoming.length > 200) throw httpError(400, 'Limite de 200 produtos por envio.');
        const pending = await env.CATALOG_KV.get(KEYS.imports, 'json') || [];
        let added = 0;
        let updated = 0;
        for (const raw of incoming) {
          const product = sanitizeImportedProduct(raw);
          if (!product.title || !product.images.length) continue;
          const index = pending.findIndex(item => sameSource(item, product));
          if (index >= 0) {
            pending[index] = { ...pending[index], ...product, importId: pending[index].importId, receivedAt: new Date().toISOString() };
            updated += 1;
          } else {
            pending.unshift({ ...product, importId: crypto.randomUUID(), receivedAt: new Date().toISOString() });
            added += 1;
          }
        }
        const limited = pending.slice(0, 600);
        await env.CATALOG_KV.put(KEYS.imports, JSON.stringify(limited));
        return json({ ok: true, received: added + updated, added, updated, pending: limited.length }, 200, cors);
      }

      if (url.pathname.startsWith('/api/admin/')) requireToken(request, env.ADMIN_TOKEN, 'Token administrativo inválido.');

      if (route === 'GET /api/admin/status') {
        const [catalog, imports] = await Promise.all([
          env.CATALOG_KV.get(KEYS.catalog, 'json'),
          env.CATALOG_KV.get(KEYS.imports, 'json'),
        ]);
        return json({ ok: true, products: catalog?.products?.length || 0, categories: catalog?.categories?.length || 0, imports: imports?.length || 0, updatedAt: catalog?.updatedAt || null }, 200, cors);
      }

      if (route === 'GET /api/admin/catalog') {
        const [catalog, imports, backups] = await Promise.all([
          env.CATALOG_KV.get(KEYS.catalog, 'json'),
          env.CATALOG_KV.get(KEYS.imports, 'json'),
          listBackups(env),
        ]);
        return json({ ok: true, catalog, imports: imports || [], backups }, 200, cors);
      }

      if (route === 'PUT /api/admin/catalog') {
        const body = await readJson(request, 6_000_000);
        const catalog = sanitizeCatalog(body.catalog);
        const previous = await env.CATALOG_KV.get(KEYS.catalog, 'json');
        if (previous) await saveBackup(env, previous);
        catalog.updatedAt = new Date().toISOString();
        catalog.schemaVersion = Math.max(2, Number(catalog.schemaVersion || 0));
        await env.CATALOG_KV.put(KEYS.catalog, JSON.stringify(catalog));
        const consumed = Array.isArray(body.consumedImportIds) ? body.consumedImportIds.map(String) : [];
        if (consumed.length) {
          const pending = await env.CATALOG_KV.get(KEYS.imports, 'json') || [];
          await env.CATALOG_KV.put(KEYS.imports, JSON.stringify(pending.filter(item => !consumed.includes(String(item.importId)))));
        }
        return json({ ok: true, updatedAt: catalog.updatedAt, products: catalog.products.length }, 200, cors);
      }

      if (route === 'GET /api/admin/imports') {
        const imports = await env.CATALOG_KV.get(KEYS.imports, 'json') || [];
        return json({ ok: true, imports }, 200, cors);
      }

      if (route === 'POST /api/admin/imports/action') {
        const body = await readJson(request, 200_000);
        const ids = Array.isArray(body.ids) ? body.ids.map(String) : [];
        if (!ids.length) throw httpError(400, 'Nenhum item selecionado.');
        const imports = await env.CATALOG_KV.get(KEYS.imports, 'json') || [];
        const remaining = imports.filter(item => !ids.includes(String(item.importId)));
        await env.CATALOG_KV.put(KEYS.imports, JSON.stringify(remaining));
        return json({ ok: true, removed: imports.length - remaining.length, pending: remaining.length }, 200, cors);
      }

      if (route === 'GET /api/admin/backups') {
        return json({ ok: true, backups: await listBackups(env) }, 200, cors);
      }

      if (route === 'POST /api/admin/backups/restore') {
        const body = await readJson(request, 100_000);
        const id = String(body.id || '');
        if (!id) throw httpError(400, 'Informe o backup.');
        const catalog = await env.CATALOG_KV.get(`backup:${id}`, 'json');
        if (!catalog) throw httpError(404, 'Backup não encontrado.');
        return json({ ok: true, catalog }, 200, cors);
      }

      return json({ ok: false, error: 'Rota não encontrada.' }, 404, cors);
    } catch (error) {
      const status = Number(error.status || 500);
      return json({ ok: false, error: status >= 500 ? error.message || 'Erro interno.' : error.message }, status, cors);
    }
  },
};

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '*';
  const allow = String(env.ALLOWED_ORIGINS || '*').split(',').map(item => item.trim()).filter(Boolean);
  const allowedOrigin = allow.includes('*') || allow.includes(origin) || origin.startsWith('chrome-extension://') ? origin : allow[0] || '*';
  return {
    'Access-Control-Allow-Origin': allowedOrigin,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, X-Import-Token',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, OPTIONS',
    'Access-Control-Max-Age': '86400',
    'Vary': 'Origin',
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  };
}
function json(data, status, headers) {
  return new Response(JSON.stringify(data), { status, headers });
}
function httpError(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}
function requireToken(request, expected, message) {
  if (!expected) throw httpError(500, 'Secret não configurado no Worker.');
  const bearer = request.headers.get('Authorization')?.replace(/^Bearer\s+/i, '') || '';
  const importToken = request.headers.get('X-Import-Token') || '';
  const supplied = bearer || importToken;
  if (!constantTimeEqual(supplied, expected)) throw httpError(401, message);
}
function constantTimeEqual(a, b) {
  a = String(a || '');
  b = String(b || '');
  if (a.length !== b.length) return false;
  let result = 0;
  for (let i = 0; i < a.length; i += 1) result |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return result === 0;
}
async function readJson(request, maxBytes) {
  const length = Number(request.headers.get('Content-Length') || 0);
  if (length && length > maxBytes) throw httpError(413, 'Arquivo muito grande.');
  const text = await request.text();
  if (text.length > maxBytes) throw httpError(413, 'Arquivo muito grande.');
  try { return JSON.parse(text || '{}'); }
  catch { throw httpError(400, 'JSON inválido.'); }
}
function cleanText(value, max = 5000) {
  return String(value || '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
}
function cleanUrl(value) {
  const text = cleanText(value, 3000);
  if (!text) return '';
  try {
    const url = new URL(text);
    if (!['http:', 'https:'].includes(url.protocol)) return '';
    return url.href;
  } catch { return ''; }
}
function sanitizeImportedProduct(raw = {}) {
  return {
    title: cleanText(raw.title, 300),
    shortDescription: cleanText(raw.shortDescription || raw.description, 600),
    description: cleanText(raw.description, 10000),
    images: [...new Set((Array.isArray(raw.images) ? raw.images : []).map(cleanUrl).filter(Boolean))].slice(0, 24),
    variants: (Array.isArray(raw.variants) ? raw.variants : []).slice(0, 80).map(item => ({ name: cleanText(item?.name, 180), details: cleanText(item?.details, 500), price: finiteNumber(item?.price) })),
    tags: (Array.isArray(raw.tags) ? raw.tags : []).slice(0, 50).map(item => cleanText(item, 80)).filter(Boolean),
    specs: (Array.isArray(raw.specs) ? raw.specs : []).slice(0, 50).map(item => cleanText(item, 220)).filter(Boolean),
    sourceUrl: cleanUrl(raw.sourceUrl),
    sourceId: cleanText(raw.sourceId, 120),
    suggestedCategory: cleanText(raw.suggestedCategory || raw.category, 80),
    price: finiteNumber(raw.price),
    compareAtPrice: finiteNumber(raw.compareAtPrice),
    rawMeta: {
      capturedAt: cleanText(raw.rawMeta?.capturedAt, 80) || new Date().toISOString(),
      method: cleanText(raw.rawMeta?.method, 80),
      statusLabel: cleanText(raw.rawMeta?.statusLabel, 100),
      statusConfidence: cleanText(raw.rawMeta?.statusConfidence, 40),
      pageTitle: cleanText(raw.rawMeta?.pageTitle, 300),
    },
  };
}
function sameSource(a, b) {
  return Boolean((a.sourceId && b.sourceId && a.sourceId === b.sourceId) || (a.sourceUrl && b.sourceUrl && a.sourceUrl === b.sourceUrl));
}
function finiteNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
}
function sanitizeCatalog(raw = {}) {
  if (!raw || !Array.isArray(raw.products) || !Array.isArray(raw.categories)) throw httpError(400, 'Estrutura de catálogo inválida.');
  if (raw.products.length > 2500) throw httpError(400, 'Limite de 2.500 produtos.');
  const categories = raw.categories.slice(0, 100).map((item, index) => ({
    id: cleanText(item.id, 80),
    name: cleanText(item.name, 160),
    icon: cleanText(item.icon, 8),
    short: cleanText(item.short, 80),
    description: cleanText(item.description, 1500),
    card: cleanText(item.card, 800),
    colors: (Array.isArray(item.colors) ? item.colors : []).slice(0, 2).map(color => /^#[0-9a-f]{6}$/i.test(color) ? color : '#0A3A73'),
    bg: /^#[0-9a-f]{6}$/i.test(item.bg) ? item.bg : '#031326',
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
  })).filter(item => item.id && item.name);
  const categoryIds = new Set(categories.map(item => item.id));
  const products = raw.products.map((item, index) => ({
    id: cleanText(item.id, 120) || `produto-${index + 1}`,
    title: cleanText(item.title, 300),
    category: categoryIds.has(item.category) ? item.category : categories.find(cat => cat.id !== 'todos')?.id || 'todos',
    badge: cleanText(item.badge, 100),
    shortDescription: cleanText(item.shortDescription, 700),
    description: cleanText(item.description, 10000),
    images: [...new Set((Array.isArray(item.images) ? item.images : []).map(value => String(value).startsWith('data:image/') ? String(value).slice(0, 1_500_000) : cleanUrl(value)).filter(Boolean))].slice(0, 24),
    variants: (Array.isArray(item.variants) ? item.variants : []).slice(0, 80).map(value => ({ name: cleanText(value?.name, 180), details: cleanText(value?.details, 700) })),
    tags: (Array.isArray(item.tags) ? item.tags : []).slice(0, 50).map(value => cleanText(value, 80)).filter(Boolean),
    specs: (Array.isArray(item.specs) ? item.specs : []).slice(0, 50).map(value => cleanText(value, 240)).filter(Boolean),
    sourceUrl: cleanUrl(item.sourceUrl),
    sourceId: cleanText(item.sourceId, 120),
    order: Number.isFinite(Number(item.order)) ? Number(item.order) : index,
    active: item.active !== false,
    featured: Boolean(item.featured),
    updatedAt: cleanText(item.updatedAt, 80),
  })).filter(item => item.title);
  return {
    schemaVersion: Number(raw.schemaVersion || 2),
    updatedAt: new Date().toISOString(),
    brand: {
      name: cleanText(raw.brand?.name, 120),
      tagline: cleanText(raw.brand?.tagline, 240),
      description: cleanText(raw.brand?.description, 2000),
      logoUrl: 'jb3d-logo-transparente.png',
      whatsapp: cleanText(raw.brand?.whatsapp, 30).replace(/\D/g, ''),
      instagram: cleanText(raw.brand?.instagram, 120),
      instagramUrl: cleanUrl(raw.brand?.instagramUrl),
      shopeeStoreUrl: cleanUrl(raw.brand?.shopeeStoreUrl),
      location: cleanText(raw.brand?.location, 160),
      shippingText: cleanText(raw.brand?.shippingText, 300),
      theme: raw.brand?.theme || {},
    },
    hero: {
      eyebrow: cleanText(raw.hero?.eyebrow, 160),
      title: cleanText(raw.hero?.title, 400),
      subtitle: cleanText(raw.hero?.subtitle, 1200),
      primaryCta: cleanText(raw.hero?.primaryCta, 120),
      secondaryCta: cleanText(raw.hero?.secondaryCta, 120),
      badges: (Array.isArray(raw.hero?.badges) ? raw.hero.badges : []).slice(0, 12).map(value => cleanText(value, 120)).filter(Boolean),
    },
    categories,
    products,
  };
}
async function saveBackup(env, catalog) {
  const id = `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
  const key = `backup:${id}`;
  await env.CATALOG_KV.put(key, JSON.stringify(catalog), { expirationTtl: 60 * 60 * 24 * 180 });
  const index = await env.CATALOG_KV.get(KEYS.backupIndex, 'json') || [];
  index.unshift({ id, createdAt: new Date().toISOString(), products: catalog.products?.length || 0, categories: catalog.categories?.length || 0 });
  const keep = index.slice(0, 30);
  await env.CATALOG_KV.put(KEYS.backupIndex, JSON.stringify(keep));
}
async function listBackups(env) {
  return await env.CATALOG_KV.get(KEYS.backupIndex, 'json') || [];
}
