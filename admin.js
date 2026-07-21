const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const ADMIN_ROOT = new URL('./', document.baseURI);
const API = new URL('api', ADMIN_ROOT).href;
const resolveImage = value => { try { return new URL(String(value || 'favicon.svg').replace(/^\//,''), ADMIN_ROOT).href; } catch { return new URL('favicon.svg', ADMIN_ROOT).href; } };

const state = {
  token: localStorage.getItem('jb3d:adminToken') || sessionStorage.getItem('jb3d:adminToken') || '',
  importToken: localStorage.getItem('jb3d:importToken') || '',
  catalog: null,
  dirty: false,
  editingId: null,
  filter: '',
  pendingImports: [],
};

const clone = value => JSON.parse(JSON.stringify(value));
const slugify = value => String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');
const safeText = value => String(value ?? '').trim();
const num = value => {
  const parsed = Number(String(value ?? '').replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : 0;
};

async function api(path, options = {}) {
  const headers = new Headers(options.headers || {});
  headers.set('Accept', 'application/json');
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  if (state.token) headers.set('Authorization', `Bearer ${state.token}`);
  const response = await fetch(`${API}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Erro ${response.status}`);
  return payload;
}

async function loadCatalog() {
  let catalog;
  const published = localStorage.getItem('jb3d:publishedCatalog');
  if (published) {
    try { catalog = JSON.parse(published); } catch {}
  }
  if (!catalog && window.JB3D_DEMO_CATALOG) catalog = clone(window.JB3D_DEMO_CATALOG);
  if (!catalog) throw new Error('Não foi possível carregar o catálogo de demonstração.');
  const draft = localStorage.getItem('jb3d:catalogDraft');
  if (draft) {
    try {
      const parsed = JSON.parse(draft);
      if (parsed?.products) { catalog = parsed; state.dirty = true; }
    } catch {}
  }
  state.catalog = catalog;
  normalizeCatalog();
  renderAll();
  loadPendingImports();
}

function normalizeCatalog() {
  const catalog = state.catalog;
  catalog.brand ||= {};
  catalog.brand.theme ||= { accent: '#7c3aed', accent2: '#ec4899', surface: '#0b0b10', radius: 24 };
  catalog.hero ||= {};
  catalog.categories ||= [];
  catalog.products ||= [];
  catalog.products = catalog.products.map((product, index) => ({
    active: true,
    featured: false,
    images: [],
    variants: [],
    tags: [],
    specs: [],
    order: index,
    ...product,
    id: product.id || slugify(product.title) || `produto-${Date.now()}-${index}`,
  }));
}

function renderAll() {
  renderMetrics();
  renderProducts();
  fillBrandForm();
  fillExtension();
  updateSyncStatus();
}

function renderMetrics() {
  const products = state.catalog.products || [];
  $('#metricProducts').textContent = products.filter(item => item.active !== false).length;
  $('#metricFeatured').textContent = products.filter(item => item.featured).length;
  $('#metricCategories').textContent = state.catalog.categories.filter(item => item.id !== 'todos').length;
  $('#metricUpdated').textContent = state.catalog.updatedAt ? new Date(state.catalog.updatedAt).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }) : 'Rascunho';
}

function renderProducts() {
  const term = normalize(state.filter);
  const categoryMap = Object.fromEntries(state.catalog.categories.map(category => [category.id, category.name]));
  const products = [...state.catalog.products]
    .filter(product => !term || normalize([product.title, product.category, ...(product.tags || [])].join(' ')).includes(term))
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const list = $('#productAdminList');
  if (!products.length) {
    list.innerHTML = '<div class="empty-admin">Nenhum produto encontrado.</div>';
    return;
  }
  list.innerHTML = products.map(product => `
    <article class="admin-product" data-id="${escapeHtml(product.id)}">
      <img src="${escapeHtml(resolveImage(product.images?.[0]))}" alt="" referrerpolicy="no-referrer" onerror="this.src='${resolveImage('favicon.svg')}'">
      <div class="admin-product-title"><strong>${escapeHtml(product.title)}</strong><small>${escapeHtml(product.shortDescription || product.sourceUrl || 'Sem resumo')}</small></div>
      <span class="product-pill">${escapeHtml(categoryMap[product.category] || product.category || 'Sem categoria')}</span>
      <span class="admin-price">${money.format(Number(product.price || 0))}</span>
      <span class="status-pill ${product.active !== false ? 'active' : ''}">${product.active !== false ? 'Publicado' : 'Oculto'}</span>
      <div class="product-row-actions"><button data-action="up" title="Mover para cima">↑</button><button data-action="down" title="Mover para baixo">↓</button><button data-action="edit" title="Editar">✎</button></div>
    </article>`).join('');
  $$('.admin-product').forEach(row => row.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.action;
    if (action === 'edit' || !action) openProductEditor(row.dataset.id);
    if (action === 'up' || action === 'down') moveProduct(row.dataset.id, action === 'up' ? -1 : 1);
  }));
}

function normalize(value) {
  return String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
}

function moveProduct(id, direction) {
  const ordered = [...state.catalog.products].sort((a, b) => (a.order || 0) - (b.order || 0));
  const index = ordered.findIndex(item => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= ordered.length) return;
  [ordered[index], ordered[target]] = [ordered[target], ordered[index]];
  ordered.forEach((item, order) => item.order = order);
  state.catalog.products = ordered;
  markDirty();
  renderProducts();
}

function openProductEditor(id = null) {
  state.editingId = id;
  const product = id ? state.catalog.products.find(item => item.id === id) : {
    id: '', title: '', category: firstCategory(), badge: '', price: '', compareAtPrice: '', shortDescription: '', description: '', images: [], variants: [], tags: [], specs: [], sourceUrl: '', sourceId: '', order: state.catalog.products.length, active: true, featured: false,
  };
  const form = $('#productForm');
  $('#productDialogTitle').textContent = id ? 'Editar produto' : 'Novo produto';
  $('#deleteProductButton').hidden = !id;
  fillCategorySelect(product.category);
  form.elements.id.value = product.id || '';
  form.elements.title.value = product.title || '';
  form.elements.category.value = product.category || firstCategory();
  form.elements.badge.value = product.badge || '';
  form.elements.price.value = product.price ?? '';
  form.elements.compareAtPrice.value = product.compareAtPrice ?? '';
  form.elements.shortDescription.value = product.shortDescription || '';
  form.elements.description.value = product.description || '';
  form.elements.images.value = (product.images || []).join('\n');
  form.elements.variants.value = (product.variants || []).map(item => `${item.name || ''} | ${String(item.price ?? '').replace('.', ',')} | ${item.details || ''}`).join('\n');
  form.elements.tags.value = (product.tags || []).join(', ');
  form.elements.specs.value = (product.specs || []).join('; ');
  form.elements.sourceUrl.value = product.sourceUrl || '';
  form.elements.sourceId.value = product.sourceId || '';
  form.elements.order.value = product.order ?? state.catalog.products.length;
  form.elements.active.checked = product.active !== false;
  form.elements.featured.checked = Boolean(product.featured);
  $('#productDialog').showModal();
}

function firstCategory() {
  return state.catalog.categories.find(item => item.id !== 'todos')?.id || 'outros';
}
function fillCategorySelect(selected) {
  const categories = state.catalog.categories.filter(item => item.id !== 'todos');
  if (!categories.length) categories.push({ id: 'outros', name: 'Outros' });
  $('#productCategory').innerHTML = categories.map(category => `<option value="${escapeHtml(category.id)}" ${category.id === selected ? 'selected' : ''}>${escapeHtml(category.name)}</option>`).join('');
}

function saveProductFromForm(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const title = safeText(form.elements.title.value);
  if (!title) return toast('Informe o título do produto');
  const idBase = state.editingId || slugify(title) || `produto-${Date.now()}`;
  let id = idBase;
  if (!state.editingId) {
    let suffix = 2;
    while (state.catalog.products.some(item => item.id === id)) id = `${idBase}-${suffix++}`;
  }
  const product = {
    id,
    title,
    category: safeText(form.elements.category.value),
    badge: safeText(form.elements.badge.value),
    price: num(form.elements.price.value),
    compareAtPrice: num(form.elements.compareAtPrice.value) || undefined,
    shortDescription: safeText(form.elements.shortDescription.value),
    description: safeText(form.elements.description.value),
    images: form.elements.images.value.split(/\r?\n/).map(safeText).filter(Boolean),
    variants: parseVariants(form.elements.variants.value),
    tags: form.elements.tags.value.split(',').map(safeText).filter(Boolean),
    specs: form.elements.specs.value.split(';').map(safeText).filter(Boolean),
    sourceUrl: safeText(form.elements.sourceUrl.value),
    sourceId: safeText(form.elements.sourceId.value),
    order: num(form.elements.order.value),
    active: form.elements.active.checked,
    featured: form.elements.featured.checked,
    updatedAt: new Date().toISOString(),
  };
  const index = state.catalog.products.findIndex(item => item.id === state.editingId);
  if (index >= 0) state.catalog.products[index] = { ...state.catalog.products[index], ...product };
  else state.catalog.products.push(product);
  $('#productDialog').close();
  markDirty();
  renderMetrics();
  renderProducts();
  toast('Produto salvo no rascunho');
}

function parseVariants(text) {
  return String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [name, price, ...details] = line.split('|').map(item => item.trim());
    return { name, price: num(price), details: details.join(' | ') };
  });
}

