// utils/auditoria.js
// Anota en la coleccion "auditoria" las acciones sensibles: quien, que, sobre que y desde donde.
// Si anotar falla, solo se avisa en la consola: la accion del usuario no se debe romper por la bitacora.
const Auditoria = require('../models/Auditoria');

// datos: { usuarioId, ip, operacion, entidad, entidadId, detalle }
async function auditar(datos) {
    try {
        if (!datos.usuarioId) {
            return;
        }
        const doc = {
            usuarioId: datos.usuarioId,
            operacion: datos.operacion,
            entidad: datos.entidad,
            detalle: datos.detalle,
            ip: datos.ip,
            fecha: new Date(),
        };
        if (datos.entidadId) {
            doc.entidadId = datos.entidadId;
        }
        await Auditoria.create(doc);
    } catch (err) {
        console.error('No se pudo registrar la auditoría:', err.message);
    }
}

module.exports = auditar;
