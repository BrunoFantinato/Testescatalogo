const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const clone = value => JSON.parse(JSON.stringify(value));

const state = {
  mode: 'remote',
  apiUrl: localStorage.getItem('jb3d:apiUrl') || window.JB3D_CONFIG?.apiUrl || '',
  adminToken: localStorage.getItem('jb3d:adminToken') || sessionStorage.getItem('jb3d:adminToken') || '',
  importToken: localStorage.getItem('jb3d:importToken') || '',
  catalogUrl: localStorage.getItem('jb3d:catalogUrl') || location.href.replace(/admin\.html.*$/, ''),
  catalog: clone(window.JB3D_DEMO_CATALOG),
  imports: [],
  backups: [],
  dirty: false,
  editingProductId: null,
  editingCategoryId: null,
  productCategory: 'todos',
  productQuery: '',
  consumedImportIds: new Set(),
};

function normalizeUrl(value) {
  return String(value || '').trim().replace(/\/+$/, '');
}
function escapeHtml(value = '') {
  return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
}
function normalize(value = '') {
  return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}
function slugify(value = '') {
  return normalize(value).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80);
}
function safeText(value = '') {
  return String(value).trim().slice(0, 5000);
}
function toast(message, type = '') {
  const element = $('#adminToast');
  element.textContent = message;
  element.className = `toast show ${type}`;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => element.className = 'toast', 2600);
}
function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}
function activeCategories() {
  return [...(state.catalog.categories || [])].filter(item => item.id !== 'todos').sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
}
function categoryName(id) {
  return state.catalog.categories?.find(item => item.id === id)?.name || id || 'Sem categoria';
}
function markDirty() {
  state.dirty = true;
  localStorage.setItem('jb3d:catalogDraft', JSON.stringify(state.catalog));
  updateSyncStatus();
  renderMetrics();
}
function updateSyncStatus(error = false) {
  const status = $('#syncStatus');
  status.classList.toggle('dirty', state.dirty && !error);
  status.classList.toggle('error', error);
  $('span', status).textContent = error ? 'Erro de sincronização' : state.dirty ? 'Alterações não publicadas' : state.mode === 'remote' ? 'Cloudflare sincronizado' : 'Modo local';
}

