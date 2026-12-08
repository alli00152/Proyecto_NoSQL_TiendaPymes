// utils/clienteDe.js
// Devuelve el perfil de cliente del usuario que inicio sesion.
// Solo los usuarios con rol "cliente" tienen perfil (nombre, direcciones, telefonos).
const Cliente = require('../models/Cliente');
const errorDeNegocio = require('./errores');

async function clienteDe(usuario) {
    const cliente = await Cliente.findOne({ usuarioId: usuario.id });
    if (!cliente) {
        throw errorDeNegocio(403, 'Esta acción es para clientes: su usuario no tiene perfil de cliente');
    }
    return cliente;
}

module.exports = clienteDe;
