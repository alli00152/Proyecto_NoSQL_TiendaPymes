// controllers/pagoController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const mongoose = require('mongoose');
const PagoService = require('../services/pagoService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class PagoController {
    async listar(req, res) {
        try {
            res.json(await PagoService.listar(req.usuario));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async pagar(req, res) {
        try {
            const pago = await PagoService.pagar(req.body, req.usuario);
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'PAGAR_PEDIDO',
                entidad: 'pagos',
                entidadId: pago._id,
                detalle: { pedidoId: pago.pedidoId, metodo: pago.metodo, resultado: pago.resultado },
            });
            res.status(201).json(pago);
        } catch (err) {
            manejarError(res, err);
        }
    }

    async confirmar(req, res) {
        try {
            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({ error: 'ID inválido' });
            }
            const pago = await PagoService.confirmar(req.params.id);
            if (!pago) {
                return res.status(404).json({ error: 'Pago no encontrado' });
            }
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CONFIRMAR_PAGO',
                entidad: 'pagos',
                entidadId: pago._id,
                detalle: { pedidoId: pago.pedidoId, metodo: pago.metodo },
            });
            res.json(pago);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new PagoController();
