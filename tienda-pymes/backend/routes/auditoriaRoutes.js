// routes/auditoriaRoutes.js
// Bitacora de acciones sensibles. Solo la ve quien tenga el permiso auditoria:leer.
const express = require('express');
const router = express.Router();
const Auditoria = require('../models/Auditoria');
const manejarError = require('../utils/manejarError');
const { autenticar, permiso } = require('../middleware/auth');

router.get('/', autenticar, permiso('auditoria:leer'), async (req, res) => {
    try {
        const condicion = {};
        if (req.query.operacion) {
            condicion.operacion = String(req.query.operacion);
        }
        let limite = parseInt(req.query.limite, 10);
        if (!Number.isInteger(limite) || limite < 1 || limite > 200) {
            limite = 100;
        }
        const lista = await Auditoria.aggregate([
            { $match: condicion },
            { $sort: { fecha: -1 } },
            { $limit: limite },
            { $lookup: { from: 'usuarios', localField: 'usuarioId', foreignField: '_id', as: 'usuario' } },
            { $addFields: { usuarioCorreo: { $arrayElemAt: ['$usuario.correo', 0] } } },
            { $project: { usuario: 0 } },
        ]);
        res.json(lista);
    } catch (err) {
        manejarError(res, err);
    }
});

module.exports = router;
