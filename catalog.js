const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
const APP_ROOT = new URL('./', document.baseURI);
const assetUrl = path => new URL(String(path || 'favicon.svg').replace(/^\//, ''), APP_ROOT).href;

const state = {
  catalog: null,
  products: [],
  category: 'todos',
  query: '',
  sort: 'featured',
  favorites: new Set(JSON.parse(localStorage.getItem('jb3d:favorites') || '[]')),
  currentProduct: null,
  selectedVariant: null,
};

const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const normalize = value => String(value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const safeUrl = value => {
  try {
    const url = new URL(value || 'favicon.svg', APP_ROOT);
    return ['file:', 'http:', 'https:', 'data:'].includes(url.protocol) ? url.href : assetUrl('favicon.svg');
  } catch { return assetUrl('favicon.svg'); }
};
const escapeHtml = value => String(value ?? '').replace(/[&<>'"]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[char]));
const slugify = value => normalize(value).replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

async function loadCatalog() {
  let data;
  const published = localStorage.getItem('jb3d:publishedCatalog');
  if (published) {
    try { data = JSON.parse(published); } catch {}
  }
  if (!data && window.JB3D_DEMO_CATALOG) data = window.JB3D_DEMO_CATALOG;
  if (!data) throw new Error('Não foi possível carregar o catálogo de demonstração.');
  hydrateCatalog(data);
}

function hydrateCatalog(data) {
  state.catalog = data;
  state.products = (data.products || []).filter(product => product.active !== false).map((product, index) => ({
    ...product,
    id: product.id || slugify(product.title) || `produto-${index + 1}`,
    images: Array.isArray(product.images) && product.images.length ? product.images : ['favicon.svg'],
    variants: Array.isArray(product.variants) ? product.variants : [],
    tags: Array.isArray(product.tags) ? product.tags : [],
    specs: Array.isArray(product.specs) ? product.specs : [],
    order: Number.isFinite(Number(product.order)) ? Number(product.order) : index,
  }));
  applyTheme(data.brand?.theme || {});
  renderBrand(data);
  renderCategories();
  renderProducts();
  updateFavoriteCount();
  $('#skeletonGrid').hidden = true;
  observeReveals();
}

function applyTheme(theme) {
  const root = document.documentElement;
  if (theme.accent) root.style.setProperty('--accent', theme.accent);
  if (theme.accent2) root.style.setProperty('--accent2', theme.accent2);
  if (theme.surface) root.style.setProperty('--bg', theme.surface);
  if (theme.radius) root.style.setProperty('--radius', `${Math.min(40, Math.max(14, Number(theme.radius)))}px`);
}

function renderBrand(data) {
  const brand = data.brand || {};
  const hero = data.hero || {};
  setText('#brandMark', brand.logoText || 'JB');
  setText('#brandName', brand.name || 'JB3D');
  setText('#brandTagline', brand.tagline || 'Presentes que viram memória');
  setText('#heroEyebrow', hero.eyebrow || 'CATÁLOGO');
  setText('#heroTitle', '');
  $('#heroTitle').innerHTML = formatHeroTitle(hero.title || 'Pequenos presentes. Grandes histórias.');
  setText('#heroSubtitle', hero.subtitle || brand.description || 'Presentes criativos feitos para emocionar.');
  setText('#primaryCta', hero.primaryCta || 'Ver presentes');
  setText('#secondaryCta', hero.secondaryCta || 'Falar no WhatsApp');
  setText('#footerInstagram', brand.instagram || '');
  setText('#footerLocation', brand.location || '');
  setText('#shippingText', brand.shippingText || 'Envio rápido em até 24h úteis');
  setText('#updatedAt', data.updatedAt ? `Atualizado em ${new Date(data.updatedAt).toLocaleDateString('pt-BR')}` : '');
  $('#catalogDescription').textContent = brand.description || 'Explore por ocasião, sentimento ou estilo.';
  const badges = Array.isArray(hero.badges) ? hero.badges : [];
  $('#heroBadges').innerHTML = badges.map(item => `<span>${escapeHtml(item)}</span>`).join('');
  const genericMessage = `Olá! Vi o catálogo da ${brand.name || 'JB3D'} e gostaria de conhecer os presentes disponíveis.`;
  const wa = whatsappLink(genericMessage);
  $('#heroWhatsapp').href = wa;
  $('#footerWhatsapp').href = wa;
}

function formatHeroTitle(title) {
  const words = String(title).trim().split(/\s+/);
  if (words.length < 3) return escapeHtml(title);
  const split = Math.ceil(words.length / 2);
  const first = words.slice(0, split).join(' ');
  const second = words.slice(split).join(' ');
  return `${escapeHtml(first)}<br><em>${escapeHtml(second)}</em>`;
}

function setText(selector, value) {
  const element = $(selector);
  if (element) element.textContent = value;
}

function renderCategories() {
  const categories = state.catalog.categories?.length ? state.catalog.categories : inferCategories();
  const sorted = [...categories].sort((a, b) => (a.order || 0) - (b.order || 0));
  if (!sorted.some(category => category.id === 'todos')) sorted.unshift({ id: 'todos', name: 'Todos', icon: '✦' });
  $('#categoryRail').innerHTML = sorted.map(category => `
    <button class="category-chip ${state.category === category.id ? 'active' : ''}" data-category="${escapeHtml(category.id)}" role="tab" aria-selected="${state.category === category.id}">
      <span>${escapeHtml(category.icon || '◇')}</span><span>${escapeHtml(category.name || category.id)}</span>
    </button>`).join('');
  $$('.category-chip').forEach(button => button.addEventListener('click', () => {
    state.category = button.dataset.category;
    $$('.category-chip').forEach(item => {
      const active = item === button;
      item.classList.toggle('active', active);
      item.setAttribute('aria-selected', active);
    });
    renderProducts();
  }));
}

function inferCategories() {
  const ids = [...new Set(state.products.map(product => product.category).filter(Boolean))];
  return [{ id: 'todos', name: 'Todos', icon: '✦' }, ...ids.map((id, index) => ({ id, name: id.replace(/(^|-)\w/g, char => char.replace('-', ' ').toUpperCase()), icon: '◇', order: index + 1 }))];
}

function filteredProducts() {
  let items = [...state.products];
  if (state.category !== 'todos') items = items.filter(product => product.category === state.category);
  if (state.query) {
    const term = normalize(state.query);
    items = items.filter(product => normalize([product.title, product.shortDescription, product.description, product.category, ...(product.tags || [])].join(' ')).includes(term));
  }
  const sorters = {
    featured: (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || (a.order || 0) - (b.order || 0),
    priceAsc: (a, b) => effectivePrice(a) - effectivePrice(b),
    priceDesc: (a, b) => effectivePrice(b) - effectivePrice(a),
    name: (a, b) => String(a.title).localeCompare(String(b.title), 'pt-BR'),
  };
  return items.sort(sorters[state.sort] || sorters.featured);
}

function effectivePrice(product) {
  const prices = [Number(product.price), ...(product.variants || []).map(item => Number(item.price))].filter(Number.isFinite);
  return prices.length ? Math.min(...prices) : 0;
}

function renderProducts() {
  const products = filteredProducts();
  $('#resultCount').textContent = products.length;
  $('#emptyState').hidden = products.length > 0;
  $('#productGrid').innerHTML = products.map((product, index) => productCard(product, index)).join('');
  $$('.product-card').forEach(card => card.addEventListener('click', event => {
    if (event.target.closest('.favorite-button')) return;
    openProduct(card.dataset.productId);
  }));
  $$('.favorite-button').forEach(button => button.addEventListener('click', event => {
    event.stopPropagation();
    toggleFavorite(button.dataset.productId);
  }));
  observeReveals();
}

function productCard(product, index = 0) {
  const category = state.catalog.categories?.find(item => item.id === product.category)?.name || product.category || 'Presente';
  const isFavorite = state.favorites.has(product.id);
  return `<article class="product-card reveal" style="transition-delay:${Math.min(index * 40, 240)}ms" data-product-id="${escapeHtml(product.id)}" tabindex="0" aria-label="Abrir ${escapeHtml(product.title)}">
    <div class="product-image">
      <img src="${escapeHtml(safeUrl(product.images[0]))}" alt="${escapeHtml(product.title)}" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.src='${assetUrl('favicon.svg')}'">
      ${product.badge ? `<span class="product-badge">${escapeHtml(product.badge)}</span>` : ''}
      <button class="favorite-button ${isFavorite ? 'active' : ''}" data-product-id="${escapeHtml(product.id)}" aria-label="${isFavorite ? 'Remover dos' : 'Adicionar aos'} favoritos"><svg viewBox="0 0 24 24"><path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.8-7.5 1.1-1.1a5.5 5.5 0 0 0-.1-7.8Z"/></svg></button>
    </div>
    <div class="product-info">
      <span class="product-category">${escapeHtml(category)}</span>
      <h3 class="product-title">${escapeHtml(product.title)}</h3>
      <p class="product-short">${escapeHtml(product.shortDescription || product.description || '')}</p>
      <div class="product-footer"><div class="product-price"><small>A partir de</small><strong>${money.format(effectivePrice(product))}</strong></div><span class="product-open">↗</span></div>
    </div>
  </article>`;
}

function openProduct(id) {
  const product = state.products.find(item => item.id === id);
  if (!product) return;
  state.currentProduct = product;
  state.selectedVariant = product.variants?.[0] || null;
  $('#modalBadge').textContent = product.badge || '';
  $('#modalTitle').textContent = product.title;
  $('#modalShort').textContent = product.shortDescription || '';
  $('#modalDescription').textContent = product.description || product.shortDescription || '';
  $('#modalPrice').textContent = money.format(effectivePrice(product));
  $('#modalCompare').textContent = product.compareAtPrice ? money.format(Number(product.compareAtPrice)) : '';
  $('#modalCompare').hidden = !product.compareAtPrice;
  $('#favoriteProduct').classList.toggle('active', state.favorites.has(product.id));
  renderGallery(product);
  renderVariants(product);
  renderSpecs(product);
  updateModalTotal();
  showOverlay($('#productModal'));
  history.replaceState(null, '', `#produto=${encodeURIComponent(product.id)}`);
}

function renderGallery(product) {
  const images = product.images?.length ? product.images : ['favicon.svg'];
  $('#galleryTrack').innerHTML = images.map(url => `<div class="gallery-slide"><img src="${escapeHtml(safeUrl(url))}" alt="${escapeHtml(product.title)}" referrerpolicy="no-referrer" onerror="this.src='${assetUrl('favicon.svg')}'"></div>`).join('');
  $('#galleryDots').innerHTML = images.map((_, index) => `<span class="${index === 0 ? 'active' : ''}"></span>`).join('');
  const track = $('#galleryTrack');
  track.scrollLeft = 0;
  track.onscroll = () => {
    const index = Math.round(track.scrollLeft / Math.max(1, track.clientWidth));
    $$('#galleryDots span').forEach((dot, dotIndex) => dot.classList.toggle('active', dotIndex === index));
  };
}

function renderVariants(product) {
  const section = $('#variantSection');
  if (!product.variants?.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  $('#variantList').innerHTML = product.variants.map((variant, index) => `<button class="variant-option ${index === 0 ? 'active' : ''}" data-variant-index="${index}"><div><strong>${escapeHtml(variant.name)}</strong><small>${escapeHtml(variant.details || '')}</small></div><span>${money.format(Number(variant.price || product.price || 0))}</span></button>`).join('');
  $$('.variant-option').forEach(button => button.addEventListener('click', () => {
    state.selectedVariant = product.variants[Number(button.dataset.variantIndex)];
    $$('.variant-option').forEach(item => item.classList.toggle('active', item === button));
    updateModalTotal();
  }));
}

function renderSpecs(product) {
  const section = $('#specSection');
  if (!product.specs?.length) {
    section.hidden = true;
    return;
  }
  section.hidden = false;
  $('#specList').innerHTML = product.specs.map(item => `<li>${escapeHtml(item)}</li>`).join('');
}

function updateModalTotal() {
  if (!state.currentProduct) return;
  const price = state.selectedVariant?.price ?? state.currentProduct.price ?? effectivePrice(state.currentProduct);
  $('#modalTotal').textContent = money.format(Number(price || 0));
  $('#selectedVariantLabel').textContent = state.selectedVariant?.name || '';
  const message = buildProductMessage(state.currentProduct, state.selectedVariant);
  $('#productWhatsapp').href = whatsappLink(message);
}

function buildProductMessage(product, variant) {
  const brand = state.catalog.brand?.name || 'JB3D';
  const price = variant?.price ?? product.price ?? effectivePrice(product);
  const lines = [
    `Olá! Vi este produto no catálogo da ${brand}:`,
    `*${product.title}*`,
    variant ? `Versão: ${variant.name}` : null,
    price ? `Valor exibido: ${money.format(Number(price))}` : null,
    `${location.origin}${location.pathname}#produto=${encodeURIComponent(product.id)}`,
    '',
    'Gostaria de consultar disponibilidade e personalização.',
  ].filter(item => item !== null);
  return lines.join('\n');
}

function whatsappLink(message) {
  const phone = String(state.catalog?.brand?.whatsapp || '').replace(/\D/g, '');
  return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

function closeProduct() {
  hideOverlay($('#productModal'));
  state.currentProduct = null;
  state.selectedVariant = null;
  history.replaceState(null, '', location.pathname + location.search);
}

function toggleFavorite(id) {
  if (state.favorites.has(id)) {
    state.favorites.delete(id);
    showToast('Removido dos favoritos');
  } else {
    state.favorites.add(id);
    showToast('Adicionado aos favoritos');
  }
  localStorage.setItem('jb3d:favorites', JSON.stringify([...state.favorites]));
  updateFavoriteCount();
  renderProducts();
  if (state.currentProduct?.id === id) $('#favoriteProduct').classList.toggle('active', state.favorites.has(id));
}

function updateFavoriteCount() {
  $('#favoriteCount').textContent = state.favorites.size;
}

function showFavorites() {
  state.query = '';
  state.category = 'todos';
  const favorites = state.products.filter(product => state.favorites.has(product.id));
  $('#resultCount').textContent = favorites.length;
  $('#productGrid').innerHTML = favorites.map((product, index) => productCard(product, index)).join('');
  $('#emptyState').hidden = favorites.length > 0;
  $$('.product-card').forEach(card => card.addEventListener('click', event => {
    if (!event.target.closest('.favorite-button')) openProduct(card.dataset.productId);
  }));
  $$('.favorite-button').forEach(button => button.addEventListener('click', event => { event.stopPropagation(); toggleFavorite(button.dataset.productId); }));
  document.querySelector('#catalogo').scrollIntoView({ behavior: 'smooth' });
  showToast(favorites.length ? 'Mostrando seus favoritos' : 'Você ainda não favoritou produtos');
}

function openSearch() {
  showOverlay($('#searchOverlay'));
  setTimeout(() => $('#searchInput').focus(), 90);
  renderSearchResults('');
}
function closeSearch() {
  hideOverlay($('#searchOverlay'));
}
function renderSearchResults(query) {
  const term = normalize(query);
  const items = state.products.filter(product => !term || normalize([product.title, product.description, ...(product.tags || [])].join(' ')).includes(term)).slice(0, 8);
  $('#searchResults').innerHTML = items.map(product => `<button class="search-result" data-product-id="${escapeHtml(product.id)}"><img src="${escapeHtml(safeUrl(product.images[0]))}" alt="" referrerpolicy="no-referrer"><span><strong>${escapeHtml(product.title)}</strong><small>${money.format(effectivePrice(product))}</small></span><span>↗</span></button>`).join('');
  $$('.search-result').forEach(button => button.addEventListener('click', () => { closeSearch(); openProduct(button.dataset.productId); }));
}
function submitSearch(value) {
  state.query = value.trim();
  closeSearch();
  renderProducts();
  document.querySelector('#catalogo').scrollIntoView({ behavior: 'smooth' });
}

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toast.classList.remove('show'), 2300);
}

async function shareCurrentProduct() {
  const product = state.currentProduct;
  if (!product) return;
  const url = `${location.origin}${location.pathname}#produto=${encodeURIComponent(product.id)}`;
  const shareData = { title: product.title, text: product.shortDescription || `Veja ${product.title} no catálogo da JB3D`, url };
  try {
    if (navigator.share) await navigator.share(shareData);
    else {
      await navigator.clipboard.writeText(url);
      showToast('Link copiado');
    }
  } catch (error) {
    if (error.name !== 'AbortError') showToast('Não foi possível compartilhar');
  }
}

function openSortSheet() { showOverlay($('#sortSheet')); }
function closeSortSheet() { hideOverlay($('#sortSheet')); }

function showOverlay(element) {
  if (!element) return;
  element.hidden = false;
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => element.classList.add('is-open'));
}

function hideOverlay(element) {
  if (!element) return;
  element.classList.remove('is-open');
  setTimeout(() => {
    element.hidden = true;
    if (![ '#productModal', '#searchOverlay', '#sortSheet' ].some(selector => {
      const node = $(selector);
      return node && !node.hidden;
    }) && !document.body.classList.contains('intro-locked')) {
      document.body.style.overflow = '';
    }
  }, 280);
}

function setupIntro() {
  const intro = $('#introScreen');
  const enterButton = $('#enterCatalog');
  if (!intro || !enterButton) return;
  const dismiss = () => {
    intro.classList.add('hidden');
    document.body.classList.remove('intro-locked');
    sessionStorage.setItem('jb3d:introSeen', '1');
    setTimeout(() => {
      intro.hidden = true;
      if (![ '#productModal', '#searchOverlay', '#sortSheet' ].some(selector => {
        const node = $(selector);
        return node && !node.hidden;
      })) document.body.style.overflow = '';
    }, 700);
  };
  if (sessionStorage.getItem('jb3d:introSeen')) {
    intro.classList.add('hidden');
    intro.hidden = true;
    document.body.classList.remove('intro-locked');
    return;
  }
  enterButton.addEventListener('click', dismiss, { once: true });
  intro.addEventListener('click', event => {
    if (event.target === intro || event.target.classList.contains('intro-backdrop')) dismiss();
  });
  setTimeout(dismiss, 4200);
}

function initMotionEffects() {
  const update = () => {
    const y = window.scrollY || 0;
    document.documentElement.style.setProperty('--scroll-shift', `${y}px`);
    const progress = Math.min(1, y / 420);
    $('#topbar').style.transform = `translate3d(0, ${Math.min(10, progress * -8)}px, 0)`;
    updateMobileNavState();
  };
  let ticking = false;
  window.addEventListener('scroll', () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      update();
      ticking = false;
    });
  }, { passive: true });
  window.addEventListener('pointermove', event => {
    document.documentElement.style.setProperty('--cursor-x', `${event.clientX}px`);
    document.documentElement.style.setProperty('--cursor-y', `${event.clientY}px`);
  }, { passive: true });
  update();
}

function updateMobileNavState() {
  const sections = [
    { selector: '#top', anchor: '.mobile-nav a[href="#top"]' },
    { selector: '#catalogo', anchor: '.mobile-nav a[href="#catalogo"]' },
  ];
  const viewportMark = (window.innerHeight || 0) * .35;
  let activeAnchor = sections[0].anchor;
  sections.forEach(section => {
    const node = $(section.selector);
    if (!node) return;
    const rect = node.getBoundingClientRect();
    if (rect.top <= viewportMark && rect.bottom >= viewportMark) activeAnchor = section.anchor;
  });
  $$('.mobile-nav a').forEach(link => link.classList.toggle('active', link.matches(activeAnchor)));
}

function observeReveals() {
  const observer = new IntersectionObserver(entries => entries.forEach(entry => {
    if (entry.isIntersecting) { entry.target.classList.add('visible'); observer.unobserve(entry.target); }
  }), { threshold: .08 });
  $$('.reveal:not(.visible)').forEach(element => observer.observe(element));
}


let deferredInstallPrompt = null;
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredInstallPrompt = event;
  const button = $('#installAppButton');
  if (button) button.hidden = false;
});
window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  const button = $('#installAppButton');
  if (button) button.hidden = true;
  showToast('Aplicativo instalado');
});

