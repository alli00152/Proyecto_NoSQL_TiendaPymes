// services/authService.js
// Capa de servicio: registro e inicio de sesion. No conoce req ni res.
const bcrypt = require('bcryptjs');
const Usuario = require('../models/Usuario');
const Rol = require('../models/Rol');
const Cliente = require('../models/Cliente');
const errorDeNegocio = require('../utils/errores');
const { firmarToken } = require('../middleware/auth');

const PATRON_CORREO = /^.+@.+\..+$/;
const LARGO_MINIMO_CLAVE = 8;

// Devuelve un texto sin espacios en los extremos. Si no es texto, devuelve ''
function limpiar(valor) {
    if (typeof valor !== 'string') {
        return '';
    }
    return valor.trim();
}

class AuthService {
    // Crea una cuenta de cliente: el usuario (acceso) y su perfil (nombre y direccion)
    async registrar(data) {
        const correo = limpiar(data.correo).toLowerCase();
        const nombre = limpiar(data.nombre);
        const apellidos = limpiar(data.apellidos);
        const clave = data.password;

        if (!PATRON_CORREO.test(correo)) {
            throw errorDeNegocio(400, 'El correo no es válido');
        }
        if (typeof clave !== 'string' || clave.length < LARGO_MINIMO_CLAVE) {
            throw errorDeNegocio(400, `La contraseña debe tener al menos ${LARGO_MINIMO_CLAVE} caracteres`);
        }
        if (nombre === '' || apellidos === '') {
            throw errorDeNegocio(400, 'El nombre y los apellidos son obligatorios');
        }
        const direccion = {
            alias: 'Casa',
            provincia: limpiar(data.provincia),
            canton: limpiar(data.canton),
            distrito: limpiar(data.distrito),
            detalle: limpiar(data.detalle),
            predeterminada: true,
        };
        if (direccion.provincia === '' || direccion.canton === '' || direccion.distrito === '') {
            throw errorDeNegocio(400, 'La provincia, el cantón y el distrito son obligatorios');
        }

        const existe = await Usuario.exists({ correo: correo });
        if (existe) {
            throw errorDeNegocio(409, 'Ya existe una cuenta con ese correo');
        }
        const rol = await Rol.findOne({ nombre: 'cliente' });
        if (!rol) {
            throw errorDeNegocio(500, 'No existe el rol cliente en la base de datos');
        }

        const passwordHash = await bcrypt.hash(clave, 10);
        const usuario = await Usuario.create({
            correo: correo,
            passwordHash: passwordHash,
            rolId: rol._id,
            estado: 'ACTIVO',
        });

        // Si el perfil falla, se borra el usuario para no dejar una cuenta sin perfil
        const telefono = limpiar(data.telefono);
        const perfil = {
            usuarioId: usuario._id,
            nombre: nombre,
            apellidos: apellidos,
            direcciones: [direccion],
        };
        if (telefono !== '') {
            perfil.telefonos = [{ tipo: 'móvil', numero: telefono }];
        }
        try {
            await Cliente.create(perfil);
        } catch (err) {
            await Usuario.deleteOne({ _id: usuario._id });
            throw err;
        }
        return { id: usuario._id, correo: usuario.correo };
    }

    // Revisa correo y contraseña. Si estan bien, devuelve el token y los datos del usuario
    async iniciarSesion(data) {
        const correo = limpiar(data.correo).toLowerCase();
        const clave = data.password;
        if (correo === '' || typeof clave !== 'string' || clave === '') {
            throw errorDeNegocio(400, 'Escriba el correo y la contraseña');
        }

        // Mismo mensaje si el correo no existe o la clave falla, para no dar pistas
        const usuario = await Usuario.findOne({ correo: correo });
        if (!usuario) {
            throw errorDeNegocio(401, 'Correo o contraseña incorrectos');
        }
        const coincide = await bcrypt.compare(clave, usuario.passwordHash);
        if (!coincide) {
            throw errorDeNegocio(401, 'Correo o contraseña incorrectos');
        }
        if (usuario.estado !== 'ACTIVO') {
            throw errorDeNegocio(403, 'La cuenta no está activa');
        }

        const rol = await Rol.findById(usuario.rolId);
        if (!rol) {
            throw errorDeNegocio(500, 'El rol del usuario no existe');
        }
        const cliente = await Cliente.findOne({ usuarioId: usuario._id });
        let nombre = usuario.correo;
        if (cliente) {
            nombre = `${cliente.nombre} ${cliente.apellidos}`;
        }

        const datos = {
            id: usuario._id,
            correo: usuario.correo,
            nombre: nombre,
            rol: rol.nombre,
            permisos: rol.permisos,
        };
        return { token: firmarToken(datos), usuario: { ...datos, id: String(usuario._id) } };
    }
}

module.exports = new AuthService();
