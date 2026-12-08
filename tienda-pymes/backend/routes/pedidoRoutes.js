// routes/pedidoRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const PedidoController = require('../controllers/pedidoController');
const { autenticar, permiso } = require('../middleware/auth');

// El servicio decide si el usuario ve todos los pedidos (personal) o solo los suyos (cliente)
router.get('/', autenticar, PedidoController.getPedidos);
router.post('/', autenticar, permiso('pedidos:crear'), PedidoController.createPedido);
// Cancelar: el dueño del pedido o el personal. El servicio revisa quien es
router.put('/:id/cancelar', autenticar, PedidoController.cancelarPedido);

module.exports = router;
