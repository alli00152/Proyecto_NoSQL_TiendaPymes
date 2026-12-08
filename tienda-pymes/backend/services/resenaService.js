// services/resenaService.js
// Capa de servicio: reseñas de productos. No conoce req ni res.
// Solo puede reseñar quien compro el producto (pedido ENTREGADO) y una sola vez por producto.
const mongoose = require('mongoose');
const Resena = require('../models/Resena');
const Producto = require('../models/Producto');
const Pedido = require('../models/Pedido');
const clienteDe = require('../utils/clienteDe');
const errorDeNegocio = require('../utils/errores');

class ResenaService {
    // Reseñas de un producto, de la mas nueva a la mas vieja
    async listarPorProducto(productoId) {
        if (!mongoose.Types.ObjectId.isValid(productoId)) {
            throw errorDeNegocio(400, 'ID inválido');
        }
        return await Resena.find({ productoId: productoId }).sort({ fecha: -1 }).limit(100);
    }

    // Crea la reseña del cliente que inicio sesion
    async crear(data, usuario) {
        if (!mongoose.Types.ObjectId.isValid(data.productoId)) {
            throw errorDeNegocio(400, 'El producto indicado no es válido');
        }
        const calificacion = data.calificacion;
        if (!Number.isInteger(calificacion) || calificacion < 1 || calificacion > 5) {
            throw errorDeNegocio(400, 'La calificación debe ser un entero de 1 a 5');
        }
        let comentario = '';
        if (typeof data.comentario === 'string') {
            comentario = data.comentario.trim();
        }
        if (comentario.length > 500) {
            throw errorDeNegocio(400, 'El comentario no puede pasar de 500 caracteres');
        }

        const producto = await Producto.findById(data.productoId);
        if (!producto) {
            throw errorDeNegocio(404, 'Producto no encontrado');
        }
        const cliente = await clienteDe(usuario);

        // Tiene que haber comprado el producto y recibido el pedido
        const compro = await Pedido.exists({
            clienteId: cliente._id,
            estado: 'ENTREGADO',
            'lineas.productoId': producto._id,
        });
        if (!compro) {
            throw errorDeNegocio(403, 'Solo puede reseñar productos que ya recibió');
        }

        const doc = {
            productoId: producto._id,
            clienteId: cliente._id,
            comercioId: producto.comercioId,
            calificacion: calificacion,
            comentario: comentario,
            fecha: new Date(),
        };
        try {
            return await Resena.create(doc);
        } catch (err) {
            // El indice unico (productoId + clienteId) evita reseñas repetidas
            if (err && err.code === 11000) {
                throw errorDeNegocio(409, 'Ya reseñó este producto');
            }
            throw err;
        }
    }
}

module.exports = new ResenaService();
