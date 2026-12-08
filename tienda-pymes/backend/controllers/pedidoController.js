// controllers/pedidoController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const mongoose = require('mongoose');
const PedidoService = require('../services/pedidoService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class PedidoController {
    async getPedidos(req, res) {
        try {
            const pedidos = await PedidoService.getPedidos(req.usuario);
            res.json(pedidos);
        } catch (err) {
            manejarError(res, err);
        }
    }

    async createPedido(req, res) {
        try {
            const pedido = await PedidoService.createPedido(req.body, req.usuario);
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CREAR_PEDIDO',
                entidad: 'pedidos',
                entidadId: pedido._id,
                detalle: { total: pedido.total },
            });
            res.status(201).json(pedido);
        } catch (err) {
            manejarError(res, err);
        }
    }

    async cancelarPedido(req, res) {
        try {
            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({ error: 'ID inválido' });
            }
            const pedido = await PedidoService.cancelarPedido(req.params.id, req.usuario);
            if (!pedido) {
                return res.status(404).json({ error: 'Pedido no encontrado' });
            }
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CANCELAR_PEDIDO',
                entidad: 'pedidos',
                entidadId: pedido._id,
            });
            res.json(pedido);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new PedidoController();
