// middleware/auth.js
// Autenticacion con JWT y control de acceso por permisos de rol.
//
// El token lo firma el login y viaja en el encabezado:  Authorization: Bearer <token>
// Adentro lleva el id del usuario, su rol y los permisos del rol, asi que revisar un
// permiso no necesita consultar la base en cada peticion.
const jwt = require('jsonwebtoken');

const SECRETO_POR_DEFECTO = 'secreto-de-desarrollo-cambiar-en-el-env';
let avisoMostrado = false;

// Lee el secreto del .env en cada uso (asi no importa en que orden se cargue dotenv)
function secreto() {
    if (process.env.JWT_SECRET) {
        return process.env.JWT_SECRET;
    }
    if (!avisoMostrado) {
        console.warn('AVISO: falta JWT_SECRET en el .env; se usa un secreto de desarrollo.');
        avisoMostrado = true;
    }
    return SECRETO_POR_DEFECTO;
}

// Crea el token de un usuario que ya inicio sesion
function firmarToken(usuario) {
    const datos = {
        id: String(usuario.id),
        correo: usuario.correo,
        rol: usuario.rol,
        permisos: usuario.permisos,
    };
    let expira = '8h';
    if (process.env.JWT_EXPIRA) {
        expira = process.env.JWT_EXPIRA;
    }
    return jwt.sign(datos, secreto(), { expiresIn: expira });
}

// Dice si una lista de permisos permite una accion.
//   "*"           permite todo
//   "productos:*" permite cualquier accion de productos (productos:escribir, ...)
//   "pedidos:leer" permite solo esa accion
function tienePermiso(permisos, nombre) {
    if (!Array.isArray(permisos)) {
        return false;
    }
    if (permisos.includes('*') || permisos.includes(nombre)) {
        return true;
    }
    const recurso = String(nombre).split(':')[0];
    return permisos.includes(`${recurso}:*`);
}

// Exige un token valido. Deja los datos del usuario en req.usuario
function autenticar(req, res, next) {
    const encabezado = req.headers.authorization;
    if (!encabezado || !encabezado.startsWith('Bearer ')) {
        return res.status(401).json({ error: 'Debe iniciar sesión' });
    }
    const token = encabezado.slice(7);
    try {
        const datos = jwt.verify(token, secreto());
        req.usuario = {
            id: datos.id,
            correo: datos.correo,
            rol: datos.rol,
            permisos: datos.permisos,
        };
        next();
    } catch (err) {
        if (err.name === 'TokenExpiredError') {
            return res.status(401).json({ error: 'La sesión expiró, inicie sesión de nuevo' });
        }
        return res.status(401).json({ error: 'Sesión inválida' });
    }
}

// Exige que el usuario tenga al menos uno de los permisos. Va despues de autenticar
function permiso(...nombres) {
    return function (req, res, next) {
        if (!req.usuario) {
            return res.status(401).json({ error: 'Debe iniciar sesión' });
        }
        for (const nombre of nombres) {
            if (tienePermiso(req.usuario.permisos, nombre)) {
                return next();
            }
        }
        return res.status(403).json({ error: 'No tiene permiso para esta acción' });
    };
}

module.exports = { firmarToken, tienePermiso, autenticar, permiso };
