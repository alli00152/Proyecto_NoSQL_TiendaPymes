// routes/notificacionRoutes.js
// Notificaciones del usuario que inicio sesion. Lectura simple, sin capa de servicio propia.
const express = require('express');
const router = express.Router();
const Notificacion = require('../models/Notificacion');
const manejarError = require('../utils/manejarError');
const { autenticar } = require('../middleware/auth');

router.get('/', autenticar, async (req, res) => {
    try {
        const lista = await Notificacion.find({ usuarioId: req.usuario.id }).sort({ _id: -1 }).limit(50);
        res.json(lista);
    } catch (err) {
        manejarError(res, err);
    }
});

module.exports = router;
