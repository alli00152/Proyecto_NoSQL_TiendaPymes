// ROL 4 (JS e integración) - pedidos que descuentan el stock
// Consume /api/pedidos y /api/productos del backend. El contrato está en backend/README.md.
const API_URL = 'http://localhost:3000/api';

// ---------- Capa de datos ----------

// Pide datos a la API y devuelve el JSON. Si algo falla, lanza un error con el mensaje
async function pedir(url, opciones) {
  const res = await fetch(url, opciones);
  let datos = {};
  try {
    datos = await res.json();
  } catch (err) {
    datos = {};
  }
  if (!res.ok) {
    if (datos.error) {
      throw new Error(datos.error);
    }
    throw new Error(`Error ${res.status}`);
  }
  return datos;
}

// Arma las opciones del fetch para mandar un objeto como JSON
function jsonOpts(method, body) {
  return {
    method: method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  };
}

const api = {
  // Pide la lista de productos, para llenar el select con sus variantes y su stock
  listarProductos() {
    return pedir(`${API_URL}/productos`);
  },
  // Pide la lista de pedidos
  listarPedidos() {
    return pedir(`${API_URL}/pedidos`);
  },
  // Crea un pedido con las líneas que armó el usuario
  crear(pedido) {
    return pedir(`${API_URL}/pedidos`, jsonOpts('POST', pedido));
  },
};

// ---------- Interfaz ----------

// Busca un elemento del HTML por su id
function $(id) {
  return document.getElementById(id);
}

const form = $('formLinea');
// Cada variante del catálogo, ya con el nombre y el precio de su producto
let variantes = [];
// Las líneas del pedido que se está armando. Se guardan acá hasta confirmarlo
let lineas = [];
let pedidos = [];

// Cambia un caracter que el navegador podría tomar como HTML por su código
function escaparCaracter(caracter) {
  if (caracter === '&') return '&amp;';
  if (caracter === '<') return '&lt;';
  if (caracter === '>') return '&gt;';
  if (caracter === '"') return '&quot;';
  return '&#39;';
}