function deleteCurrentProduct() {
  if (!state.editingId) return;
  if (!confirm('Excluir este produto do catálogo?')) return;
  state.catalog.products = state.catalog.products.filter(item => item.id !== state.editingId);
  $('#productDialog').close();
  markDirty();
  renderMetrics();
  renderProducts();
  toast('Produto excluído do rascunho');
}

function fillBrandForm() {
  const form = $('#brandForm');
  const brand = state.catalog.brand || {};
  const hero = state.catalog.hero || {};
  const values = {
    name: brand.name, tagline: brand.tagline, description: brand.description, whatsapp: brand.whatsapp, instagram: brand.instagram, location: brand.location, shippingText: brand.shippingText,
    heroEyebrow: hero.eyebrow, heroTitle: hero.title, heroSubtitle: hero.subtitle, primaryCta: hero.primaryCta, heroBadges: (hero.badges || []).join(', '),
    accent: brand.theme?.accent || '#7c3aed', accent2: brand.theme?.accent2 || '#ec4899', surface: brand.theme?.surface || '#0b0b10',
  };
  Object.entries(values).forEach(([name, value]) => { if (form.elements[name]) form.elements[name].value = value || ''; });
}

function saveBrand(event) {
  event.preventDefault();
  const form = event.currentTarget;
  state.catalog.brand = {
    ...state.catalog.brand,
    name: safeText(form.elements.name.value),
    tagline: safeText(form.elements.tagline.value),
    description: safeText(form.elements.description.value),
    whatsapp: safeText(form.elements.whatsapp.value).replace(/\D/g, ''),
    instagram: safeText(form.elements.instagram.value),
    location: safeText(form.elements.location.value),
    shippingText: safeText(form.elements.shippingText.value),
    theme: {
      ...state.catalog.brand.theme,
      accent: form.elements.accent.value,
      accent2: form.elements.accent2.value,
      surface: form.elements.surface.value,
    },
  };
  state.catalog.hero = {
    ...state.catalog.hero,
    eyebrow: safeText(form.elements.heroEyebrow.value),
    title: safeText(form.elements.heroTitle.value),
    subtitle: safeText(form.elements.heroSubtitle.value),
    primaryCta: safeText(form.elements.primaryCta.value),
    badges: form.elements.heroBadges.value.split(',').map(safeText).filter(Boolean),
  };
  markDirty();
  toast('Identidade aplicada ao rascunho');
  refreshPreview();
}

