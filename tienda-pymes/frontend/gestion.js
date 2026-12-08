// gestion.js - el personal confirma pagos, crea envios y avanza su estado.
const API_URL = 'http://localhost:3000/api';

let pedidos = [];
let pedidoEnvio = null;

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

// A que estado puede pasar un envio desde cada estado
const SIGUIENTES = { PREPARANDO: ['EN_RUTA'], EN_RUTA: ['ENTREGADO', 'DEVUELTO'], ENTREGADO: [], DEVUELTO: [] };
const ETIQUETAS = { EN_RUTA: 'Marcar en ruta', ENTREGADO: 'Marcar entregado', DEVUELTO: 'Marcar devuelto' };

function acciones(p) {
  let html = '';
  const pendiente = (p.pagos || []).find((x) => x.resultado === 'PENDIENTE');
  if (pendiente && window.TiendaAuth.tiene('pagos:confirmar')) {
    html += `<button class="btn btn-sm btn-success me-1 mb-1" data-confirmar="${escapar(pendiente._id)}">Confirmar pago</button>`;
  }
  const envio = (p.envios || [])[0];
  if (p.estado === 'PAGADO' && !envio && window.TiendaAuth.tiene('envios:gestionar')) {
    html += `<button class="btn btn-sm btn-primary me-1 mb-1" data-envio="${escapar(p._id)}">Crear envío</button>`;
  }
  if (envio && window.TiendaAuth.tiene('envios:gestionar')) {
    for (const siguiente of SIGUIENTES[envio.estado] || []) {
      html += `<button class="btn btn-sm btn-outline-primary me-1 mb-1" data-estado="${escapar(envio._id)}" data-nuevo="${siguiente}">${ETIQUETAS[siguiente]}</button>`;
    }
  }
  if (p.estado === 'CREADO' && window.TiendaAuth.tiene('pedidos:actualizar')) {
    html += `<button class="btn btn-sm btn-outline-danger mb-1" data-cancelar="${escapar(p._id)}">Cancelar</button>`;
  }
  return html;
}

function render() {
  if (pedidos.length === 0) {
    $('tablaGestion').innerHTML = '<tr><td colspan="7" class="text-center text-muted">No hay pedidos</td></tr>';
    return;
  }
  let filas = '';
  for (const p of pedidos) {
    const pagos = (p.pagos || []).map((x) => `${escapar(x.metodo)} ${escapar(x.resultado)}`).join('<br>') || '—';
    const envio = (p.envios || [])[0];
    const textoEnvio = envio ? `${escapar(envio.transportista)}<br>${escapar(envio.estado)}` : '—';
    filas += `<tr>
      <td>${escapar(new Date(p.creadoEn).toLocaleString('es-CR'))}</td>
      <td>${escapar(p.clienteNombre)}</td>
      <td class="text-end">${colones(p.total)}</td>
      <td><span class="badge text-bg-secondary">${escapar(p.estado)}</span></td>
      <td class="small">${pagos}</td>
      <td class="small">${textoEnvio}</td>
      <td>${acciones(p)}</td></tr>`;
  }
  $('tablaGestion').innerHTML = filas;
}

async function cargar() {
  try {
    pedidos = await pedir(`${API_URL}/pedidos`);
    render();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

async function ejecutar(accion, textoOk) {
  try {
    await accion();
    mostrarMensaje(textoOk);
    await cargar();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

$('tablaGestion').addEventListener('click', (e) => {
  const confirmar = e.target.closest('[data-confirmar]');
  const envio = e.target.closest('[data-envio]');
  const estado = e.target.closest('[data-estado]');
  const cancelar = e.target.closest('[data-cancelar]');
  if (confirmar) {
    ejecutar(() => pedir(`${API_URL}/pagos/${confirmar.dataset.confirmar}/confirmar`, { method: 'PUT' }), 'Pago confirmado');
  } else if (envio) {
    pedidoEnvio = envio.dataset.envio;
    bootstrap.Modal.getOrCreateInstance($('modalEnvio')).show();
  } else if (estado) {
    ejecutar(
      () => pedir(`${API_URL}/envios/${estado.dataset.estado}/estado`, jsonOpts('PUT', { estado: estado.dataset.nuevo })),
      'Envío actualizado'
    );
  } else if (cancelar && confirm('¿Cancelar este pedido?')) {
    ejecutar(() => pedir(`${API_URL}/pedidos/${cancelar.dataset.cancelar}/cancelar`, { method: 'PUT' }), 'Pedido cancelado');
  }
});

$('btnCrearEnvio').addEventListener('click', async () => {
  const cuerpo = { pedidoId: pedidoEnvio, transportista: $('transportista').value, guia: $('guia').value };
  try {
    await pedir(`${API_URL}/envios`, jsonOpts('POST', cuerpo));
    bootstrap.Modal.getOrCreateInstance($('modalEnvio')).hide();
    $('transportista').value = '';
    $('guia').value = '';
    mostrarMensaje('Envío creado');
    await cargar();
  } catch (err) {
    bootstrap.Modal.getOrCreateInstance($('modalEnvio')).hide();
    mostrarMensaje(err.message, 'danger');
  }
});

document.addEventListener('DOMContentLoaded', cargar);
