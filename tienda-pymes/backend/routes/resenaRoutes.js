// routes/resenaRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const ResenaController = require('../controllers/resenaController');
const { autenticar, permiso } = require('../middleware/auth');

// Ver las reseñas de un producto es publico
router.get('/producto/:productoId', ResenaController.listarPorProducto);
router.post('/', autenticar, permiso('resenas:crear'), ResenaController.crear);

module.exports = router;
