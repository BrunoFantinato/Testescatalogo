(() => {
  let catalog = window.JB3D_DEMO_CATALOG;
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  const storage = {
    get(key, fallback = '') { try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; } },
    set(key, value) { try { localStorage.setItem(key, value); } catch {} },
  };

  let categoryOrder = ['todos', 'romanticos', 'amizade', 'religiosos', 'chaveiros', 'gamer', 'decoracao', 'familia'];
  const themes = {
    todos: {
      title: 'Todos os produtos', short: 'Todos', symbol: '✦', index: '00',
      desc: 'Todas as coleções da JB3D reunidas em uma seleção completa e fácil de explorar.',
      colors: ['#0A3A73', '#83C8FF'], bg: '#031326', card: 'Veja todos os estilos, ocasiões e ideias em uma única seleção.',
    },
    romanticos: {
      title: 'Romântico', short: 'Romântico', symbol: '♡', index: '01',
      desc: 'Presentes para pedidos, aniversários e gestos que merecem continuar sendo lembrados.',
      colors: ['#71364A', '#E8B3C2'], bg: '#170C16', card: 'Para histórias a dois, pedidos e detalhes cheios de significado.',
    },
    amizade: {
      title: 'Amizade', short: 'Amizade', symbol: '∞', index: '02',
      desc: 'Peças divertidas e afetivas para agradecer quem permanece por perto em todas as fases.',
      colors: ['#116277', '#78D9E8'], bg: '#04181E', card: 'Para melhores amigas, duplas inseparáveis e amizades raras.',
    },
    religiosos: {
      title: 'Religioso', short: 'Religioso', symbol: '✧', index: '03',
      desc: 'Símbolos de fé, proteção e devoção apresentados com delicadeza e acabamento especial.',
      colors: ['#314576', '#E4D4A4'], bg: '#0B1020', card: 'Fé e significado traduzidos em peças para guardar ou presentear.',
    },
    chaveiros: {
      title: 'Chaveiros', short: 'Chaveiros', symbol: '⌁', index: '04',
      desc: 'Personagens, símbolos e pequenos detalhes para levar personalidade a qualquer lugar.',
      colors: ['#1853A0', '#9BCFFF'], bg: '#06152B', card: 'Peças compactas, colecionáveis e cheias de identidade.',
    },
    gamer: {
      title: 'Gamer', short: 'Gamer', symbol: '⌘', index: '05',
      desc: 'Acessórios para RPG, setup e coleção com formas marcantes e acabamento moderno.',
      colors: ['#32439A', '#5EE7D6'], bg: '#080D24', card: 'Para setups, RPG, controles e universos fora da tela.',
    },
    decoracao: {
      title: 'Decoração', short: 'Decoração', symbol: '◇', index: '06',
      desc: 'Objetos que acrescentam forma, textura e personalidade aos espaços da casa ou do trabalho.',
      colors: ['#2E625B', '#A9D8C9'], bg: '#071816', card: 'Design 3D para transformar pequenos cantos do ambiente.',
    },
    familia: {
      title: 'Família', short: 'Família', symbol: '⌂', index: '07',
      desc: 'Presentes para mães, pais, irmãos, avós e todas as pessoas que fazem a vida parecer casa.',
      colors: ['#7A4C26', '#E8C99E'], bg: '#1A1009', card: 'Afeto para quem construiu as memórias mais importantes.',
    },
  };

  let swipeOrder = ['romanticos', 'amizade', 'religiosos', 'chaveiros', 'gamer', 'decoracao', 'familia'];
  let suppressClickUntil = 0;

  const state = {
    category: 'todos',
    sort: 'featured',
    favorites: new Set(JSON.parse(storage.get('jb3d:favorites', '[]'))),
    current: null,
    variant: null,
    showFavorites: false,
    cart: (() => { try { const parsed = JSON.parse(storage.get('jb3d:cart', '[]')); return Array.isArray(parsed) ? parsed : []; } catch { return []; } })(),
  };

  function normalizeApiUrl(value) {
    return String(value || '').trim().replace(/\/$/, '');
  }

  function syncThemesFromCatalog() {
    const categories = Array.isArray(catalog?.categories) ? [...catalog.categories] : [];
    if (!categories.some(item => item.id === 'todos')) {
      categories.unshift({ id: 'todos', name: 'Todos os produtos', icon: '✦', order: 0 });
    }
    categories.sort((a, b) => Number(a.order || 0) - Number(b.order || 0));
    categoryOrder = categories.map(item => item.id).filter(Boolean);
    swipeOrder = categoryOrder.filter(id => id !== 'todos');
    categories.forEach((item, index) => {
      const current = themes[item.id] || themes.todos;
      const colors = Array.isArray(item.colors) && item.colors.length >= 2 ? item.colors : current.colors;
      themes[item.id] = {
        ...current,
        title: item.name || current.title || item.id,
        short: item.short || item.name || current.short || item.id,
        symbol: item.icon || current.symbol || '◇',
        index: String(item.order ?? index).padStart(2, '0'),
        desc: item.description || current.desc || '',
        card: item.card || item.description || current.card || '',
        colors,
        bg: item.bg || current.bg || '#031326',
      };
    });
  }

  async function loadCatalogData() {
    const params = new URLSearchParams(location.search);
    if (params.has('preview')) {
      try {
        const draft = localStorage.getItem('jb3d:catalogDraft') || localStorage.getItem('jb3d:publishedCatalog');
        if (draft) catalog = JSON.parse(draft);
      } catch {}
    }
    const apiUrl = normalizeApiUrl(window.JB3D_CONFIG?.apiUrl);
    if (apiUrl) {
      try {
        const response = await fetch(`${apiUrl}/api/catalog`, { cache: 'no-store' });
        if (response.ok) {
          const payload = await response.json();
          const remote = payload.catalog || payload;
          if (remote?.products && remote?.categories) catalog = remote;
        }
      } catch (error) {
        console.warn('Catálogo remoto indisponível; usando dados locais.', error);
      }
    }
    catalog = catalog || window.JB3D_DEMO_CATALOG;
    syncThemesFromCatalog();
  }

  function esc(value = '') {
    return String(value).replace(/[&<>'"]/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char]));
  }


  function productCount(category) {
    const products = catalog.products.filter(product => product.active !== false);
    return category === 'todos' ? products.length : products.filter(product => product.category === category).length;
  }

  function renderPortals() {
    $('#portalGrid').innerHTML = categoryOrder.map(id => {
      const theme = themes[id];
      return `<button class="portal-card" type="button" data-category="${id}" style="--pc1:${theme.colors[0]};--pc2:${theme.colors[1]}">
        <span class="portal-icon">${theme.symbol}</span>
        <span class="portal-count">${productCount(id)} PRODUTOS</span>
        <h3>${theme.title}</h3>
        <p>${theme.card}</p>
        <span class="portal-arrow">↗</span>
      </button>`;
    }).join('');

    $$('.portal-card').forEach(card => {
      card.addEventListener('pointermove', event => {
        const rect = card.getBoundingClientRect();
        card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
        card.style.setProperty('--my', `${event.clientY - rect.top}px`);
      });
      card.addEventListener('click', event => openCategory(card.dataset.category, event.clientX, event.clientY));
    });
  }

  function setTheme(id) {
    const theme = themes[id] || themes.todos;
    document.body.dataset.theme = id === 'todos' ? 'home' : id;
    document.documentElement.style.setProperty('--c1', theme.colors[0]);
    document.documentElement.style.setProperty('--c2', theme.colors[1]);
    document.documentElement.style.setProperty('--bg', theme.bg || '#031326');
    window.JB3D_PARTICLES?.setColors(theme.colors);
  }

  function transitionAt(x = innerWidth * .5, y = innerHeight * .5, callback, themeId = 'todos') {
    const transition = $('#screenTransition');
    const currentView = $('#homeView').hidden ? $('#collectionView') : $('#homeView');
    const theme = themes[themeId] || themes.todos;
    transition.style.setProperty('--tx', `${x}px`);
    transition.style.setProperty('--ty', `${y}px`);
    transition.style.setProperty('--tc1', theme.colors[0]);
    transition.style.setProperty('--tc2', theme.colors[1]);
    currentView?.classList.add('soft-view-out');
    transition.classList.remove('leaving');
    requestAnimationFrame(() => transition.classList.add('run'));
    setTimeout(() => {
      callback();
      const nextView = $('#homeView').hidden ? $('#collectionView') : $('#homeView');
      currentView?.classList.remove('soft-view-out');
      nextView?.classList.add('soft-view-in');
      requestAnimationFrame(() => requestAnimationFrame(() => nextView?.classList.remove('soft-view-in')));
      transition.classList.add('leaving');
      transition.classList.remove('run');
    }, 105);
    setTimeout(() => transition.classList.remove('leaving'), 330);
    window.JB3D_PARTICLES?.attract(x, y);
  }

  function openCategory(id, x, y) {
    if (!themes[id]) id = 'todos';
    transitionAt(x, y, () => {
      state.category = id;
      state.showFavorites = false;
      setTheme(id);
      $('#homeView').classList.remove('active');
      $('#homeView').hidden = true;
      $('#collectionView').hidden = false;
      requestAnimationFrame(() => $('#collectionView').classList.add('active'));
      renderCollectionHero();
      renderPills();
      renderProducts();
      window.scrollTo(0, 0);
      setNav('catalog');
      history.replaceState(null, '', `#categoria=${id}`);
    }, id);
  }

  function goHome(options = {}) {
    if (!$('#homeView').hidden) return;
    transitionAt(innerWidth * .2, innerHeight * .25, () => {
      $('#collectionView').classList.remove('active');
      $('#collectionView').hidden = true;
      $('#homeView').hidden = false;
      setTheme('todos');
      requestAnimationFrame(() => $('#homeView').classList.add('active'));
      window.scrollTo(0, 0);
      setNav('home');
      if (options.updateHistory !== false) history.replaceState({ view: 'home' }, '', location.pathname);
    }, 'todos');
  }

  function renderCollectionHero() {
    const theme = themes[state.category];
    $('#collectionSymbol').textContent = theme.symbol;
    $('#collectionIndex').textContent = theme.index;
    $('#collectionEyebrow').textContent = state.showFavorites ? 'SUA SELEÇÃO' : `COLEÇÃO ${theme.index}`;
    $('#collectionTitle').textContent = state.showFavorites ? 'Favoritos' : theme.title;
    $('#collectionDescription').textContent = state.showFavorites
      ? 'Os produtos que você marcou para rever com calma depois.'
      : theme.desc;
  }

  function renderPills() {
    $('#categoryPills').innerHTML = categoryOrder.map(id => {
      const theme = themes[id];
      const active = !state.showFavorites && state.category === id;
      return `<button type="button" data-category="${id}" class="${active ? 'active' : ''}">${theme.symbol} ${theme.short}</button>`;
    }).join('');

    $$('#categoryPills button').forEach(button => button.addEventListener('click', event => {
      const nextCategory = button.dataset.category;
      if (nextCategory === state.category && !state.showFavorites) return;
      transitionAt(event.clientX || innerWidth * .5, event.clientY || innerHeight * .45, () => {
        state.category = nextCategory;
        state.showFavorites = false;
        setTheme(state.category);
        renderCollectionHero();
        renderPills();
        renderProducts();
        window.scrollTo(0, 0);
        history.replaceState(null, '', `#categoria=${state.category}`);
      }, nextCategory);
    }));
  }

  function switchCategoryBySwipe(direction) {
    if ($('#collectionView').hidden || $$('.overlay.open').length || state.showFavorites) return;
    const currentIndex = swipeOrder.includes(state.category) ? swipeOrder.indexOf(state.category) : (direction > 0 ? -1 : 0);
    const nextIndex = (currentIndex + direction + swipeOrder.length) % swipeOrder.length;
    const nextCategory = swipeOrder[nextIndex];
    transitionAt(direction > 0 ? innerWidth * .82 : innerWidth * .18, innerHeight * .42, () => {
      state.category = nextCategory;
      state.showFavorites = false;
      setTheme(nextCategory);
      renderCollectionHero();
      renderPills();
      renderProducts();
      window.scrollTo({ top: 0, behavior: 'auto' });
      history.replaceState(null, '', `#categoria=${nextCategory}`);
      $('#swipeHint')?.classList.add('used');
      storage.set('jb3d:swipeUsed', '1');
    }, nextCategory);
  }

  function filteredProducts() {
    let items = catalog.products.filter(product => product.active !== false);
    if (state.showFavorites) items = items.filter(product => state.favorites.has(product.id));
    else if (state.category !== 'todos') items = items.filter(product => product.category === state.category);

    const sorters = {
      featured: (a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)) || (a.order || 0) - (b.order || 0),
      name: (a, b) => String(a.title).localeCompare(String(b.title), 'pt-BR'),
    };
    return items.sort(sorters[state.sort] || sorters.featured);
  }

  function renderProducts() {
    const items = filteredProducts();
    $('#resultCount').textContent = items.length;
    $('#emptyState').hidden = items.length > 0;
    $('#productGrid').innerHTML = items.map((product, index) => productCard(product, index)).join('');

    $$('.product-card').forEach(card => {
      card.addEventListener('click', event => {
        if (Date.now() < suppressClickUntil) return;
        if (!event.target.closest('.favorite-button')) openProduct(card.dataset.id);
      });
      card.addEventListener('keydown', event => {
        if (event.key === 'Enter') openProduct(card.dataset.id);
      });
    });
    $$('.favorite-button').forEach(button => button.addEventListener('click', event => {
      event.stopPropagation();
      toggleFavorite(button.dataset.id);
    }));
  }

  function productCard(product, index) {
    const category = themes[product.category]?.title || product.category;
    return `<article class="product-card" data-id="${esc(product.id)}" tabindex="0" style="animation-delay:${Math.min(index * 42, 250)}ms">
      <div class="product-image">
        <img src="${esc(product.images?.[0] || 'favicon.png')}" alt="${esc(product.title)}" loading="lazy">
        <span class="product-badge">${esc(product.badge || 'JB3D')}</span>
        <button class="favorite-button ${state.favorites.has(product.id) ? 'active' : ''}" data-id="${esc(product.id)}" type="button" aria-label="Favoritar">♡</button>
      </div>
      <div class="product-info">
        <span class="product-category">${esc(category)}</span>
        <h3 class="product-title">${esc(product.title)}</h3>
        <p class="product-short">${esc(product.shortDescription || '')}</p>
        <div class="product-footer">
          <span class="product-consult">Ver detalhes</span>
          <span class="product-arrow">↗</span>
        </div>
      </div>
    </article>`;
  }

  function openProduct(id) {
    const product = catalog.products.find(item => item.id === id);
    if (!product) return;
    state.current = product;
    state.variant = product.variants?.[0] || null;
    $('#modalBadge').textContent = product.badge || '';
    $('#modalTitle').textContent = product.title;
    $('#modalShort').textContent = product.shortDescription || '';
    $('#modalDescription').textContent = product.description || product.shortDescription || '';
    $('#specList').innerHTML = (product.specs || []).map(spec => `<li>${esc(spec)}</li>`).join('');
    $('#galleryTrack').innerHTML = (product.images || []).map(url => `<div class="gallery-slide"><img src="${esc(url)}" alt="${esc(product.title)}"></div>`).join('');
    $('#galleryDots').innerHTML = (product.images || []).map((_, index) => `<i class="${index === 0 ? 'active' : ''}"></i>`).join('');
    $('#galleryTrack').scrollLeft = 0;
    $('#galleryTrack').onscroll = () => {
      const index = Math.round($('#galleryTrack').scrollLeft / Math.max(1, $('#galleryTrack').clientWidth));
      $$('#galleryDots i').forEach((dot, dotIndex) => dot.classList.toggle('active', dotIndex === index));
    };
    renderVariants();
    $('#modalFavorite').classList.toggle('active', state.favorites.has(product.id));
    updateWhatsapp();
    showOverlay($('#productOverlay'));
    history.pushState({ view: 'product', productId: product.id }, '', `#produto=${encodeURIComponent(product.id)}`);
  }

  function renderVariants() {
    const variants = state.current.variants || [];
    $('#variantSection').hidden = !variants.length;
    $('#variantList').innerHTML = variants.map((variant, index) => `<button type="button" data-index="${index}" class="${index === 0 ? 'active' : ''}">
      <span><b>${esc(variant.name)}</b><small>${esc(variant.details || '')}</small></span>
      <span class="variant-check">✓</span>
    </button>`).join('');
    $('#selectedVariant').textContent = state.variant?.name || '';
    $$('#variantList button').forEach(button => button.addEventListener('click', () => {
      state.variant = variants[Number(button.dataset.index)];
      $$('#variantList button').forEach(item => item.classList.toggle('active', item === button));
      $('#selectedVariant').textContent = state.variant.name;
      updateWhatsapp();
    }));
  }

  function updateWhatsapp() {
    const product = state.current;
    if (!product) return;
    const lines = [
      'Olá! Vi este produto no catálogo da JB3D:',
      `*${product.title}*`,
      state.variant ? `Versão: ${state.variant.name}` : null,
      'Gostaria de consultar disponibilidade e personalização.',
    ].filter(Boolean);
    const phone = String(catalog.brand.whatsapp || '').replace(/\D/g, '');
    $('#productWhatsapp').href = `https://wa.me/${phone}?text=${encodeURIComponent(lines.join('\n'))}`;
  }

  function toggleFavorite(id) {
    state.favorites.has(id) ? state.favorites.delete(id) : state.favorites.add(id);
    storage.set('jb3d:favorites', JSON.stringify([...state.favorites]));
    $('#favoriteCount').textContent = state.favorites.size;
    renderProducts();
    if (state.current?.id === id) $('#modalFavorite').classList.toggle('active', state.favorites.has(id));
    toast(state.favorites.has(id) ? 'Adicionado aos favoritos' : 'Removido dos favoritos');
  }

  function cartItemKey(productId, variantName = '') {
    return `${productId}::${variantName || 'padrao'}`;
  }

  function saveCart() {
    storage.set('jb3d:cart', JSON.stringify(state.cart));
    updateCartCount();
  }

  function updateCartCount() {
    const count = state.cart.reduce((total, item) => total + Math.max(1, Number(item.quantity) || 1), 0);
    const topCount = $('#cartCount');
    const navCount = $('#navCartCount');
    if (topCount) topCount.textContent = count;
    if (navCount) navCount.textContent = count;
  }

  function addCurrentToCart() {
    const product = state.current;
    if (!product) return;
    const variantName = state.variant?.name || '';
    const key = cartItemKey(product.id, variantName);
    const existing = state.cart.find(item => item.key === key);
    if (existing) existing.quantity += 1;
    else state.cart.push({
      key,
      productId: product.id,
      title: product.title,
      variant: variantName,
      quantity: 1,
      image: product.images?.[0] || 'favicon.png',
    });
    saveCart();
    renderCart();
    toast('Adicionado ao carrinho');
    const button = $('#addToCart');
    if (button) {
      const original = button.innerHTML;
      button.innerHTML = 'Adicionado <span>✓</span>';
      setTimeout(() => { button.innerHTML = original; }, 1100);
    }
  }

  function changeCartQuantity(key, delta) {
    const item = state.cart.find(entry => entry.key === key);
    if (!item) return;
    item.quantity = Math.max(0, (Number(item.quantity) || 1) + delta);
    if (item.quantity === 0) state.cart = state.cart.filter(entry => entry.key !== key);
    saveCart();
    renderCart();
  }

  function removeCartItem(key) {
    state.cart = state.cart.filter(item => item.key !== key);
    saveCart();
    renderCart();
  }

  function cartWhatsappMessage() {
    const lines = [
      'Olá! Montei esta seleção no catálogo da JB3D:',
      '',
      ...state.cart.flatMap((item, index) => [
        `${index + 1}. *${item.title}*`,
        item.variant ? `   Versão: ${item.variant}` : null,
        `   Quantidade: ${item.quantity}`,
        '',
      ].filter(Boolean)),
      'Gostaria de consultar disponibilidade, personalização e prazo para esta seleção.',
    ];
    return lines.join('\n');
  }

  function renderCart() {
    const empty = state.cart.length === 0;
    $('#cartEmpty').hidden = !empty;
    $('#cartFooter').hidden = empty;
    $('#cartItems').innerHTML = state.cart.map(item => `<article class="cart-item">
      <img src="${esc(item.image || 'favicon.png')}" alt="${esc(item.title)}">
      <div class="cart-item-copy"><strong>${esc(item.title)}</strong><small>${item.variant ? `Versão: ${esc(item.variant)}` : 'Versão padrão'}</small></div>
      <div class="cart-item-actions">
        <button type="button" data-cart-action="dec" data-key="${esc(item.key)}" aria-label="Diminuir quantidade">−</button>
        <b>${Math.max(1, Number(item.quantity) || 1)}</b>
        <button type="button" data-cart-action="inc" data-key="${esc(item.key)}" aria-label="Aumentar quantidade">＋</button>
        <button class="cart-remove" type="button" data-cart-action="remove" data-key="${esc(item.key)}" aria-label="Remover produto">×</button>
      </div>
    </article>`).join('');
    const phone = String(catalog.brand.whatsapp || '').replace(/\D/g, '');
    $('#cartWhatsapp').href = `https://wa.me/${phone}?text=${encodeURIComponent(cartWhatsappMessage())}`;
    $$('[data-cart-action]').forEach(button => button.addEventListener('click', () => {
      const action = button.dataset.cartAction;
      const key = button.dataset.key;
      if (action === 'inc') changeCartQuantity(key, 1);
      if (action === 'dec') changeCartQuantity(key, -1);
      if (action === 'remove') removeCartItem(key);
    }));
  }

  function openCart() {
    renderCart();
    showOverlay($('#cartOverlay'));
    setNav('cart');
  }

  function showFavorites() {
    const activate = () => {
      state.showFavorites = true;
      renderCollectionHero();
      renderPills();
      renderProducts();
      setNav('favorites');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    };
    if (!$('#homeView').hidden) {
      openCategory('todos', innerWidth * .8, innerHeight * .2);
      setTimeout(activate, 520);
    } else activate();
  }

  function normalize(value) {
    return String(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  }

  function renderSearch(query = '') {
    const term = normalize(query);
    const items = catalog.products
      .filter(product => !term || normalize([product.title, product.shortDescription, product.description, ...(product.tags || [])].join(' ')).includes(term))
      .slice(0, 12);
    $('#searchResults').innerHTML = items.map(product => `<button type="button" class="search-result" data-id="${esc(product.id)}">
      <img src="${esc(product.images[0])}" alt="">
      <span><strong>${esc(product.title)}</strong><small>${esc(themes[product.category]?.title || 'Produto JB3D')}</small></span><span>↗</span>
    </button>`).join('');
    $$('.search-result').forEach(button => button.addEventListener('click', () => {
      hideOverlay($('#searchOverlay'));
      setTimeout(() => openProduct(button.dataset.id), 300);
    }));
  }

  function showOverlay(element) {
    element.hidden = false;
    requestAnimationFrame(() => element.classList.add('open'));
    document.body.style.overflow = 'hidden';
  }

  function hideOverlay(element) {
    element.classList.remove('open');
    setTimeout(() => {
      element.hidden = true;
      if (!$$('.overlay.open').length) document.body.style.overflow = '';
    }, 300);
  }

  function toast(message) {
    const element = $('#toast');
    element.textContent = message;
    element.classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => element.classList.remove('show'), 2000);
  }

  function setNav() {}

  function hexToRgb(hex) {
    const normalized = hex.replace('#', '');
    const value = parseInt(normalized.length === 3 ? normalized.split('').map(char => char + char).join('') : normalized, 16);
    return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
  }

  function mixColor(a, b, amount) {
    return {
      r: a.r + (b.r - a.r) * amount,
      g: a.g + (b.g - a.g) * amount,
      b: a.b + (b.b - a.b) * amount,
    };
  }

  function initParticles() {
    const canvas = $('#particleField');
    const context = canvas.getContext('2d', { alpha: true });
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dpr = Math.min(devicePixelRatio || 1, 2);
    let width = 0;
    let height = 0;
    let particles = [];
    let currentColors = themes.todos.colors.map(hexToRgb);
    let targetColors = currentColors.map(color => ({ ...color }));
    const pointer = { x: innerWidth * .5, y: innerHeight * .45, tx: innerWidth * .5, ty: innerHeight * .45, active: false, pressed: false, energy: 0 };

    function makeParticle(index) {
      const angle = Math.random() * Math.PI * 2;
      const speed = .025 + Math.random() * .14;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        radius: .42 + Math.random() * .78,
        depth: .32 + Math.random() * .68,
        phase: Math.random() * Math.PI * 2,
        index,
      };
    }

    function resize() {
      width = innerWidth;
      height = innerHeight;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      const density = reduceMotion ? 26000 : 12200;
      const targetCount = Math.max(42, Math.min(104, Math.floor(width * height / density)));
      particles = Array.from({ length: targetCount }, (_, index) => makeParticle(index));
    }

    function setPointer(x, y, pressed = pointer.pressed, energy = .72) {
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      pointer.tx = x;
      pointer.ty = y;
      pointer.active = true;
      pointer.pressed = pressed;
      pointer.energy = Math.max(pointer.energy, energy);
      document.documentElement.style.setProperty('--touch-x', `${x}px`);
      document.documentElement.style.setProperty('--touch-y', `${y}px`);
    }

    addEventListener('pointermove', event => setPointer(event.clientX, event.clientY, pointer.pressed, .62), { passive: true });
    addEventListener('pointerdown', event => setPointer(event.clientX, event.clientY, true, 1), { passive: true });
    addEventListener('pointerup', event => setPointer(event.clientX, event.clientY, false, .88), { passive: true });
    addEventListener('pointercancel', () => { pointer.pressed = false; }, { passive: true });
    addEventListener('touchstart', event => {
      const touch = event.touches[0];
      if (touch) setPointer(touch.clientX, touch.clientY, true, 1);
    }, { passive: true });
    addEventListener('touchmove', event => {
      const touch = event.touches[0];
      if (touch) setPointer(touch.clientX, touch.clientY, true, 1);
    }, { passive: true });
    addEventListener('touchend', event => {
      const touch = event.changedTouches[0];
      if (touch) setPointer(touch.clientX, touch.clientY, false, .9);
      pointer.pressed = false;
    }, { passive: true });

    function updateParticle(particle, time) {
      particle.phase += .002 + particle.depth * .0014;
      particle.vx += Math.cos(particle.phase + time * .00007) * .00055;
      particle.vy += Math.sin(particle.phase + time * .00006) * .00055;

      const dx = pointer.x - particle.x;
      const dy = pointer.y - particle.y;
      const distance = Math.hypot(dx, dy) || 1;
      const range = 190 + pointer.energy * 220;
      if (pointer.energy > .025 && distance < range) {
        const influence = Math.pow(1 - distance / range, 1.6);
        const gravity = influence * (.007 + pointer.energy * (pointer.pressed ? .105 : .046)) * particle.depth;
        const orbit = influence * pointer.energy * (pointer.pressed ? .036 : .014);
        particle.vx += dx / distance * gravity + (-dy / distance) * orbit;
        particle.vy += dy / distance * gravity + (dx / distance) * orbit;
        if (distance < 28) {
          const cushion = (28 - distance) / 28 * .035;
          particle.vx -= dx / distance * cushion;
          particle.vy -= dy / distance * cushion;
        }
      }

      particle.vx *= .987;
      particle.vy *= .987;
      const maxSpeed = .55 + pointer.energy * 1.18;
      const speed = Math.hypot(particle.vx, particle.vy);
      if (speed > maxSpeed) {
        particle.vx = particle.vx / speed * maxSpeed;
        particle.vy = particle.vy / speed * maxSpeed;
      }
      particle.x += particle.vx;
      particle.y += particle.vy;
      if (particle.x < -24) particle.x = width + 24;
      if (particle.x > width + 24) particle.x = -24;
      if (particle.y < -24) particle.y = height + 24;
      if (particle.y > height + 24) particle.y = -24;
    }

    function drawPointerField() {
      if (pointer.energy < .025) return;
      const radius = 28 + pointer.energy * 100;
      const gradient = context.createRadialGradient(pointer.x, pointer.y, 0, pointer.x, pointer.y, radius);
      gradient.addColorStop(0, `rgba(216,241,255,${.055 * pointer.energy})`);
      gradient.addColorStop(.4, `rgba(89,169,234,${.035 * pointer.energy})`);
      gradient.addColorStop(1, 'rgba(28,102,169,0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.arc(pointer.x, pointer.y, radius, 0, Math.PI * 2);
      context.fill();
      context.beginPath();
      context.strokeStyle = `rgba(205,236,255,${.13 * pointer.energy})`;
      context.lineWidth = .55;
      context.arc(pointer.x, pointer.y, 18 + pointer.energy * 16, 0, Math.PI * 2);
      context.stroke();
    }

    function frame(time) {
      context.clearRect(0, 0, width, height);
      pointer.x += (pointer.tx - pointer.x) * .19;
      pointer.y += (pointer.ty - pointer.y) * .19;
      if (!pointer.pressed) pointer.energy *= .974;
      currentColors = currentColors.map((color, index) => mixColor(color, targetColors[index], .022));
      particles.forEach(particle => updateParticle(particle, time));

      for (let i = 0; i < particles.length; i += 1) {
        const a = particles[i];
        for (let j = i + 1; j < particles.length; j += 1) {
          const b = particles[j];
          const distance = Math.hypot(a.x - b.x, a.y - b.y);
          const maxDistance = 86 + Math.min(a.depth, b.depth) * 34;
          if (distance < maxDistance) {
            const alpha = (1 - distance / maxDistance) * .092 * Math.min(a.depth, b.depth);
            const color = mixColor(currentColors[0], currentColors[1], (a.depth + b.depth) * .5);
            context.beginPath();
            context.strokeStyle = `rgba(${color.r|0},${color.g|0},${color.b|0},${alpha})`;
            context.lineWidth = .38;
            context.moveTo(a.x, a.y);
            context.lineTo(b.x, b.y);
            context.stroke();
          }
        }
      }

      if (pointer.energy > .04) {
        particles.forEach(particle => {
          const distance = Math.hypot(pointer.x - particle.x, pointer.y - particle.y);
          const range = 150 + pointer.energy * 94;
          if (distance < range) {
            context.beginPath();
            context.strokeStyle = `rgba(181,224,255,${(1-distance/range)*.16*pointer.energy})`;
            context.lineWidth = .42;
            context.moveTo(particle.x, particle.y);
            context.lineTo(pointer.x, pointer.y);
            context.stroke();
          }
        });
      }

      particles.forEach(particle => {
        const color = mixColor(currentColors[0], currentColors[1], particle.depth);
        const alpha = .25 + particle.depth * .5;
        context.beginPath();
        context.fillStyle = `rgba(${color.r|0},${color.g|0},${color.b|0},${alpha})`;
        context.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2);
        context.fill();
      });
      drawPointerField();
      requestAnimationFrame(frame);
    }

    window.JB3D_PARTICLES = {
      setColors(colors) { targetColors = colors.map(hexToRgb); },
      attract(x, y) { setPointer(x, y, true, 1); setTimeout(() => { pointer.pressed = false; }, 220); },
    };
    resize();
    addEventListener('resize', resize);
    requestAnimationFrame(frame);
  }

  function initIntro() {
    const intro = $('#introStage');
    if (!intro) return;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    let finished = false;
    requestAnimationFrame(() => intro.classList.add('ready'));
    const finish = () => {
      if (finished) return;
      finished = true;
      document.body.classList.add('intro-handoff');
      intro.classList.add('handoff');
      setTimeout(() => document.body.classList.remove('intro-active'), reduced ? 80 : 160);
      setTimeout(() => {
        intro.hidden = true;
        document.body.classList.remove('intro-handoff');
      }, reduced ? 180 : 980);
    };
    intro.addEventListener('click', finish, { once: true });
    setTimeout(finish, reduced ? 260 : 2680);
  }


  function bindEvents() {
    $('#homeButton').onclick = goHome;
    $('#backButton').onclick = goHome;
    $('#favoritesButton').onclick = showFavorites;
    $('#cartButton').onclick = openCart;
    $$('[data-close-cart]').forEach(button => button.onclick = () => hideOverlay($('#cartOverlay')));
    $('#clearCart').onclick = () => { state.cart = []; saveCart(); renderCart(); toast('Carrinho esvaziado'); };
    $('#addToCart').onclick = addCurrentToCart;

    const openSearch = () => {
      renderSearch('');
      showOverlay($('#searchOverlay'));
      setTimeout(() => $('#searchInput').focus(), 100);
    };
    $('#searchButton').onclick = openSearch;
    $('#searchInput').oninput = event => renderSearch(event.target.value);
    $$('[data-close-search]').forEach(button => button.onclick = () => hideOverlay($('#searchOverlay')));
    $('#sortButton').onclick = () => showOverlay($('#sortOverlay'));
    $$('[data-close-sort]').forEach(button => button.onclick = () => hideOverlay($('#sortOverlay')));
    $$('[data-sort]').forEach(button => button.onclick = () => {
      state.sort = button.dataset.sort;
      $$('[data-sort]').forEach(item => item.classList.toggle('active', item === button));
      renderProducts();
      hideOverlay($('#sortOverlay'));
    });
    $$('[data-close-product]').forEach(button => button.onclick = () => {
      hideOverlay($('#productOverlay'));
      history.replaceState({ view: 'category', category: state.category }, '', `#categoria=${state.category}`);
    });
    $('#modalFavorite').onclick = () => state.current && toggleFavorite(state.current.id);

    const phone = String(catalog.brand.whatsapp || '').replace(/\D/g, '');
    const whatsappUrl = `https://wa.me/${phone}`;
    const instagramUrl = catalog.brand.instagramUrl || 'https://www.instagram.com/jb3d.oficial/';
    const shopeeUrl = catalog.brand.shopeeStoreUrl || 'https://www.shopee.com.br/jb3d.oficial';
    ['#homeWhatsapp', '#heroWhatsapp'].forEach(selector => { const link = $(selector); if (link) link.href = whatsappUrl; });
    ['#homeInstagram', '#heroInstagram'].forEach(selector => { const link = $(selector); if (link) link.href = instagramUrl; });
    ['#homeShopee', '#heroShopee'].forEach(selector => { const link = $(selector); if (link) link.href = shopeeUrl; });
    addEventListener('scroll', () => { $('.topbar').classList.toggle('scrolled', scrollY > 20); document.documentElement.style.setProperty('--scrollY', `${scrollY}px`); }, { passive: true });

    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let startTarget = null;
    addEventListener('touchstart', event => {
      const touch = event.touches[0];
      startX = touch?.clientX || 0;
      startY = touch?.clientY || 0;
      startTime = Date.now();
      startTarget = event.target;
    }, { passive: true });
    addEventListener('touchend', event => {
      const touch = event.changedTouches[0];
      if (!touch || $('#collectionView').hidden || $$('.overlay.open').length) return;
      if (startTarget?.closest?.('.category-pills,.gallery-track,input,textarea,select,[data-no-swipe]')) return;
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      const elapsed = Date.now() - startTime;
      if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.35 || elapsed > 900) return;
      suppressClickUntil = Date.now() + 500;
      switchCategoryBySwipe(dx < 0 ? 1 : -1);
    }, { passive: true });

    addEventListener('popstate', () => {
      const productOverlay = $('#productOverlay');
      const productWasOpen = productOverlay && (!productOverlay.hidden || productOverlay.classList.contains('open'));
      if (productWasOpen) {
        hideOverlay(productOverlay);
        state.current = null;
        state.variant = null;
        goHome({ updateHistory: false });
        history.replaceState({ view: 'home' }, '', location.pathname);
        return;
      }
      const categoryMatch = location.hash.match(/categoria=([^&]+)/);
      if (categoryMatch && themes[categoryMatch[1]]) {
        openCategory(categoryMatch[1], innerWidth * .5, innerHeight * .35);
      } else if (!$('#homeView').hidden) {
        history.replaceState({ view: 'home' }, '', location.pathname);
      } else {
        goHome({ updateHistory: false });
      }
    });

    document.addEventListener('keydown' , event => {
      if (event.key !== 'Escape') return;
      const openOverlay = $$('.overlay.open').at(-1);
      if (openOverlay) hideOverlay(openOverlay);
      else if (!$('#collectionView').hidden) goHome();
    });
  }

  async function initApp() {
    await loadCatalogData();
    history.replaceState({ view: 'home' }, '', location.pathname + location.search + location.hash);
    renderPortals();
    $('#favoriteCount').textContent = state.favorites.size;
    updateCartCount();
    bindEvents();
    if (storage.get('jb3d:swipeUsed')) $('#swipeHint')?.classList.add('used');
    initParticles();
    initIntro();
    setTheme('todos');

    const hash = location.hash.match(/categoria=([^&]+)/);
    if (hash && themes[hash[1]]) setTimeout(() => openCategory(hash[1]), 180);
    if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register('sw.js').catch(() => {});
  }

  initApp().catch(error => {
    console.error(error);
    catalog = window.JB3D_DEMO_CATALOG;
    syncThemesFromCatalog();
    renderPortals();
    bindEvents();
    initParticles();
    initIntro();
    setTheme('todos');
  });
})();
