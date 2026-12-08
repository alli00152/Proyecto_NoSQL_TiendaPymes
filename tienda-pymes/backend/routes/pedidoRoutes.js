// routes/pedidoRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const PedidoController = require('../controllers/pedidoController');

router.get('/', PedidoController.getPedidos);
router.post('/', PedidoController.createPedido);

module.exports = router;
