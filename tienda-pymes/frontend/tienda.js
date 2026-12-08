// tienda.js - catalogo con busqueda y carrito de compras del cliente.
const API_URL = 'http://localhost:3000/api';
const IVA = 0.13;

let productos = [];
let carrito = { lineas: [], subtotal: 0 };
let cupon = null; // { codigo, descuento } cuando el cliente aplico uno valido

function $(id) {
  return document.getElementById(id);
}

function escapar(texto) {
  return String(texto === undefined || texto === null ? '' : texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function colones(monto) {
  return `₡${Number(monto).toLocaleString('es-CR')}`;
}

function mostrarMensaje(texto, tipo = 'success') {
  $('mensaje').innerHTML = `<div class="alert alert-${tipo}" role="alert">${escapar(texto)}</div>`;
}

async function pedir(url, opciones) {
  const res = await fetch(url, opciones);
  let datos = {};
  try {
    datos = await res.json();
  } catch (err) {
    datos = {};
  }
  if (!res.ok) {
    throw new Error(datos.error || `Error ${res.status}`);
  }
  return datos;
}

function jsonOpts(method, body) {
  return { method: method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) };
}

function esCliente() {
  return window.TiendaAuth.esCliente();
}

// ---------- catalogo ----------

function armarQuery() {
  const params = new URLSearchParams();
  const texto = $('busqueda').value.trim();
  if (texto) params.set('q', texto);
  if ($('filtroCategoria').value) params.set('categoriaId', $('filtroCategoria').value);
  if ($('precioMin').value) params.set('min', $('precioMin').value);
  if ($('precioMax').value) params.set('max', $('precioMax').value);
  params.set('activo', 'true');
  return params.toString();
}

async function cargarCategorias() {
  try {
    const categorias = await pedir(`${API_URL}/categorias`);
    let opciones = '<option value="">Todas las categorías</option>';
    for (const c of categorias) {
      opciones += `<option value="${escapar(c._id)}">${escapar(c.nombre)}</option>`;
    }
    $('filtroCategoria').innerHTML = opciones;
  } catch (err) {
    // sin categorias el filtro queda en "Todas"
  }
}

async function cargarProductos() {
  try {
    productos = await pedir(`${API_URL}/productos?${armarQuery()}`);
    renderCatalogo();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

function renderCatalogo() {
  if (productos.length === 0) {
    $('catalogo').innerHTML = '<p class="text-muted">No encontramos prendas con esos filtros.</p>';
    return;
  }
  let html = '';
  for (const p of productos) {
    let opciones = '';
    for (const v of p.variantes || []) {
      const agotada = v.stock <= 0;
      opciones += `<option value="${escapar(v.sku)}"${agotada ? ' disabled' : ''}>${escapar(v.talla)} / ${escapar(v.color)} (${agotada ? 'agotado' : v.stock + ' disp.'})</option>`;
    }
    let boton = '';
    if (esCliente()) {
      boton = `<div class="input-group input-group-sm mt-2">
        <input type="number" class="form-control" min="1" value="1" data-cant="${escapar(p._id)}" aria-label="Cantidad" style="max-width:70px" />
        <button class="btn btn-primary" data-agregar="${escapar(p._id)}"><i class="fa-solid fa-cart-plus me-1" aria-hidden="true"></i>Agregar</button>
      </div>`;
    }
    html += `<div class="col-sm-6 col-xl-4"><div class="card h-100 shadow-sm"><div class="card-body">
      <h2 class="h6 mb-1">${escapar(p.nombre)}</h2>
      <p class="small text-muted mb-2">${escapar(p.descripcion || '')}</p>
      <p class="fw-semibold mb-2">${colones(p.precio.monto)}</p>
      <select class="form-select form-select-sm" data-var="${escapar(p._id)}">${opciones}</select>
      ${boton}
    </div></div></div>`;
  }
  $('catalogo').innerHTML = html;
}

async function agregar(productoId) {
  const select = document.querySelector(`[data-var="${productoId}"]`);
  const cantidad = Number(document.querySelector(`[data-cant="${productoId}"]`).value);
  if (!select || !select.value) {
    mostrarMensaje('Elija una talla y color disponibles', 'warning');
    return;
  }
  try {
    carrito = await pedir(`${API_URL}/carrito/lineas`, jsonOpts('POST', { sku: select.value, cantidad: cantidad }));
    cupon = null;
    $('mensaje').innerHTML = '';
    renderCarrito();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

// ---------- carrito ----------

function totales() {
  const descuento = cupon ? cupon.descuento : 0;
  const base = carrito.subtotal - descuento;
  const impuestos = Math.round(base * IVA);
  return { descuento: descuento, impuestos: impuestos, total: base + impuestos };
}

function renderCarrito() {
  const cuerpo = $('cuerpoCarrito');
  if (!window.TiendaAuth.usuario()) {
    cuerpo.innerHTML = '<p class="mb-0">Para comprar, <a href="login.html?volver=tienda.html">ingrese o cree su cuenta</a>.</p>';
    return;
  }
  if (!esCliente()) {
    cuerpo.innerHTML = '<p class="text-muted mb-0">El carrito es solo para cuentas de cliente.</p>';
    return;
  }
  if (carrito.lineas.length === 0) {
    cuerpo.innerHTML = '<p class="text-muted mb-0">Su carrito está vacío.</p>';
    return;
  }
  let filas = '';
  for (const l of carrito.lineas) {
    filas += `<div class="d-flex justify-content-between align-items-center mb-2">
      <div class="small"><strong>${escapar(l.nombre)}</strong><br><span class="text-muted">${escapar(l.sku)} · ${colones(l.precioUnit)}</span></div>
      <div class="d-flex align-items-center gap-1">
        <input type="number" min="0" value="${l.cantidad}" class="form-control form-control-sm" style="width:64px" data-cambiar="${escapar(l.sku)}" aria-label="Cantidad" />
        <button class="btn btn-sm btn-outline-danger" data-quitar="${escapar(l.sku)}" aria-label="Quitar"><i class="fa-solid fa-xmark"></i></button>
      </div></div>`;
  }
  const t = totales();
  let lineaCupon = '';
  if (cupon) {
    lineaCupon = `<div class="d-flex justify-content-between text-success"><span>Descuento (${escapar(cupon.codigo)})</span><span>-${colones(t.descuento)}</span></div>`;
  }
  cuerpo.innerHTML = `${filas}
    <div class="input-group input-group-sm my-3">
      <input type="text" class="form-control" id="codigoCupon" placeholder="Código de cupón" value="${cupon ? escapar(cupon.codigo) : ''}" />
      <button class="btn btn-outline-secondary" id="btnCupon">Aplicar</button>
    </div>
    <div class="small">
      <div class="d-flex justify-content-between"><span>Subtotal</span><span>${colones(carrito.subtotal)}</span></div>
      ${lineaCupon}
      <div class="d-flex justify-content-between"><span>IVA 13%</span><span>${colones(t.impuestos)}</span></div>
      <div class="d-flex justify-content-between fw-bold fs-6 mt-1"><span>Total</span><span>${colones(t.total)}</span></div>
    </div>
    <button class="btn btn-success w-100 mt-3" id="btnConfirmar">Confirmar pedido</button>
    <button class="btn btn-link btn-sm text-danger w-100" id="btnVaciar">Vaciar carrito</button>`;
}

async function cargarCarrito() {
  if (!esCliente()) {
    renderCarrito();
    return;
  }
  try {
    carrito = await pedir(`${API_URL}/carrito`);
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
  renderCarrito();
}

async function aplicarCupon() {
  const codigo = $('codigoCupon').value.trim();
  if (codigo === '') {
    cupon = null;
    renderCarrito();
    return;
  }
  try {
    const datos = await pedir(`${API_URL}/cupones/validar?codigo=${encodeURIComponent(codigo)}&subtotal=${carrito.subtotal}`);
    cupon = { codigo: datos.codigo, descuento: datos.descuento };
    mostrarMensaje(`Cupón ${datos.codigo} aplicado`);
  } catch (err) {
    cupon = null;
    mostrarMensaje(err.message, 'danger');
  }
  renderCarrito();
}

async function confirmar() {
  try {
    const cuerpo = {};
    if (cupon) cuerpo.cuponCodigo = cupon.codigo;
    const pedido = await pedir(`${API_URL}/carrito/confirmar`, jsonOpts('POST', cuerpo));
    location.href = `mis-pedidos.html?nuevo=${encodeURIComponent(pedido._id)}`;
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

async function alTocarCarrito(e) {
  const quitar = e.target.closest('[data-quitar]');
  try {
    if (quitar) {
      carrito = await pedir(`${API_URL}/carrito/lineas/${encodeURIComponent(quitar.dataset.quitar)}`, { method: 'DELETE' });
      cupon = null;
      renderCarrito();
    } else if (e.target.id === 'btnCupon') {
      await aplicarCupon();
    } else if (e.target.id === 'btnConfirmar') {
      await confirmar();
    } else if (e.target.id === 'btnVaciar') {
      carrito = await pedir(`${API_URL}/carrito`, { method: 'DELETE' });
      cupon = null;
      renderCarrito();
    }
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

async function alCambiarCarrito(e) {
  const campo = e.target.closest('[data-cambiar]');
  if (!campo) return;
  try {
    carrito = await pedir(`${API_URL}/carrito/lineas/${encodeURIComponent(campo.dataset.cambiar)}`, jsonOpts('PUT', { cantidad: Number(campo.value) }));
    cupon = null;
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
  renderCarrito();
}

// ---------- eventos ----------

$('formBusqueda').addEventListener('submit', (e) => {
  e.preventDefault();
  cargarProductos();
});
$('btnLimpiar').addEventListener('click', () => {
  $('formBusqueda').reset();
  cargarProductos();
});
$('catalogo').addEventListener('click', (e) => {
  const boton = e.target.closest('[data-agregar]');
  if (boton) agregar(boton.dataset.agregar);
});
$('cuerpoCarrito').addEventListener('click', alTocarCarrito);
$('cuerpoCarrito').addEventListener('change', alCambiarCarrito);

document.addEventListener('DOMContentLoaded', async () => {
  await cargarCategorias();
  await cargarProductos();
  await cargarCarrito();
});
