// controllers/carritoController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const CarritoService = require('../services/carritoService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class CarritoController {
    async ver(req, res) {
        try {
            res.json(await CarritoService.ver(req.usuario));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async agregar(req, res) {
        try {
            res.status(201).json(await CarritoService.agregar(req.usuario, req.body));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async cambiarCantidad(req, res) {
        try {
            res.json(await CarritoService.cambiarCantidad(req.usuario, req.params.sku, req.body.cantidad));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async quitar(req, res) {
        try {
            res.json(await CarritoService.quitar(req.usuario, req.params.sku));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async vaciar(req, res) {
        try {
            res.json(await CarritoService.vaciar(req.usuario));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async confirmar(req, res) {
        try {
            const pedido = await CarritoService.confirmar(req.usuario, req.body);
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CREAR_PEDIDO',
                entidad: 'pedidos',
                entidadId: pedido._id,
                detalle: { total: pedido.total, origen: 'carrito' },
            });
            res.status(201).json(pedido);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new CarritoController();
