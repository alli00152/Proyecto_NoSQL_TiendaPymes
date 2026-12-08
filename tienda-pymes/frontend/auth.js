// auth.js - sesion compartida por todas las paginas.
// Va dentro de una funcion que se ejecuta sola (IIFE) para no chocar con las variables
// globales de cada pagina (API_URL, $, escapar, pedir...). Solo expone window.TiendaAuth.
//
// Que hace:
//   1. Guarda el token y los datos del usuario en localStorage.
//   2. Agrega "Authorization: Bearer <token>" a cada fetch dirigido a la API.
//   3. Si la API responde 401 (sesion vencida), manda al login.
//   4. Arma el menu segun los permisos del rol.
//   5. Si el <body> trae data-requiere="permiso1,permiso2", solo deja entrar a quien tenga uno.
(function () {
  const API = 'http://localhost:3000/api';
  const CLAVE = 'tienda_sesion';
  let enMemoria = null;

  function leer() {
    try {
      const texto = localStorage.getItem(CLAVE);
      if (texto) {
        return JSON.parse(texto);
      }
    } catch (err) {
      // localStorage no disponible: se usa la memoria
    }
    return enMemoria;
  }

  function guardar(sesion) {
    enMemoria = sesion;
    try {
      if (sesion) {
        localStorage.setItem(CLAVE, JSON.stringify(sesion));
      } else {
        localStorage.removeItem(CLAVE);
      }
    } catch (err) {
      // se queda en memoria
    }
  }

  // Misma regla que el backend: "*" todo, nombre exacto, o "recurso:*"
  function tienePermiso(permisos, nombre) {
    if (!permisos) {
      return false;
    }
    for (const p of permisos) {
      if (p === '*' || p === nombre) {
        return true;
      }
      if (p.endsWith(':*') && nombre.startsWith(p.slice(0, -1))) {
        return true;
      }
    }
    return false;
  }

  function usuario() {
    const sesion = leer();
    if (sesion) {
      return sesion.usuario;
    }
    return null;
  }

  // Cuenta de cliente: el rol se llama "cliente". El admin (permiso "*") no cuenta
  function esCliente() {
    const u = usuario();
    return !!u && u.rol === 'cliente';
  }

  function tiene(nombre) {
    const u = usuario();
    if (!u) {
      return false;
    }
    return tienePermiso(u.permisos, nombre);
  }

  function irAlLogin() {
    const actual = location.pathname.split('/').pop() || 'index.html';
    location.replace('login.html?volver=' + encodeURIComponent(actual));
  }

  function salir() {
    guardar(null);
    location.href = 'tienda.html';
  }

  // ---------- fetch con token ----------
  const fetchOriginal = window.fetch.bind(window);
  window.fetch = async function (entrada, opciones) {
    let url = '';
    if (typeof entrada === 'string') {
      url = entrada;
    } else if (entrada && entrada.url) {
      url = entrada.url;
    }
    if (url.indexOf(API) !== 0) {
      return fetchOriginal(entrada, opciones);
    }
    const sesion = leer();
    const config = Object.assign({}, opciones);
    const cabeceras = new Headers(config.headers || {});
    if (sesion && sesion.token) {
      cabeceras.set('Authorization', 'Bearer ' + sesion.token);
    }
    config.headers = cabeceras;
    const res = await fetchOriginal(entrada, config);
    // 401 con una sesion guardada = token vencido o invalido. En el login no se redirige
    if (res.status === 401 && sesion && url.indexOf('/auth/login') === -1) {
      guardar(null);
      irAlLogin();
    }
    return res;
  };

  // ---------- menu ----------
  const ENLACES = [
    { href: 'tienda.html', icono: 'fa-bag-shopping', texto: 'Tienda', permiso: null },
    { href: 'mis-pedidos.html', icono: 'fa-box', texto: 'Mis pedidos', permiso: 'pedidos:leer_propios', soloCliente: true },
    { href: 'index.html', icono: 'fa-shirt', texto: 'Productos', permiso: 'productos:crear' },
    { href: 'categorias.html', icono: 'fa-tags', texto: 'Categorías', permiso: 'categorias:gestionar' },
    { href: 'gestion.html', icono: 'fa-truck-fast', texto: 'Gestión', permiso: 'pedidos:leer' },
    { href: 'cupones.html', icono: 'fa-ticket', texto: 'Cupones', permiso: 'cupones:gestionar' },
    { href: 'reportes.html', icono: 'fa-chart-column', texto: 'Reportes', permiso: 'reportes:leer' },
    { href: 'auditoria.html', icono: 'fa-clipboard-list', texto: 'Auditoría', permiso: 'auditoria:leer' },
  ];

  function escaparHtml(texto) {
    return String(texto)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function armarMenu() {
    const lista = document.querySelector('.navbar-nav');
    if (!lista) {
      return;
    }
    const pagina = location.pathname.split('/').pop() || 'index.html';
    let html = '';
    for (const e of ENLACES) {
      if (e.permiso !== null && !tiene(e.permiso)) {
        continue;
      }
      // El carrito y los pedidos propios son solo para cuentas de cliente, aunque el admin tenga permiso total
      if (e.soloCliente && !esCliente()) {
        continue;
      }
      let activo = '';
      if (e.href === pagina) {
        activo = ' active" aria-current="page';
      }
      html += `<li class="nav-item"><a class="nav-link${activo}" href="${e.href}">` +
        `<i class="fa-solid ${e.icono} me-1" aria-hidden="true"></i>${e.texto}</a></li>`;
    }
    const u = usuario();
    if (u) {
      html += `<li class="nav-item"><span class="navbar-text px-2 small">${escaparHtml(u.correo)} (${escaparHtml(u.rol)})</span></li>` +
        '<li class="nav-item"><a class="nav-link" href="#" id="btnSalir"><i class="fa-solid fa-right-from-bracket me-1" aria-hidden="true"></i>Salir</a></li>';
    } else {
      html += '<li class="nav-item"><a class="nav-link" href="login.html"><i class="fa-solid fa-right-to-bracket me-1" aria-hidden="true"></i>Ingresar</a></li>';
    }
    lista.innerHTML = html;
    const salirBtn = document.getElementById('btnSalir');
    if (salirBtn) {
      salirBtn.addEventListener('click', function (e) {
        e.preventDefault();
        salir();
      });
    }
  }

  // ---------- guardia de pagina ----------
  function revisarAcceso() {
    const requiere = document.body ? document.body.getAttribute('data-requiere') : null;
    if (!requiere) {
      return true;
    }
    if (!usuario()) {
      irAlLogin();
      return false;
    }
    // data-rol="cliente": la pagina es solo para cuentas de cliente
    const rolPedido = document.body.getAttribute('data-rol');
    if (rolPedido && usuario().rol !== rolPedido) {
      location.replace('tienda.html');
      return false;
    }
    const lista = requiere.split(',');
    for (const permiso of lista) {
      if (tiene(permiso.trim())) {
        return true;
      }
    }
    location.replace('tienda.html');
    return false;
  }

  window.TiendaAuth = {
    API: API,
    usuario: usuario,
    tiene: tiene,
    esCliente: esCliente,
    token: function () {
      const s = leer();
      if (s) {
        return s.token;
      }
      return null;
    },
    iniciar: guardar,
    salir: salir,
  };

  revisarAcceso();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', armarMenu);
  } else {
    armarMenu();
  }
})();
