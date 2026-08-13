const API_BASE = 'http://localhost:5000/api';

// ---------- State ----------
let currentUser = JSON.parse(localStorage.getItem('user') || 'null');
let cart = JSON.parse(localStorage.getItem('cart') || '[]'); // [{productId, name, price, quantity}]
let products = [];

// ---------- Helpers ----------
function saveUser(user) {
  currentUser = user;
  localStorage.setItem('user', JSON.stringify(user));
  updateAuthUI();
}

function logout() {
  currentUser = null;
  localStorage.removeItem('user');
  updateAuthUI();
  showView('catalog');
}

function saveCart() {
  localStorage.setItem('cart', JSON.stringify(cart));
  document.getElementById('cart-count').textContent = cart.reduce((sum, i) => sum + i.quantity, 0);
}

async function apiFetch(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (currentUser && currentUser.token) {
    headers['Authorization'] = `Bearer ${currentUser.token}`;
  }
  const res = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const data = await res.json();
  if (!res.ok) throw new Error(data.message || 'Request failed');
  return data;
}

function setVisible(el, visible) {
  // Buttons/spans default to inline-block/inline; explicitly set rather than
  // clearing inline style, since the CSS class would otherwise keep it hidden.
  el.style.display = visible ? (el.tagName === 'SPAN' ? 'inline' : 'inline-block') : 'none';
}

function updateAuthUI() {
  const authEls = document.querySelectorAll('.hidden-auth');
  const guestEls = document.querySelectorAll('.hidden-guest');
  const adminEls = document.querySelectorAll('.hidden-admin');

  if (currentUser) {
    authEls.forEach(el => setVisible(el, true));
    guestEls.forEach(el => setVisible(el, false));
    document.getElementById('user-greeting').textContent = `Hi, ${currentUser.name}`;
    adminEls.forEach(el => setVisible(el, currentUser.role === 'admin'));
  } else {
    authEls.forEach(el => setVisible(el, false));
    guestEls.forEach(el => setVisible(el, true));
    adminEls.forEach(el => setVisible(el, false));
  }
}

function showView(view) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(`view-${view}`).classList.add('active');
  document.querySelectorAll('.nav-btn').forEach(b => b.classList.remove('active'));
  const btn = document.querySelector(`.nav-btn[data-view="${view}"]`);
  if (btn) btn.classList.add('active');

  if (view === 'cart') renderCart();
  if (view === 'orders') loadMyOrders();
  if (view === 'admin') { loadAdminProducts(); loadAdminOrders(); }
}

// ---------- Catalog ----------
async function loadProducts() {
  try {
    products = await apiFetch('/products');
    renderProducts();
  } catch (err) {
    document.getElementById('product-grid').textContent = 'Failed to load products. Is the backend running?';
  }
}

function renderProducts() {
  const grid = document.getElementById('product-grid');
  grid.innerHTML = '';
  products.forEach(p => {
    const card = document.createElement('div');
    card.className = 'product-card';
    card.innerHTML = `
      <img src="${p.image || 'https://via.placeholder.com/220x140?text=' + encodeURIComponent(p.name)}" alt="${p.name}" />
      <h3>${p.name}</h3>
      <p class="desc">${p.description}</p>
      <div class="price">$${p.price.toFixed(2)}</div>
      <div class="stock">${p.stock > 0 ? p.stock + ' in stock' : 'Out of stock'}</div>
      <button class="primary-btn" ${p.stock <= 0 ? 'disabled' : ''} data-id="${p._id}">Add to Cart</button>
    `;
    card.querySelector('button').addEventListener('click', () => addToCart(p));
    grid.appendChild(card);
  });
}

// ---------- Cart ----------
function addToCart(product) {
  const existing = cart.find(i => i.productId === product._id);
  if (existing) {
    existing.quantity += 1;
  } else {
    cart.push({ productId: product._id, name: product.name, price: product.price, quantity: 1 });
  }
  saveCart();
}

function removeFromCart(productId) {
  cart = cart.filter(i => i.productId !== productId);
  saveCart();
  renderCart();
}

function renderCart() {
  const container = document.getElementById('cart-items');
  container.innerHTML = '';
  if (cart.length === 0) {
    container.innerHTML = '<p>Your cart is empty.</p>';
    document.getElementById('cart-total').textContent = '';
    return;
  }
  let total = 0;
  cart.forEach(item => {
    total += item.price * item.quantity;
    const row = document.createElement('div');
    row.className = 'cart-row';
    row.innerHTML = `
      <span>${item.name} x ${item.quantity}</span>
      <span>$${(item.price * item.quantity).toFixed(2)}</span>
      <button class="secondary-btn">Remove</button>
    `;
    row.querySelector('button').addEventListener('click', () => removeFromCart(item.productId));
    container.appendChild(row);
  });
  document.getElementById('cart-total').textContent = `Total: $${total.toFixed(2)}`;
}

async function checkout() {
  const msg = document.getElementById('checkout-message');
  if (!currentUser) {
    msg.textContent = 'Please login before checking out.';
    msg.className = 'message error';
    showView('auth');
    return;
  }
  if (cart.length === 0) {
    msg.textContent = 'Your cart is empty.';
    msg.className = 'message error';
    return;
  }
  try {
    const items = cart.map(i => ({ productId: i.productId, quantity: i.quantity }));
    await apiFetch('/orders', { method: 'POST', body: JSON.stringify({ items }) });
    cart = [];
    saveCart();
    renderCart();
    msg.textContent = 'Order placed successfully!';
    msg.className = 'message success';
    loadProducts(); // refresh stock
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'message error';
  }
}

