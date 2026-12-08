// controllers/pedidoController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const PedidoService = require('../services/pedidoService');
const manejarError = require('../utils/manejarError');

class PedidoController {
    async getPedidos(req, res) {
        try {
            const pedidos = await PedidoService.getPedidos();
            res.json(pedidos);
        } catch (err) {
            manejarError(res, err);
        }
    }

    async createPedido(req, res) {
        try {
            const pedido = await PedidoService.createPedido(req.body);
            res.status(201).json(pedido);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new PedidoController();
