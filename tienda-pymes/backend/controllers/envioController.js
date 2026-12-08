// controllers/envioController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const mongoose = require('mongoose');
const EnvioService = require('../services/envioService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class EnvioController {
    async listar(req, res) {
        try {
            res.json(await EnvioService.listar(req.usuario));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async crear(req, res) {
        try {
            const envio = await EnvioService.crear(req.body);
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CREAR_ENVIO',
                entidad: 'envios',
                entidadId: envio._id,
                detalle: { pedidoId: envio.pedidoId, transportista: envio.transportista },
            });
            res.status(201).json(envio);
        } catch (err) {
            manejarError(res, err);
        }
    }

    async cambiarEstado(req, res) {
        try {
            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({ error: 'ID inválido' });
            }
            const envio = await EnvioService.cambiarEstado(req.params.id, req.body.estado);
            if (!envio) {
                return res.status(404).json({ error: 'Envío no encontrado' });
            }
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CAMBIAR_ESTADO_ENVIO',
                entidad: 'envios',
                entidadId: envio._id,
                detalle: { estado: envio.estado },
            });
            res.json(envio);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new EnvioController();
