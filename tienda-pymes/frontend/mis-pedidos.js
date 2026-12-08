// mis-pedidos.js - el cliente ve sus pedidos, los paga, los cancela y reseña lo que recibio.
const API_URL = 'http://localhost:3000/api';

let pedidos = [];
let pedidoPagando = null;
let resenaDe = null; // { productoId, nombre }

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

const COLORES = {
  CREADO: 'secondary', PAGADO: 'info', ENVIADO: 'primary', ENTREGADO: 'success', CANCELADO: 'danger',
};

function renderPedidos() {
  if (pedidos.length === 0) {
    $('listaPedidos').innerHTML = '<p class="text-muted">Todavía no tiene pedidos. <a href="tienda.html">Ir a la tienda</a></p>';
    return;
  }
  let html = '';
  for (const p of pedidos) {
    let prendas = '';
    for (const l of p.lineas) {
      let resenar = '';
      if (p.estado === 'ENTREGADO') {
        resenar = ` <button class="btn btn-link btn-sm p-0" data-resenar="${escapar(l.productoId)}" data-nombre="${escapar(l.nombre)}">Reseñar</button>`;
      }
      prendas += `<li>${l.cantidad} × ${escapar(l.nombre)} (${escapar(l.talla)}/${escapar(l.color)})${resenar}</li>`;
    }
    const pagos = (p.pagos || []).map((x) => `${escapar(x.metodo)}: ${escapar(x.resultado)}`).join(' · ');
    const envio = (p.envios && p.envios[0])
      ? `Envío ${escapar(p.envios[0].transportista)} (guía ${escapar(p.envios[0].guia)}): ${escapar(p.envios[0].estado)}`
      : '';
    let acciones = '';
    const pendiente = (p.pagos || []).some((x) => x.resultado === 'PENDIENTE');
    if (p.estado === 'CREADO') {
      if (!pendiente) {
        acciones += `<button class="btn btn-success btn-sm me-1" data-pagar="${escapar(p._id)}">Pagar</button>`;
      } else {
        acciones += '<span class="small text-muted me-2">Pago pendiente de confirmación</span>';
      }
      acciones += `<button class="btn btn-outline-danger btn-sm" data-cancelar="${escapar(p._id)}">Cancelar</button>`;
    }
    let desc = '';
    if (p.descuento) {
      desc = ` · descuento ${colones(p.descuento)}`;
    }
    html += `<div class="card shadow-sm mb-3"><div class="card-body">
      <div class="d-flex justify-content-between flex-wrap gap-2">
        <div><strong>${escapar(new Date(p.creadoEn).toLocaleString('es-CR'))}</strong>
          <span class="badge text-bg-${COLORES[p.estado] || 'secondary'} ms-2">${escapar(p.estado)}</span></div>
        <div class="fw-bold">${colones(p.total)}<span class="small text-muted fw-normal">${desc}</span></div>
      </div>
      <ul class="small my-2">${prendas}</ul>
      <div class="small text-muted">${pagos}${pagos && envio ? ' · ' : ''}${envio}</div>
      <div class="mt-2">${acciones}</div>
    </div></div>`;
  }
  $('listaPedidos').innerHTML = html;
}

function renderNotificaciones(lista) {
  if (lista.length === 0) {
    $('listaNotificaciones').innerHTML = '<li class="list-group-item text-muted">Sin notificaciones</li>';
    return;
  }
  let html = '';
  for (const n of lista) {
    html += `<li class="list-group-item"><strong>${escapar(n.asunto)}</strong><br><span class="small text-muted">${escapar(n.mensaje)}</span></li>`;
  }
  $('listaNotificaciones').innerHTML = html;
}

async function cargar() {
  try {
    pedidos = await pedir(`${API_URL}/pedidos`);
    renderPedidos();
    renderNotificaciones(await pedir(`${API_URL}/notificaciones`));
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

function abrirModal(id) {
  return bootstrap.Modal.getOrCreateInstance($(id));
}

function actualizarCampoTarjeta() {
  $('campoTarjeta').style.display = $('metodoPago').value === 'TARJETA' ? '' : 'none';
}

async function pagar() {
  const metodo = $('metodoPago').value;
  const cuerpo = { pedidoId: pedidoPagando._id, metodo: metodo };
  if (metodo === 'TARJETA') cuerpo.numeroTarjeta = $('numeroTarjeta').value;
  try {
    const pago = await pedir(`${API_URL}/pagos`, jsonOpts('POST', cuerpo));
    abrirModal('modalPago').hide();
    $('numeroTarjeta').value = '';
    if (pago.resultado === 'APROBADO') mostrarMensaje('Pago aprobado. ¡Gracias por su compra!');
    else if (pago.resultado === 'PENDIENTE') mostrarMensaje('Recibimos su solicitud. El pago se confirmará al recibir el dinero.', 'info');
    else mostrarMensaje('El pago fue rechazado. Puede intentar con otro método.', 'warning');
    await cargar();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

async function cancelar(id) {
  if (!confirm('¿Cancelar este pedido?')) return;
  try {
    await pedir(`${API_URL}/pedidos/${id}/cancelar`, { method: 'PUT' });
    mostrarMensaje('Pedido cancelado');
    await cargar();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

async function enviarResena() {
  try {
    await pedir(`${API_URL}/resenas`, jsonOpts('POST', {
      productoId: resenaDe.productoId,
      calificacion: Number($('calificacion').value),
      comentario: $('comentario').value,
    }));
    abrirModal('modalResena').hide();
    $('comentario').value = '';
    mostrarMensaje('¡Gracias por su reseña!');
  } catch (err) {
    abrirModal('modalResena').hide();
    mostrarMensaje(err.message, 'danger');
  }
}

$('listaPedidos').addEventListener('click', (e) => {
  const pagarBtn = e.target.closest('[data-pagar]');
  const cancelarBtn = e.target.closest('[data-cancelar]');
  const resenarBtn = e.target.closest('[data-resenar]');
  if (pagarBtn) {
    pedidoPagando = pedidos.find((p) => p._id === pagarBtn.dataset.pagar);
    $('montoPago').textContent = `Total a pagar: ${colones(pedidoPagando.total)}`;
    actualizarCampoTarjeta();
    abrirModal('modalPago').show();
  } else if (cancelarBtn) {
    cancelar(cancelarBtn.dataset.cancelar);
  } else if (resenarBtn) {
    resenaDe = { productoId: resenarBtn.dataset.resenar, nombre: resenarBtn.dataset.nombre };
    $('tituloResena').textContent = `Reseñar: ${resenaDe.nombre}`;
    abrirModal('modalResena').show();
  }
});
$('metodoPago').addEventListener('change', actualizarCampoTarjeta);
$('btnPagar').addEventListener('click', pagar);
$('btnEnviarResena').addEventListener('click', enviarResena);
document.addEventListener('DOMContentLoaded', cargar);
