// auditoria.js - muestra la bitacora de acciones (solo para quien tiene auditoria:leer).
const API_URL = 'http://localhost:3000/api';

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

async function cargar() {
  try {
    const res = await fetch(`${API_URL}/auditoria?limite=100`);
    const datos = await res.json();
    if (!res.ok) {
      throw new Error(datos.error || `Error ${res.status}`);
    }
    if (datos.length === 0) {
      $('tablaAuditoria').innerHTML = '<tr><td colspan="5" class="text-center text-muted">Sin registros</td></tr>';
      return;
    }
    let filas = '';
    for (const a of datos) {
      filas += `<tr>
        <td>${escapar(new Date(a.fecha).toLocaleString('es-CR'))}</td>
        <td>${escapar(a.usuarioCorreo || a.usuarioId)}</td>
        <td><span class="badge text-bg-secondary">${escapar(a.operacion)}</span></td>
        <td>${escapar(a.entidad)}</td>
        <td class="small text-muted">${escapar(a.ip || '')}</td></tr>`;
    }
    $('tablaAuditoria').innerHTML = filas;
  } catch (err) {
    $('mensaje').innerHTML = `<div class="alert alert-danger" role="alert">${escapar(err.message)}</div>`;
  }
}

document.addEventListener('DOMContentLoaded', cargar);