async function api(path, options = {}) {
  if (state.mode !== 'remote') throw new Error('A central está em modo local.');
  const base = normalizeUrl(state.apiUrl);
  if (!base) throw new Error('Configure a URL da API.');
  const headers = new Headers(options.headers || {});
  if (state.adminToken) headers.set('Authorization', `Bearer ${state.adminToken}`);
  if (options.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
  const response = await fetch(`${base}${path}`, { ...options, headers, cache: 'no-store' });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Erro HTTP ${response.status}`);
  return payload;
}

async function connectRemote() {
  state.apiUrl = normalizeUrl(state.apiUrl);
  const payload = await api('/api/admin/catalog');
  if (payload.catalog) state.catalog = payload.catalog;
  state.imports = Array.isArray(payload.imports) ? payload.imports : [];
  state.backups = Array.isArray(payload.backups) ? payload.backups : [];
  state.mode = 'remote';
  state.dirty = false;
  localStorage.removeItem('jb3d:catalogDraft');
  showStudio();
  renderAll();
}

function connectLocal() {
  state.mode = 'local';
  try {
    const stored = localStorage.getItem('jb3d:catalogDraft') || localStorage.getItem('jb3d:publishedCatalog');
    if (stored) state.catalog = JSON.parse(stored);
    state.imports = JSON.parse(localStorage.getItem('jb3d:pendingImports') || '[]');
    state.backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
  } catch {}
  showStudio();
  renderAll();
}

function showStudio() {
  $('#loginScreen').hidden = true;
  $('#adminShell').hidden = false;
  $('#integrationApiUrl').value = state.apiUrl;
  $('#integrationAdminToken').value = state.adminToken;
  $('#integrationImportToken').value = state.importToken;
  $('#integrationCatalogUrl').value = state.catalogUrl;
}

function renderAll() {
  ensureCatalogShape();
  renderMetrics();
  renderProductFilters();
  renderProducts();
  renderImports();
  renderCategories();
  fillBrandForm();
  fillIntegrationValues();
  renderBackups();
  updateSyncStatus();
  refreshPreview();
}

function ensureCatalogShape() {
  state.catalog = state.catalog || clone(window.JB3D_DEMO_CATALOG);
  state.catalog.brand ||= {};
  state.catalog.hero ||= {};
  state.catalog.categories = Array.isArray(state.catalog.categories) ? state.catalog.categories : [];
  state.catalog.products = Array.isArray(state.catalog.products) ? state.catalog.products : [];
  if (!state.catalog.categories.some(item => item.id === 'todos')) {
    state.catalog.categories.unshift({ id: 'todos', name: 'Todos os produtos', icon: '✦', order: 0, colors: ['#0A3A73', '#83C8FF'], bg: '#031326' });
  }
}

function renderMetrics() {
  $('#metricProducts').textContent = state.catalog.products.filter(item => item.active !== false).length;
  $('#metricImports').textContent = state.imports.length;
  $('#metricCategories').textContent = activeCategories().length;
  $('#metricUpdated').textContent = formatDate(state.catalog.updatedAt);
  $('#metricMode').textContent = state.mode === 'remote' ? 'Cloudflare KV' : 'salvo neste navegador';
  $('#navImportCount').textContent = state.imports.length;
}

function renderProductFilters() {
  const products = state.catalog.products || [];
  const categories = [{ id: 'todos', name: 'Todos' }, ...activeCategories()];
  $('#productCategoryFilter').innerHTML = categories.map(category => {
    const count = category.id === 'todos' ? products.length : products.filter(item => item.category === category.id).length;
    return `<button type="button" data-category="${escapeHtml(category.id)}" class="${state.productCategory === category.id ? 'active' : ''}"><span>${escapeHtml(category.icon || '◇')}</span>${escapeHtml(category.name)}<b>${count}</b></button>`;
  }).join('');
  $$('#productCategoryFilter button').forEach(button => button.onclick = () => {
    state.productCategory = button.dataset.category;
    renderProductFilters();
    renderProducts();
  });
}

function renderProducts() {
  const term = normalize(state.productQuery);
  const products = [...state.catalog.products]
    .filter(item => state.productCategory === 'todos' || item.category === state.productCategory)
    .filter(item => !term || normalize([item.title, item.category, ...(item.tags || [])].join(' ')).includes(term))
    .sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const list = $('#productAdminList');
  if (!products.length) {
    list.innerHTML = '<div class="admin-empty"><span>◇</span><h3>Nenhum produto nesta seleção</h3><p>Adicione um produto ou escolha outra categoria.</p></div>';
    return;
  }
  list.innerHTML = products.map(product => `<article class="admin-product" data-id="${escapeHtml(product.id)}">
    <img src="${escapeHtml(product.images?.[0] || 'favicon.png')}" alt="" referrerpolicy="no-referrer" onerror="this.src='favicon.png'">
    <div class="admin-product-copy"><strong>${escapeHtml(product.title)}</strong><small>${escapeHtml(product.shortDescription || 'Sem resumo')}</small></div>
    <span class="product-pill">${escapeHtml(categoryName(product.category))}</span>
    <span class="status-pill ${product.active !== false ? 'active' : ''}">${product.active !== false ? 'Publicado' : 'Oculto'}</span>
    <div class="product-row-actions"><button data-action="up" title="Mover para cima">↑</button><button data-action="down" title="Mover para baixo">↓</button><button data-action="toggle" title="Mostrar ou ocultar">◉</button><button data-action="edit" title="Editar">✎</button></div>
  </article>`).join('');
  $$('.admin-product').forEach(row => row.addEventListener('click', event => {
    const action = event.target.closest('button')?.dataset.action;
    const id = row.dataset.id;
    if (!action || action === 'edit') openProductEditor(id);
    else if (action === 'up' || action === 'down') moveProduct(id, action === 'up' ? -1 : 1);
    else if (action === 'toggle') toggleProduct(id);
  }));
}

function moveProduct(id, direction) {
  const products = [...state.catalog.products].sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
  const index = products.findIndex(item => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= products.length) return;
  [products[index], products[target]] = [products[target], products[index]];
  products.forEach((item, order) => item.order = order);
  state.catalog.products = products;
  markDirty();
  renderProducts();
}
function toggleProduct(id) {
  const product = state.catalog.products.find(item => item.id === id);
  if (!product) return;
  product.active = product.active === false;
  markDirty();
  renderProducts();
}

function fillCategorySelect(selected, element = $('#productCategory')) {
  element.innerHTML = activeCategories().map(category => `<option value="${escapeHtml(category.id)}" ${category.id === selected ? 'selected' : ''}>${escapeHtml(category.name)}</option>`).join('');
}
function parseVariants(text) {
  return String(text || '').split(/\r?\n/).map(line => line.trim()).filter(Boolean).map(line => {
    const [name, ...details] = line.split('|').map(item => item.trim());
    return { name, details: details.join(' | ') };
  });
}
function openProductEditor(id = null) {
  state.editingProductId = id;
  const product = id ? state.catalog.products.find(item => item.id === id) : {
    id: '', title: '', category: activeCategories()[0]?.id || 'outros', badge: '', shortDescription: '', description: '', images: [], variants: [], tags: [], specs: [], sourceUrl: '', sourceId: '', order: state.catalog.products.length, active: true, featured: false,
  };
  const form = $('#productForm');
  $('#productDialogTitle').textContent = id ? 'Editar produto' : 'Novo produto';
  $('#deleteProductButton').hidden = !id;
  fillCategorySelect(product.category);
  form.elements.id.value = product.id || '';
  form.elements.title.value = product.title || '';
  form.elements.category.value = product.category || activeCategories()[0]?.id || '';
  form.elements.badge.value = product.badge || '';
  form.elements.shortDescription.value = product.shortDescription || '';
  form.elements.description.value = product.description || '';
  form.elements.images.value = (product.images || []).join('\n');
  form.elements.variants.value = (product.variants || []).map(item => `${item.name || ''} | ${item.details || ''}`).join('\n');
  form.elements.tags.value = (product.tags || []).join(', ');
  form.elements.specs.value = (product.specs || []).join('; ');
  form.elements.sourceUrl.value = product.sourceUrl || '';
  form.elements.sourceId.value = product.sourceId || '';
  form.elements.order.value = product.order ?? state.catalog.products.length;
  form.elements.active.checked = product.active !== false;
  form.elements.featured.checked = Boolean(product.featured);
  $('#productDialog').showModal();
}
function saveProduct(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const title = safeText(form.elements.title.value);
  if (!title) return toast('Informe o título do produto', 'error');
  let id = state.editingProductId || slugify(title) || `produto-${Date.now()}`;
  if (!state.editingProductId) {
    const base = id;
    let suffix = 2;
    while (state.catalog.products.some(item => item.id === id)) id = `${base}-${suffix++}`;
  }
  const data = {
    id,
    title,
    category: safeText(form.elements.category.value),
    badge: safeText(form.elements.badge.value),
    shortDescription: safeText(form.elements.shortDescription.value),
    description: safeText(form.elements.description.value),
    images: form.elements.images.value.split(/\r?\n/).map(safeText).filter(Boolean),
    variants: parseVariants(form.elements.variants.value),
    tags: form.elements.tags.value.split(',').map(safeText).filter(Boolean),
    specs: form.elements.specs.value.split(';').map(safeText).filter(Boolean),
    sourceUrl: safeText(form.elements.sourceUrl.value),
    sourceId: safeText(form.elements.sourceId.value),
    order: Number(form.elements.order.value || 0),
    active: form.elements.active.checked,
    featured: form.elements.featured.checked,
    updatedAt: new Date().toISOString(),
  };
  const index = state.catalog.products.findIndex(item => item.id === state.editingProductId);
  if (index >= 0) state.catalog.products[index] = { ...state.catalog.products[index], ...data };
  else state.catalog.products.push(data);
  $('#productDialog').close();
  markDirty();
  renderProductFilters();
  renderProducts();
  toast('Produto salvo no rascunho');
}
function deleteProduct() {
  if (!state.editingProductId || !confirm('Excluir este produto?')) return;
  state.catalog.products = state.catalog.products.filter(item => item.id !== state.editingProductId);
  $('#productDialog').close();
  markDirty();
  renderProductFilters();
  renderProducts();
  toast('Produto excluído');
}

function renderImports() {
  $('#navImportCount').textContent = state.imports.length;
  $('#metricImports').textContent = state.imports.length;
  const grid = $('#importReviewGrid');
  $('#importsEmpty').hidden = state.imports.length > 0;
  if (!state.imports.length) {
    grid.innerHTML = '';
    updateSelectedImportCount();
    return;
  }
  grid.innerHTML = state.imports.map(item => `<article class="import-card" data-id="${escapeHtml(item.importId)}">
    <label class="import-select"><input type="checkbox" data-import-select><span></span></label>
    <img src="${escapeHtml(item.images?.[0] || 'favicon.png')}" alt="" referrerpolicy="no-referrer" onerror="this.src='favicon.png'">
    <div class="import-card-copy"><span>${escapeHtml(item.rawMeta?.statusLabel || 'Shopee')}</span><strong>${escapeHtml(item.title || 'Produto sem título')}</strong><small>${escapeHtml(item.shortDescription || 'Descrição não capturada')}</small></div>
    <label class="import-category"><span>Categoria</span><select data-import-category></select></label>
    <a href="${escapeHtml(item.sourceUrl || '#')}" target="_blank" rel="noopener">Abrir anúncio ↗</a>
  </article>`).join('');
  $$('.import-card').forEach(card => {
    const item = state.imports.find(entry => entry.importId === card.dataset.id);
    const select = $('[data-import-category]', card);
    fillCategorySelect(item?.suggestedCategory || item?.category || activeCategories()[0]?.id, select);
    $('[data-import-select]', card).onchange = updateSelectedImportCount;
  });
  updateSelectedImportCount();
}
function selectedImportCards() {
  return $$('.import-card').filter(card => $('[data-import-select]', card)?.checked);
}
function updateSelectedImportCount() {
  const count = selectedImportCards().length;
  $('#selectedImportCount').textContent = `${count} selecionado${count === 1 ? '' : 's'}`;
  $('#selectAllImports').checked = Boolean(state.imports.length && count === state.imports.length);
}
async function acceptSelectedImports() {
  const cards = selectedImportCards();
  if (!cards.length) return toast('Selecione pelo menos um produto', 'error');
  const consumed = [];
  cards.forEach(card => {
    const imported = state.imports.find(item => item.importId === card.dataset.id);
    if (!imported) return;
    const category = $('[data-import-category]', card).value;
    const existingIndex = state.catalog.products.findIndex(item => (imported.sourceId && item.sourceId === imported.sourceId) || (imported.sourceUrl && item.sourceUrl === imported.sourceUrl));
    const cleanProduct = {
      ...imported,
      category,
      variants: (imported.variants || []).map(item => ({ name: item.name || 'Padrão', details: item.details || '' })),
      active: true,
      order: existingIndex >= 0 ? state.catalog.products[existingIndex].order : state.catalog.products.length,
      importStatus: 'reviewed',
    };
    delete cleanProduct.importId;
    delete cleanProduct.rawMeta;
    delete cleanProduct.price;
    delete cleanProduct.compareAtPrice;
    if (existingIndex >= 0) state.catalog.products[existingIndex] = { ...state.catalog.products[existingIndex], ...cleanProduct };
    else {
      let id = slugify(imported.title) || `produto-${Date.now()}`;
      const base = id;
      let suffix = 2;
      while (state.catalog.products.some(item => item.id === id)) id = `${base}-${suffix++}`;
      state.catalog.products.push({ ...cleanProduct, id });
    }
    consumed.push(imported.importId);
  });
  await removeImports(consumed);
  consumed.forEach(id => state.consumedImportIds.add(id));
  markDirty();
  renderAll();
  toast(`${consumed.length} produto(s) adicionados ao rascunho`);
}
async function discardSelectedImports() {
  const ids = selectedImportCards().map(card => card.dataset.id);
  if (!ids.length) return toast('Selecione pelo menos um produto', 'error');
  if (!confirm(`Descartar ${ids.length} produto(s) da fila?`)) return;
  await removeImports(ids);
  renderImports();
  renderMetrics();
  toast('Itens descartados da fila');
}
async function removeImports(ids) {
  if (state.mode === 'remote') {
    await api('/api/admin/imports/action', { method: 'POST', body: JSON.stringify({ action: 'remove', ids }) });
  } else {
    state.imports = state.imports.filter(item => !ids.includes(item.importId));
    localStorage.setItem('jb3d:pendingImports', JSON.stringify(state.imports));
    return;
  }
  state.imports = state.imports.filter(item => !ids.includes(item.importId));
}
async function refreshImports() {
  if (state.mode === 'remote') {
    const payload = await api('/api/admin/imports');
    state.imports = payload.imports || [];
  } else {
    state.imports = JSON.parse(localStorage.getItem('jb3d:pendingImports') || '[]');
  }
  renderImports();
  renderMetrics();
  toast('Fila atualizada');
}

function renderCategories() {
  const categories = activeCategories();
  $('#categoryEditorGrid').innerHTML = categories.map(category => {
    const colors = category.colors || ['#0A3A73', '#83C8FF'];
    const count = state.catalog.products.filter(item => item.category === category.id).length;
    return `<article class="category-editor-card" data-id="${escapeHtml(category.id)}" style="--cat1:${escapeHtml(colors[0])};--cat2:${escapeHtml(colors[1])};--catbg:${escapeHtml(category.bg || '#031326')}">
      <div class="category-editor-preview"><span>${escapeHtml(category.icon || '◇')}</span><i></i></div>
      <div><small>COLEÇÃO ${String(category.order || 0).padStart(2, '0')}</small><h3>${escapeHtml(category.name)}</h3><p>${escapeHtml(category.description || category.card || '')}</p><b>${count} produto${count === 1 ? '' : 's'}</b></div>
      <button type="button">Editar ↗</button>
    </article>`;
  }).join('');
  $$('.category-editor-card').forEach(card => card.onclick = () => openCategoryEditor(card.dataset.id));
}
function openCategoryEditor(id = null) {
  state.editingCategoryId = id;
  const category = id ? state.catalog.categories.find(item => item.id === id) : {
    id: '', name: '', icon: '◇', short: '', description: '', card: '', colors: ['#0A3A73', '#83C8FF'], bg: '#031326', order: activeCategories().length + 1,
  };
  const form = $('#categoryForm');
  $('#categoryDialogTitle').textContent = id ? 'Editar categoria' : 'Nova categoria';
  $('#deleteCategoryButton').hidden = !id;
  form.elements.originalId.value = id || '';
  form.elements.id.value = category.id || '';
  form.elements.id.readOnly = Boolean(id);
  form.elements.name.value = category.name || '';
  form.elements.icon.value = category.icon || '◇';
  form.elements.short.value = category.short || category.name || '';
  form.elements.description.value = category.description || '';
  form.elements.card.value = category.card || '';
  form.elements.color1.value = category.colors?.[0] || '#0A3A73';
  form.elements.color2.value = category.colors?.[1] || '#83C8FF';
  form.elements.bg.value = category.bg || '#031326';
  form.elements.order.value = category.order ?? activeCategories().length + 1;
  $('#categoryDialog').showModal();
}
function saveCategory(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const originalId = form.elements.originalId.value;
  const id = originalId || slugify(form.elements.id.value || form.elements.name.value);
  if (!id || id === 'todos') return toast('Escolha outro ID para a categoria', 'error');
  if (!originalId && state.catalog.categories.some(item => item.id === id)) return toast('Já existe uma categoria com esse ID', 'error');
  const data = {
    id,
    name: safeText(form.elements.name.value),
    icon: safeText(form.elements.icon.value) || '◇',
    short: safeText(form.elements.short.value) || safeText(form.elements.name.value),
    description: safeText(form.elements.description.value),
    card: safeText(form.elements.card.value),
    colors: [form.elements.color1.value, form.elements.color2.value],
    bg: form.elements.bg.value,
    order: Number(form.elements.order.value || 0),
  };
  const index = state.catalog.categories.findIndex(item => item.id === originalId);
  if (index >= 0) state.catalog.categories[index] = { ...state.catalog.categories[index], ...data };
  else state.catalog.categories.push(data);
  $('#categoryDialog').close();
  markDirty();
  renderCategories();
  renderProductFilters();
  toast('Categoria salva');
}
function deleteCategory() {
  const id = state.editingCategoryId;
  if (!id) return;
  const count = state.catalog.products.filter(item => item.category === id).length;
  if (count) return toast(`Mova os ${count} produto(s) desta categoria antes de excluir`, 'error');
  if (!confirm('Excluir esta categoria?')) return;
  state.catalog.categories = state.catalog.categories.filter(item => item.id !== id);
  $('#categoryDialog').close();
  markDirty();
  renderCategories();
  renderProductFilters();
}

function fillBrandForm() {
  const form = $('#brandForm');
  if (!form) return;
  const brand = state.catalog.brand || {};
  const hero = state.catalog.hero || {};
  const values = {
    name: brand.name, tagline: brand.tagline, description: brand.description, whatsapp: brand.whatsapp, instagram: brand.instagram,
    instagramUrl: brand.instagramUrl, shopeeStoreUrl: brand.shopeeStoreUrl, location: brand.location, shippingText: brand.shippingText,
    heroEyebrow: hero.eyebrow, heroTitle: hero.title, heroSubtitle: hero.subtitle, primaryCta: hero.primaryCta, heroBadges: (hero.badges || []).join(', '),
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
    instagramUrl: safeText(form.elements.instagramUrl.value),
    shopeeStoreUrl: safeText(form.elements.shopeeStoreUrl.value),
    location: safeText(form.elements.location.value),
    shippingText: safeText(form.elements.shippingText.value),
    logoUrl: 'jb3d-logo-transparente.png',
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
  refreshPreview();
  toast('Identidade salva no rascunho');
}

function fillIntegrationValues() {
  $('#integrationApiUrl').value = state.apiUrl;
  $('#integrationAdminToken').value = state.adminToken;
  $('#integrationImportToken').value = state.importToken;
  $('#integrationCatalogUrl').value = state.catalogUrl;
  $('#extensionApiValue').value = state.apiUrl;
  $('#extensionTokenValue').value = state.importToken;
  $('#extensionCentralValue').value = state.catalogUrl ? `${normalizeUrl(state.catalogUrl)}/admin.html` : location.href;
}
function saveIntegration(event) {
  event.preventDefault();
  state.apiUrl = normalizeUrl($('#integrationApiUrl').value);
  state.adminToken = $('#integrationAdminToken').value.trim();
  state.importToken = $('#integrationImportToken').value.trim();
  state.catalogUrl = normalizeUrl($('#integrationCatalogUrl').value);
  localStorage.setItem('jb3d:apiUrl', state.apiUrl);
  localStorage.setItem('jb3d:adminToken', state.adminToken);
  localStorage.setItem('jb3d:importToken', state.importToken);
  localStorage.setItem('jb3d:catalogUrl', state.catalogUrl);
  fillIntegrationValues();
  toast('Configuração salva');
}
async function testConnection() {
  const result = $('#connectionResult');
  result.className = 'connection-result loading';
  $('span', result).textContent = 'Testando conexão…';
  const oldApi = state.apiUrl;
  const oldToken = state.adminToken;
  state.apiUrl = normalizeUrl($('#integrationApiUrl').value);
  state.adminToken = $('#integrationAdminToken').value.trim();
  try {
    const payload = await api('/api/admin/status');
    result.className = 'connection-result success';
    $('span', result).textContent = `Conectado • ${payload.products || 0} produtos • ${payload.imports || 0} recebidos`;
  } catch (error) {
    result.className = 'connection-result error';
    $('span', result).textContent = error.message;
    state.apiUrl = oldApi;
    state.adminToken = oldToken;
  }
}

async function publishCatalog() {
  const button = $('#publishButton');
  const original = button.innerHTML;
  button.disabled = true;
  button.textContent = 'Publicando…';
  try {
    state.catalog.updatedAt = new Date().toISOString();
    state.catalog.schemaVersion = 2;
    if (state.mode === 'remote') {
      await api('/api/admin/catalog', { method: 'PUT', body: JSON.stringify({ catalog: state.catalog, consumedImportIds: [...state.consumedImportIds] }) });
      state.consumedImportIds.clear();
    } else {
      const previous = localStorage.getItem('jb3d:publishedCatalog');
      if (previous) {
        const backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
        backups.unshift({ id: `local-${Date.now()}`, createdAt: new Date().toISOString(), catalog: JSON.parse(previous) });
        localStorage.setItem('jb3d:catalogBackups', JSON.stringify(backups.slice(0, 20)));
      }
      localStorage.setItem('jb3d:publishedCatalog', JSON.stringify(state.catalog));
      state.backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
    }
    localStorage.removeItem('jb3d:catalogDraft');
    state.dirty = false;
    updateSyncStatus();
    renderMetrics();
    renderBackups();
    refreshPreview(true);
    toast('Catálogo publicado');
  } catch (error) {
    updateSyncStatus(true);
    toast(error.message, 'error');
  } finally {
    button.disabled = false;
    button.innerHTML = original;
  }
}

function refreshPreview(force = false) {
  const frame = $('#catalogPreview');
  if (!frame) return;
  localStorage.setItem('jb3d:catalogDraft', JSON.stringify(state.catalog));
  if (force || frame.contentWindow) frame.src = `index.html?preview=1&t=${Date.now()}`;
}
function exportJson() {
  const blob = new Blob([JSON.stringify(state.catalog, null, 2)], { type: 'application/json' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `JB3D-catalogo-${new Date().toISOString().slice(0, 10)}.json`;
  link.click();
  URL.revokeObjectURL(link.href);
}
async function importJson(file) {
  try {
    const data = JSON.parse(await file.text());
    if (!Array.isArray(data.products) || !Array.isArray(data.categories)) throw new Error('JSON de catálogo inválido');
    state.catalog = data;
    markDirty();
    renderAll();
    toast('Catálogo importado para o rascunho');
  } catch (error) { toast(error.message, 'error'); }
}

async function loadBackups() {
  if (state.mode === 'remote') {
    const payload = await api('/api/admin/backups');
    state.backups = payload.backups || [];
  } else state.backups = JSON.parse(localStorage.getItem('jb3d:catalogBackups') || '[]');
  renderBackups();
}
function renderBackups() {
  const list = $('#backupList');
  if (!state.backups.length) {
    list.innerHTML = '<div class="admin-empty"><span>↶</span><h3>Nenhuma versão anterior</h3><p>O histórico será criado a partir da próxima publicação.</p></div>';
    return;
  }
  list.innerHTML = state.backups.map((backup, index) => `<article><div><span>VERSÃO ${String(index + 1).padStart(2, '0')}</span><strong>${formatDate(backup.createdAt)}</strong><small>${backup.products ?? backup.catalog?.products?.length ?? '—'} produtos</small></div><button type="button" data-backup-id="${escapeHtml(backup.id || backup.key || '')}">Restaurar</button></article>`).join('');
  $$('[data-backup-id]').forEach(button => button.onclick = () => restoreBackup(button.dataset.backupId));
}
async function restoreBackup(id) {
  if (!confirm('Restaurar esta versão para o rascunho?')) return;
  if (state.mode === 'remote') {
    const payload = await api('/api/admin/backups/restore', { method: 'POST', body: JSON.stringify({ id }) });
    state.catalog = payload.catalog;
  } else {
    const backup = state.backups.find(item => (item.id || item.key) === id);
    if (!backup?.catalog) return toast('Backup local indisponível', 'error');
    state.catalog = clone(backup.catalog);
  }
  markDirty();
  renderAll();
  toast('Versão restaurada para o rascunho');
}

function showView(name) {
  $$('.admin-view').forEach(view => view.classList.toggle('active', view.id === `view-${name}`));
  $$('.sidebar nav button').forEach(button => button.classList.toggle('active', button.dataset.view === name));
  const titles = {
    products: ['CATÁLOGO', 'Produtos'], imports: ['SHOPEE', 'Recebidos'], categories: ['ORGANIZAÇÃO', 'Categorias'], brand: ['IDENTIDADE', 'Marca'], integration: ['CONEXÃO', 'Integração'], backups: ['SEGURANÇA', 'Histórico'],
  };
  $('#viewKicker').textContent = titles[name]?.[0] || 'JB3D';
  $('#viewTitle').textContent = titles[name]?.[1] || 'Central';
  $('#sidebar').classList.remove('open');
  if (name === 'imports') refreshImports().catch(error => toast(error.message, 'error'));
  if (name === 'backups') loadBackups().catch(error => toast(error.message, 'error'));
}

function bindEvents() {
  $('#loginForm').onsubmit = async event => {
    event.preventDefault();
    state.apiUrl = normalizeUrl($('#loginApiUrl').value);
    state.adminToken = $('#loginToken').value.trim();
    if ($('#rememberToken').checked) {
      localStorage.setItem('jb3d:apiUrl', state.apiUrl);
      localStorage.setItem('jb3d:adminToken', state.adminToken);
    } else {
      sessionStorage.setItem('jb3d:adminToken', state.adminToken);
    }
    try { await connectRemote(); }
    catch (error) { toast(error.message, 'error'); }
  };
  $('#localModeButton').onclick = connectLocal;
  $$('.sidebar nav button').forEach(button => button.onclick = () => showView(button.dataset.view));
  $('#mobileMenu').onclick = () => $('#sidebar').classList.toggle('open');
  $('#logoutButton').onclick = () => {
    localStorage.removeItem('jb3d:adminToken');
    sessionStorage.removeItem('jb3d:adminToken');
    location.reload();
  };
  $('#publishButton').onclick = publishCatalog;
  $('#productSearch').oninput = event => { state.productQuery = event.target.value; renderProducts(); };
  $('#newProductButton').onclick = () => openProductEditor();
  $('#productForm').onsubmit = saveProduct;
  $('#closeProductDialog').onclick = () => $('#productDialog').close();
  $('#cancelProductButton').onclick = () => $('#productDialog').close();
  $('#deleteProductButton').onclick = deleteProduct;
  $('#exportJsonButton').onclick = exportJson;
  $('#importJsonButton').onclick = () => $('#jsonFileInput').click();
  $('#jsonFileInput').onchange = event => event.target.files?.[0] && importJson(event.target.files[0]);
  $('#refreshImports').onclick = () => refreshImports().catch(error => toast(error.message, 'error'));
  $('#selectAllImports').onchange = event => { $$('[data-import-select]').forEach(input => input.checked = event.target.checked); updateSelectedImportCount(); };
  $('#acceptImports').onclick = () => acceptSelectedImports().catch(error => toast(error.message, 'error'));
  $('#discardImports').onclick = () => discardSelectedImports().catch(error => toast(error.message, 'error'));
  $('#newCategoryButton').onclick = () => openCategoryEditor();
  $('#categoryForm').onsubmit = saveCategory;
  $('#closeCategoryDialog').onclick = () => $('#categoryDialog').close();
  $('#cancelCategoryButton').onclick = () => $('#categoryDialog').close();
  $('#deleteCategoryButton').onclick = deleteCategory;
  $('#brandForm').onsubmit = saveBrand;
  $('#refreshPreview').onclick = () => refreshPreview(true);
  $('#integrationForm').onsubmit = saveIntegration;
  $('#testConnection').onclick = () => testConnection().catch(error => toast(error.message, 'error'));
  $('#refreshBackups').onclick = () => loadBackups().catch(error => toast(error.message, 'error'));
  $$('[data-copy]').forEach(button => button.onclick = async () => {
    const value = $(button.dataset.copy)?.value || '';
    try { await navigator.clipboard.writeText(value); toast('Copiado'); }
    catch { toast('Não foi possível copiar', 'error'); }
  });
}

async function boot() {
  bindEvents();
  $('#loginApiUrl').value = state.apiUrl;
  $('#loginToken').value = state.adminToken;
  if (state.apiUrl && state.adminToken) {
    try { await connectRemote(); return; }
    catch (error) { console.warn(error); }
  }
  $('#loginScreen').hidden = false;
}

boot();