function bindEvents() {
  window.addEventListener('scroll', () => $('#topbar').classList.toggle('scrolled', scrollY > 18), { passive: true });
  $('#exploreButton').addEventListener('click', () => $('#catalogo').scrollIntoView({ behavior: 'smooth' }));
  $('#installAppButton')?.addEventListener('click', async () => {
    if (!deferredInstallPrompt) return showToast('Use “Adicionar à tela inicial” no menu do navegador');
    deferredInstallPrompt.prompt();
    await deferredInstallPrompt.userChoice.catch(() => null);
    deferredInstallPrompt = null;
    $('#installAppButton').hidden = true;
  });
  $('#searchButton').addEventListener('click', openSearch);
  $('#mobileSearch').addEventListener('click', openSearch);
  $('#closeSearch').addEventListener('click', closeSearch);
  $('#searchOverlay').addEventListener('click', event => { if (event.target === $('#searchOverlay')) closeSearch(); });
  $('#searchInput').addEventListener('input', event => renderSearchResults(event.target.value));
  $('#searchInput').addEventListener('keydown', event => { if (event.key === 'Enter') submitSearch(event.target.value); });
  $$('.quick-search button').forEach(button => button.addEventListener('click', () => submitSearch(button.dataset.search)));
  $('#favoritesButton').addEventListener('click', showFavorites);
  $('#mobileFavorites').addEventListener('click', showFavorites);
  $('#sortButton').addEventListener('click', openSortSheet);
  $$('[data-close-sheet]').forEach(button => button.addEventListener('click', closeSortSheet));
  $$('.sort-options button').forEach(button => button.addEventListener('click', () => {
    state.sort = button.dataset.sort;
    $$('.sort-options button').forEach(item => item.classList.toggle('active', item === button));
    renderProducts();
    closeSortSheet();
  }));
  $('#clearFilters').addEventListener('click', () => { state.query = ''; state.category = 'todos'; renderCategories(); renderProducts(); });
  $('#closeProduct').addEventListener('click', closeProduct);
  $('#modalBackdrop').addEventListener('click', closeProduct);
  $('#shareProduct').addEventListener('click', shareCurrentProduct);
  $('#favoriteProduct').addEventListener('click', () => state.currentProduct && toggleFavorite(state.currentProduct.id));
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (!$('#productModal').hidden) closeProduct();
      else if (!$('#searchOverlay').hidden) closeSearch();
      else if (!$('#sortSheet').hidden) closeSortSheet();
    }
  });
  $$('.mobile-nav a').forEach(link => link.addEventListener('click', () => {
    $$('.mobile-nav a').forEach(item => item.classList.remove('active'));
    link.classList.add('active');
  }));
}

function openProductFromHash() {
  const match = location.hash.match(/^#produto=(.+)$/);
  if (match) setTimeout(() => openProduct(decodeURIComponent(match[1])), 80);
}

bindEvents();
setupIntro();
initMotionEffects();
loadCatalog().then(openProductFromHash).catch(error => {
  console.error(error);
  $('#skeletonGrid').hidden = true;
  $('#emptyState').hidden = false;
});

if ('serviceWorker' in navigator && ['https:','http:'].includes(location.protocol)) navigator.serviceWorker.register(new URL('sw.js', APP_ROOT)).catch(() => {});
