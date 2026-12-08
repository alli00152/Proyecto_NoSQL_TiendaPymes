// controllers/resenaController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const ResenaService = require('../services/resenaService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class ResenaController {
    async listarPorProducto(req, res) {
        try {
            res.json(await ResenaService.listarPorProducto(req.params.productoId));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async crear(req, res) {
        try {
            const resena = await ResenaService.crear(req.body, req.usuario);
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CREAR_RESENA',
                entidad: 'resenas',
                entidadId: resena._id,
                detalle: { productoId: resena.productoId, calificacion: resena.calificacion },
            });
            res.status(201).json(resena);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new ResenaController();
