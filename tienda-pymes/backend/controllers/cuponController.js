// controllers/cuponController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const mongoose = require('mongoose');
const CuponService = require('../services/cuponService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class CuponController {
    async listar(req, res) {
        try {
            res.json(await CuponService.listar());
        } catch (err) {
            manejarError(res, err);
        }
    }

    // GET /api/cupones/validar?codigo=BIENVENIDA10&subtotal=30000
    async consultar(req, res) {
        try {
            res.json(await CuponService.consultar(req.query.codigo, req.query.subtotal));
        } catch (err) {
            manejarError(res, err);
        }
    }

    async crear(req, res) {
        try {
            const cupon = await CuponService.crear(req.body, req.usuario);
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: 'CREAR_CUPON',
                entidad: 'cupones',
                entidadId: cupon._id,
                detalle: { codigo: cupon.codigo, tipo: cupon.tipo, valor: cupon.valor },
            });
            res.status(201).json(cupon);
        } catch (err) {
            manejarError(res, err);
        }
    }

    async cambiarActivo(req, res) {
        try {
            if (!mongoose.Types.ObjectId.isValid(req.params.id)) {
                return res.status(400).json({ error: 'ID inválido' });
            }
            const cupon = await CuponService.cambiarActivo(req.params.id, req.body.activo);
            if (!cupon) {
                return res.status(404).json({ error: 'Cupón no encontrado' });
            }
            await auditar({
                usuarioId: req.usuario.id,
                ip: req.ip,
                operacion: cupon.activo ? 'ACTIVAR_CUPON' : 'DESACTIVAR_CUPON',
                entidad: 'cupones',
                entidadId: cupon._id,
                detalle: { codigo: cupon.codigo },
            });
            res.json(cupon);
        } catch (err) {
            manejarError(res, err);
        }
    }
}

module.exports = new CuponController();
