// cupones.js - el personal crea cupones y los activa o desactiva.
const API_URL = 'http://localhost:3000/api';

let cupones = [];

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

function render() {
  if (cupones.length === 0) {
    $('tablaCupones').innerHTML = '<tr><td colspan="6" class="text-center text-muted">No hay cupones</td></tr>';
    return;
  }
  let filas = '';
  for (const c of cupones) {
    const descuento = c.tipo === 'PORCENTAJE' ? `${c.valor}%` : colones(c.valor);
    const usos = c.usosMaximos ? `${c.usosActuales || 0} / ${c.usosMaximos}` : `${c.usosActuales || 0}`;
    filas += `<tr>
      <td><strong>${escapar(c.codigo)}</strong></td>
      <td>${escapar(descuento)}</td>
      <td>${c.montoMinimo ? colones(c.montoMinimo) : '—'}</td>
      <td>${escapar(usos)}</td>
      <td>${escapar(new Date(c.vigenteHasta).toLocaleDateString('es-CR'))}</td>
      <td><div class="form-check form-switch"><input class="form-check-input" type="checkbox" data-activo="${escapar(c._id)}" ${c.activo ? 'checked' : ''} aria-label="Activo" /></div></td>
    </tr>`;
  }
  $('tablaCupones').innerHTML = filas;
}

async function cargar() {
  try {
    cupones = await pedir(`${API_URL}/cupones`);
    render();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

$('formCupon').addEventListener('submit', async (e) => {
  e.preventDefault();
  const cuerpo = {
    codigo: $('codigo').value,
    tipo: $('tipo').value,
    valor: $('valor').value,
    vigenteHasta: $('vigenteHasta').value,
  };
  if ($('montoMinimo').value) cuerpo.montoMinimo = $('montoMinimo').value;
  if ($('usosMaximos').value) cuerpo.usosMaximos = $('usosMaximos').value;
  try {
    await pedir(`${API_URL}/cupones`, jsonOpts('POST', cuerpo));
    $('formCupon').reset();
    mostrarMensaje('Cupón creado');
    await cargar();
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
});

$('tablaCupones').addEventListener('change', async (e) => {
  const campo = e.target.closest('[data-activo]');
  if (!campo) return;
  try {
    await pedir(`${API_URL}/cupones/${campo.dataset.activo}`, jsonOpts('PUT', { activo: campo.checked }));
    mostrarMensaje(campo.checked ? 'Cupón activado' : 'Cupón desactivado');
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
  await cargar();
});

document.addEventListener('DOMContentLoaded', cargar);
