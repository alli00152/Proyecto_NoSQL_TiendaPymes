// utils/notificar.js
// Registra una notificacion para un usuario en la coleccion "notificaciones".
//
// El envio real del correo no esta conectado: aqui se simula. La notificacion queda
// guardada como ENVIADA y se escribe en la consola. Para enviar de verdad, en esta
// funcion se llamaria al servicio de correo (por ejemplo con nodemailer).
const Notificacion = require('../models/Notificacion');
const Cliente = require('../models/Cliente');

// Devuelve el id del usuario dueño de un cliente, o null si no existe
async function usuarioDeCliente(clienteId) {
    const cliente = await Cliente.findById(clienteId);
    if (!cliente) {
        return null;
    }
    return cliente.usuarioId;
}

// datos: { usuarioId, asunto, mensaje, pedidoId }. session es opcional: si viene, la
// notificacion se guarda dentro de esa transaccion
async function notificar(datos, session) {
    if (!datos.usuarioId) {
        return null;
    }
    const doc = {
        usuarioId: datos.usuarioId,
        canal: 'CORREO',
        asunto: datos.asunto,
        mensaje: datos.mensaje,
        estado: 'ENVIADA',
        enviadaEn: new Date(),
    };
    if (datos.pedidoId) {
        doc.pedidoId = datos.pedidoId;
    }
    console.log(`[correo simulado] ${datos.asunto}`);
    const opciones = {};
    if (session) {
        opciones.session = session;
    }
    const creadas = await Notificacion.create([doc], opciones);
    return creadas[0];
}

module.exports = { notificar, usuarioDeCliente };