function markDirty() {
  state.dirty = true;
  localStorage.setItem('jb3d:catalogDraft', JSON.stringify(state.catalog));
  updateSyncStatus();
}
function updateSyncStatus(error = false) {
  const status = $('#syncStatus');
  status.classList.toggle('dirty', state.dirty && !error);
  status.classList.toggle('error', error);
  status.lastChild.textContent = error ? 'Erro na sincronização' : state.dirty ? 'Alterações não publicadas' : 'Sincronizado';
}

async function publishCatalog() {
  const button = $('#publishButton');
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Publicando…';
  try {
    const previous = localStorage.getItem('jb3d:publishedCatalog');
    if (previous) {
      const backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
      backups.unshift({ createdAt: new Date().toISOString(), catalog: JSON.parse(previous) });
      localStorage.setItem('jb3d:catalogBackups', JSON.stringify(backups.slice(0, 12)));
    }
    state.catalog.updatedAt = new Date().toISOString();
    state.catalog.schemaVersion = 1;
    localStorage.setItem('jb3d:publishedCatalog', JSON.stringify(state.catalog));
    state.dirty = false;
    localStorage.removeItem('jb3d:catalogDraft');
    updateSyncStatus();
    renderMetrics();
    refreshPreview(true);
    toast('Prévia publicada neste dispositivo');
  } catch (error) {
    updateSyncStatus(true);
    toast(error.message || 'Falha ao publicar');
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

function exportJson() {
  const blob = new Blob([JSON.stringify(state.catalog, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `catalogo-jb3d-${new Date().toISOString().slice(0,10)}.json`;
  anchor.click();
  URL.revokeObjectURL(url);
}

async function importJson(file) {
  try {
    const parsed = JSON.parse(await file.text());
    if (!Array.isArray(parsed.products)) throw new Error('JSON sem lista de produtos');
    state.catalog = parsed;
    normalizeCatalog();
    markDirty();
    renderAll();
    toast('Arquivo importado para o rascunho');
  } catch (error) { toast(error.message || 'Arquivo inválido'); }
}

async function loadPendingImports() {
  try { state.pendingImports = JSON.parse(localStorage.getItem('jb3d:pendingImports') || '[]'); }
  catch { state.pendingImports = []; }
  renderImportInbox();
}

function renderImportInbox() {
  const box = $('#importInbox');
  const imports = state.pendingImports;
  box.hidden = imports.length === 0;
  $('#pendingImportCount').textContent = imports.length;
  $('#pendingImportPreview').textContent = imports.slice(0, 4).map(item => item.title).filter(Boolean).join(' • ') + (imports.length > 4 ? ` • +${imports.length - 4}` : '');
}

async function acceptPendingImports() {
  if (!state.pendingImports.length) return;
  const acceptedIds = [];
  for (const imported of state.pendingImports) {
    const existingIndex = state.catalog.products.findIndex(item =>
      (imported.sourceId && item.sourceId === imported.sourceId) ||
      (imported.sourceUrl && item.sourceUrl === imported.sourceUrl)
    );
    if (existingIndex >= 0) {
      const current = state.catalog.products[existingIndex];
      state.catalog.products[existingIndex] = {
        ...current,
        ...imported,
        id: current.id,
        active: current.active,
        featured: current.featured,
        order: current.order,
        badge: current.badge || imported.badge,
        importStatus: 'reviewed',
      };
    } else {
      let base = slugify(imported.title) || `produto-${Date.now()}`;
      let id = base;
      let suffix = 2;
      while (state.catalog.products.some(item => item.id === id)) id = `${base}-${suffix++}`;
      state.catalog.products.push({
        ...imported,
        id,
        active: false,
        featured: false,
        order: state.catalog.products.length,
        importStatus: 'pending-review',
      });
    }
    acceptedIds.push(imported.importId);
  }
  state.pendingImports = [];
  localStorage.removeItem('jb3d:pendingImports');
  markDirty();
  renderAll();
  renderImportInbox();
  toast('Produtos adicionados ao rascunho para revisão');
}

function fillExtension() {
  $('#extensionUrl').value = new URL('./', location.href).href;
  $('#importToken').value = state.importToken;
}
function saveImportToken() {
  state.importToken = $('#importToken').value.trim();
  localStorage.setItem('jb3d:importToken', state.importToken);
  toast('Token de importação salvo neste dispositivo');
}

async function loadBackups() {
  const list = $('#backupList');
  const backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
  if (!backups.length) {
    list.innerHTML = '<div class="empty-admin">Nenhuma versão anterior disponível neste dispositivo.</div>';
    return;
  }
  list.innerHTML = backups.map((item, index) => `<div class="backup-row"><div><strong>${new Date(item.createdAt).toLocaleString('pt-BR')}</strong><small>${item.catalog?.products?.length || 0} produtos • backup local</small></div><button data-restore="${index}">Restaurar versão</button></div>`).join('');
  $$('[data-restore]').forEach(button => button.addEventListener('click', () => restoreBackup(Number(button.dataset.restore))));
}

async function restoreBackup(index) {
  if (!confirm('Restaurar esta versão local?')) return;
  const backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
  const selected = backups[index];
  if (!selected?.catalog) return toast('Backup inválido');
  state.catalog = clone(selected.catalog);
  normalizeCatalog();
  localStorage.setItem('jb3d:publishedCatalog', JSON.stringify(state.catalog));
  state.dirty = false;
  localStorage.removeItem('jb3d:catalogDraft');
  renderAll();
  refreshPreview(true);
  toast('Versão local restaurada');
}

function refreshPreview() {
  const iframe = $('#catalogPreview');
  iframe.src = `index.html?preview=${Date.now()}`;
  if (state.dirty) toast('Publique o rascunho para atualizar a prévia pública');
}

function switchView(view) {
  $$('.sidebar nav button').forEach(button => button.classList.toggle('active', button.dataset.view === view));
  $$('.admin-view').forEach(section => section.classList.toggle('active', section.id === `view-${view}`));
  const labels = {
    products: ['CATÁLOGO', 'Produtos'], brand: ['DESIGN', 'Identidade'], extension: ['AUTOMAÇÃO', 'Extensão Shopee'], backups: ['SEGURANÇA', 'Histórico'],
  };
  $('#viewKicker').textContent = labels[view][0];
  $('#viewTitle').textContent = labels[view][1];
  $('.sidebar').classList.remove('open');
  if (view === 'backups') loadBackups();
}

function toast(message) {
  const element = $('#adminToast');
  element.textContent = message;
  element.classList.add('show');
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.classList.remove('show'), 2600);
}

function login(event) { event?.preventDefault(); $('#loginScreen').hidden = true; $('#adminShell').hidden = false; loadCatalog(); }
function logout() { localStorage.removeItem('jb3d:catalogDraft'); location.reload(); }

function bindEvents() {
  $('#loginForm').addEventListener('submit', login);
  $$('.sidebar nav button').forEach(button => button.addEventListener('click', () => switchView(button.dataset.view)));
  $('#mobileMenu').addEventListener('click', () => $('.sidebar').classList.toggle('open'));
  $('#logoutButton').addEventListener('click', logout);
  $('#publishButton').addEventListener('click', publishCatalog);
  $('#newProductButton').addEventListener('click', () => openProductEditor());
  $('#productSearch').addEventListener('input', event => { state.filter = event.target.value; renderProducts(); });
  $('#productForm').addEventListener('submit', saveProductFromForm);
  $('#closeProductDialog').addEventListener('click', () => $('#productDialog').close());
  $('#cancelProductButton').addEventListener('click', () => $('#productDialog').close());
  $('#deleteProductButton').addEventListener('click', deleteCurrentProduct);
  $('#brandForm').addEventListener('submit', saveBrand);
  $('#refreshPreview').addEventListener('click', () => refreshPreview());
  $('#exportJsonButton').addEventListener('click', exportJson);
  $('#importJsonButton').addEventListener('click', () => $('#jsonFileInput').click());
  $('#jsonFileInput').addEventListener('change', event => event.target.files?.[0] && importJson(event.target.files[0]));
  $('#saveImportToken').addEventListener('click', saveImportToken);
  $$('[data-copy]').forEach(button => button.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($(button.dataset.copy).value); toast('Copiado'); } catch { toast('Copie o texto manualmente'); }
  }));
  $('#refreshBackups').addEventListener('click', loadBackups);
  $('#acceptImportsButton').addEventListener('click', acceptPendingImports);
  window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
}

bindEvents();
$('#loginScreen').hidden = true;
$('#adminShell').hidden = false;
loadCatalog();
