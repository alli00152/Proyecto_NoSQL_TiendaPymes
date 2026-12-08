// login.js - ingresar y crear cuenta. Usa window.TiendaAuth (auth.js) para guardar la sesion.
const API_URL = 'http://localhost:3000/api';

function $(id) {
  return document.getElementById(id);
}

function escapar(texto) {
  return String(texto)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function mostrarMensaje(texto, tipo = 'success') {
  $('mensaje').innerHTML = `<div class="alert alert-${tipo}" role="alert">${escapar(texto)}</div>`;
}

// Manda un JSON a la API y devuelve la respuesta ya leida. Lanza Error con el mensaje de la API
async function enviar(ruta, cuerpo) {
  const res = await fetch(`${API_URL}${ruta}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });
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

// A donde ir despues de entrar: la pagina que pidio el usuario, o segun su rol
function destino(usuario) {
  const volver = new URLSearchParams(location.search).get('volver');
  if (volver && /^[a-z0-9_-]+\.html$/i.test(volver)) {
    return volver;
  }
  // El personal (admin y vendedor) entra a la administracion de productos
  if (window.TiendaAuth.tiene('productos:crear')) {
    return 'index.html';
  }
  if (window.TiendaAuth.tiene('reportes:leer')) {
    return 'reportes.html';
  }
  return 'tienda.html';
}

async function ingresar(e) {
  e.preventDefault();
  try {
    const sesion = await enviar('/auth/login', {
      correo: $('loginCorreo').value,
      password: $('loginPassword').value,
    });
    window.TiendaAuth.iniciar(sesion);
    location.href = destino(sesion.usuario);
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

async function crearCuenta(e) {
  e.preventDefault();
  const datos = {
    nombre: $('regNombre').value,
    apellidos: $('regApellidos').value,
    correo: $('regCorreo').value,
    password: $('regPassword').value,
    telefono: $('regTelefono').value,
    provincia: $('regProvincia').value,
    canton: $('regCanton').value,
    distrito: $('regDistrito').value,
    detalle: $('regDetalle').value,
  };
  try {
    await enviar('/auth/registro', datos);
    // Despues de crear la cuenta se entra directamente
    const sesion = await enviar('/auth/login', { correo: datos.correo, password: datos.password });
    window.TiendaAuth.iniciar(sesion);
    location.href = 'tienda.html';
  } catch (err) {
    mostrarMensaje(err.message, 'danger');
  }
}

$('tabLogin').addEventListener('submit', ingresar);
$('tabRegistro').addEventListener('submit', crearCuenta);