// ---------- Orders (customer) ----------
async function loadMyOrders() {
  const container = document.getElementById('orders-list');
  if (!currentUser) {
    container.innerHTML = '<p>Please login to view your orders.</p>';
    return;
  }
  try {
    const orders = await apiFetch('/orders/my');
    if (orders.length === 0) {
      container.innerHTML = '<p>No orders yet.</p>';
      return;
    }
    container.innerHTML = orders.map(o => `
      <div class="order-card">
        <div><strong>Order #${o._id.slice(-6)}</strong> — <span class="status-badge">${o.status}</span></div>
        <div>Total: $${o.totalPrice.toFixed(2)}</div>
        <div>Items: ${o.items.map(i => `${i.product?.name || 'Product'} x${i.quantity}`).join(', ')}</div>
        <div>Placed: ${new Date(o.createdAt).toLocaleString()}</div>
      </div>
    `).join('');
  } catch (err) {
    container.textContent = err.message;
  }
}

// ---------- Auth ----------
document.getElementById('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = document.getElementById('login-email').value;
  const password = document.getElementById('login-password').value;
  const msg = document.getElementById('login-message');
  try {
    const user = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    saveUser(user);
    msg.textContent = 'Logged in!';
    msg.className = 'message success';
    showView('catalog');
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'message error';
  }
});

document.getElementById('register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const name = document.getElementById('register-name').value;
  const email = document.getElementById('register-email').value;
  const password = document.getElementById('register-password').value;
  const isAdmin = document.getElementById('register-admin').checked;
  const msg = document.getElementById('register-message');
  try {
    const user = await apiFetch('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, role: isAdmin ? 'admin' : 'user' }),
    });
    saveUser(user);
    msg.textContent = 'Registered and logged in!';
    msg.className = 'message success';
    showView('catalog');
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'message error';
  }
});

document.getElementById('logout-btn').addEventListener('click', logout);

// ---------- Admin: Products ----------
document.getElementById('product-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const msg = document.getElementById('product-form-message');
  const payload = {
    name: document.getElementById('p-name').value,
    description: document.getElementById('p-description').value,
    price: parseFloat(document.getElementById('p-price').value),
    stock: parseInt(document.getElementById('p-stock').value, 10),
    category: document.getElementById('p-category').value,
    image: document.getElementById('p-image').value,
  };
  try {
    await apiFetch('/products', { method: 'POST', body: JSON.stringify(payload) });
    msg.textContent = 'Product added!';
    msg.className = 'message success';
    e.target.reset();
    loadProducts();
    loadAdminProducts();
  } catch (err) {
    msg.textContent = err.message;
    msg.className = 'message error';
  }
});

async function loadAdminProducts() {
  const container = document.getElementById('admin-product-list');
  try {
    const list = await apiFetch('/products');
    container.innerHTML = list.map(p => `
      <div class="admin-product-row">
        <span>${p.name} — $${p.price.toFixed(2)} — ${p.stock} in stock</span>
        <button class="secondary-btn" data-id="${p._id}">Delete</button>
      </div>
    `).join('');
    container.querySelectorAll('button').forEach(btn => {
      btn.addEventListener('click', async () => {
        try {
          await apiFetch(`/products/${btn.dataset.id}`, { method: 'DELETE' });
          loadAdminProducts();
          loadProducts();
        } catch (err) {
          alert(err.message);
        }
      });
    });
  } catch (err) {
    container.textContent = err.message;
  }
}

// ---------- Admin: Orders ----------
async function loadAdminOrders() {
  const container = document.getElementById('admin-orders-list');
  try {
    const orders = await apiFetch('/orders');
    if (orders.length === 0) {
      container.innerHTML = '<p>No orders yet.</p>';
      return;
    }
    container.innerHTML = orders.map(o => `
      <div class="admin-order-row">
        <span>#${o._id.slice(-6)} — ${o.user?.name || 'Unknown'} — $${o.totalPrice.toFixed(2)}</span>
        <select data-id="${o._id}">
          ${['pending', 'processing', 'shipped', 'delivered', 'cancelled'].map(s =>
            `<option value="${s}" ${s === o.status ? 'selected' : ''}>${s}</option>`
          ).join('')}
        </select>
      </div>
    `).join('');
    container.querySelectorAll('select').forEach(sel => {
      sel.addEventListener('change', async () => {
        try {
          await apiFetch(`/orders/${sel.dataset.id}/status`, {
            method: 'PUT',
            body: JSON.stringify({ status: sel.value }),
          });
        } catch (err) {
          alert(err.message);
        }
      });
    });
  } catch (err) {
    container.textContent = err.message;
  }
}

// ---------- Nav wiring ----------
document.querySelectorAll('.nav-btn[data-view]').forEach(btn => {
  btn.addEventListener('click', () => showView(btn.dataset.view));
});
document.getElementById('checkout-btn').addEventListener('click', checkout);

// ---------- Init ----------
updateAuthUI();
saveCart();
loadProducts();