// Deja un texto listo para ponerlo dentro del HTML
function escapar(texto) {
  if (texto === undefined || texto === null) {
    return '';
  }
  return String(texto).replace(/[&<>"']/g, escaparCaracter);
}

// Muestra un aviso de color arriba de la página
function mostrarMensaje(texto, tipo = 'success') {
  $('mensaje').innerHTML =
    `<div class="alert alert-${tipo} alert-dismissible fade show" role="alert">${escapar(texto)}` +
    `<button type="button" class="btn-close" data-bs-dismiss="alert"></button></div>`;
}

// Escribe un monto en colones, con los separadores de Costa Rica
function colones(monto) {
  return `₡${Number(monto).toLocaleString('es-CR')}`;
}

// Junta la talla y el color de una prenda, como "M/Blanco"
function tallaColor(item) {
  let texto = '';
  if (item.talla) {
    texto = item.talla;
  }
  if (item.color) {
    if (texto !== '') {
      texto = texto + '/';
    }
    texto = texto + item.color;
  }
  return texto;
}

// Busca una variante del catálogo por su sku. Devuelve null si no está
function buscarVariante(sku) {
  for (const variante of variantes) {
    if (variante.sku === sku) {
      return variante;
    }
  }
  return null;
}

// Busca una línea del pedido por su sku. Devuelve null si no está
function buscarLinea(sku) {
  for (const linea of lineas) {
    if (linea.sku === sku) {
      return linea;
    }
  }
  return null;
}

// Aplana los productos en una sola lista de variantes, cada una con el nombre y el
// precio de su producto. Los productos inactivos no se ofrecen, porque la API los rechaza
function armarVariantes(productos) {
  const lista = [];
  for (const producto of productos) {
    let susVariantes = producto.variantes;
    if (!susVariantes) {
      susVariantes = [];
    }
    if (producto.activo) {
      for (const variante of susVariantes) {
        lista.push({
          sku: variante.sku,
          nombre: producto.nombre,
          talla: variante.talla,
          color: variante.color,
          stock: variante.stock,
          precio: producto.precio.monto,
        });
      }
    }
  }
  return lista;
}

// Llena el select con las variantes. Las que están en 0 quedan deshabilitadas,
// igual que las que no tienen fila de inventario, porque vienen con stock 0
function renderVariantes() {
  if (variantes.length === 0) {
    $('selVariante').innerHTML = '<option value="">No hay prendas</option>';
    return;
  }
  let opciones = '<option value="">Elija una prenda</option>';
  for (const v of variantes) {
    let deshabilitada = '';
    if (v.stock < 1) {
      deshabilitada = ' disabled';
    }
    const etiqueta = `${v.nombre} · ${tallaColor(v)} (stock ${v.stock})`;
    opciones = opciones + `<option value="${escapar(v.sku)}"${deshabilitada}>${escapar(etiqueta)}</option>`;
  }
  $('selVariante').innerHTML = opciones;
}

// Suma las líneas y saca los montos, con el mismo cálculo que hace la API
function calcularTotales() {
  let subtotal = 0;
  for (const linea of lineas) {
    subtotal = subtotal + linea.cantidad * linea.precio;
  }
  const impuestos = Math.round(subtotal * 0.13);
  return { subtotal: subtotal, impuestos: impuestos, total: subtotal + impuestos };
}

// Escribe el subtotal, el IVA y el total del pedido que se está armando
function renderResumen() {
  const totales = calcularTotales();
  $('subtotal').textContent = colones(totales.subtotal);
  $('impuestos').textContent = colones(totales.impuestos);
  $('total').textContent = colones(totales.total);
}

// Dibuja la tabla con las líneas del pedido y actualiza el resumen
function renderLineas() {
  const tbody = $('tablaLineas');
  if (lineas.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" class="text-center text-muted">Agregue prendas al pedido</td></tr>';
  } else {
    let filas = '';
    for (const l of lineas) {
      filas = filas + `<tr>
        <td>${escapar(l.nombre)} ${escapar(tallaColor(l))}</td>
        <td>${escapar(l.sku)}</td>
        <td class="text-end">${escapar(l.cantidad)}</td>
        <td class="text-end">${escapar(colones(l.precio))}</td>
        <td class="text-end">${escapar(colones(l.cantidad * l.precio))}</td>
        <td class="text-end">
          <button class="btn btn-sm btn-outline-danger btn-quitar" data-sku="${escapar(l.sku)}"><i class="fa-solid fa-trash me-1" aria-hidden="true"></i>Quitar</button>
        </td></tr>`;
    }
    tbody.innerHTML = filas;
  }
  renderResumen();
}

// Arma el texto de las prendas de un pedido, como "2 × Camisa de lino (M/Blanco)"
function textoPrendas(pedido) {
  let susLineas = pedido.lineas;
  if (!susLineas) {
    susLineas = [];
  }
  const partes = [];
  for (const linea of susLineas) {
    partes.push(`${linea.cantidad} × ${linea.nombre} (${tallaColor(linea)})`);
  }
  return partes.join(', ');
}

// Dibuja la tabla con los pedidos ya guardados
function renderPedidos() {
  const tbody = $('tablaPedidos');
  if (pedidos.length === 0) {
    tbody.innerHTML = '<tr><td colspan="4" class="text-center text-muted">No hay pedidos</td></tr>';
    return;
  }
  let filas = '';
  for (const p of pedidos) {
    const fecha = new Date(p.creadoEn).toLocaleString('es-CR');
    filas = filas + `<tr>
      <td>${escapar(fecha)}</td>
      <td>${escapar(textoPrendas(p))}</td>
      <td class="text-end">${escapar(colones(p.total))}</td>
      <td><span class="badge text-bg-secondary">${escapar(p.estado)}</span></td>
      </tr>`;
  }
  tbody.innerHTML = filas;
}

// Trae los productos de la API y llena el select con sus variantes
async function cargarProductos() {
  const productos = await api.listarProductos();
  variantes = armarVariantes(productos);
  renderVariantes();
}

// Trae los pedidos de la API y dibuja su tabla
async function cargarPedidos() {
  pedidos = await api.listarPedidos();
  renderPedidos();
}

// Carga la pantalla completa: catálogo y pedidos
async function cargar() {
  // El pedido arranca vacío, así que la tabla de líneas se dibuja de una
  renderLineas();
  try {
    await cargarProductos();
    await cargarPedidos();
  } catch (err) {
    mostrarMensaje(`No se pudo cargar: ${err.message}`, 'danger');
  }
}

// Agrega al pedido la prenda y la cantidad del formulario. Si ese sku ya está en la
// tabla, le suma la cantidad, porque la API no acepta el mismo sku en dos líneas
function agregarLinea(e) {
  e.preventDefault();
  const sku = $('selVariante').value;
  if (!sku) {
    mostrarMensaje('Elija una prenda', 'warning');
    return;
  }
  const cantidad = Number($('cantidad').value);
  if (!Number.isInteger(cantidad) || cantidad < 1) {
    mostrarMensaje('La cantidad tiene que ser un número entero mayor o igual a 1', 'warning');
    return;
  }
  const variante = buscarVariante(sku);
  if (!variante) {
    return;
  }
  const linea = buscarLinea(sku);
  let yaPedido = 0;
  if (linea) {
    yaPedido = linea.cantidad;
  }
  // No se puede pedir más de lo que muestra el stock del select
  if (yaPedido + cantidad > variante.stock) {
    mostrarMensaje(`Solo hay ${variante.stock} unidades del SKU ${sku}`, 'warning');
    return;
  }
  if (linea) {
    linea.cantidad = linea.cantidad + cantidad;
  } else {
    lineas.push({
      sku: variante.sku,
      nombre: variante.nombre,
      talla: variante.talla,
      color: variante.color,
      cantidad: cantidad,
      precio: variante.precio,
    });
  }
  form.reset();
  $('cantidad').value = 1;
  renderLineas();
}

// Quita una línea del pedido
function quitarLinea(sku) {
  const quedan = [];
  for (const linea of lineas) {
    if (linea.sku !== sku) {
      quedan.push(linea);
    }
  }
  lineas = quedan;
  renderLineas();
}

// Vacía las líneas del pedido que se está armando
function vaciarLineas() {
  lineas = [];
  renderLineas();
}

// Manda el pedido a la API. Si sale bien, vacía las líneas y recarga la pantalla,
// para ver el stock ya descontado y el pedido nuevo en la tabla
async function confirmarPedido() {
  if (lineas.length === 0) {
    mostrarMensaje('El pedido necesita al menos un producto', 'warning');
    return;
  }
  // La API solo necesita el sku y la cantidad: el resto lo copia del producto
  const porEnviar = [];
  for (const linea of lineas) {
    porEnviar.push({ sku: linea.sku, cantidad: linea.cantidad });
  }
  try {
    const pedido = await api.crear({ lineas: porEnviar });
    mostrarMensaje(`Pedido creado por ${colones(pedido.total)}`);
    vaciarLineas();
    await cargarProductos();
    await cargarPedidos();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

// Responde al clic en los botones Quitar de la tabla de líneas
function alTocarLineas(e) {
  const btn = e.target.closest('button[data-sku]');
  if (!btn) {
    return;
  }
  if (btn.classList.contains('btn-quitar')) {
    quitarLinea(btn.dataset.sku);
  }
}

form.addEventListener('submit', agregarLinea);
$('btnConfirmar').addEventListener('click', confirmarPedido);
$('btnVaciar').addEventListener('click', vaciarLineas);
$('tablaLineas').addEventListener('click', alTocarLineas);
document.addEventListener('DOMContentLoaded', cargar);
