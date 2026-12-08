// routes/carritoRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
// Todo el carrito es del cliente que inicio sesion (permiso carrito:*).
const express = require('express');
const router = express.Router();
const CarritoController = require('../controllers/carritoController');
const { autenticar, permiso } = require('../middleware/auth');

router.use(autenticar, permiso('carrito:usar'));

router.get('/', CarritoController.ver);
router.delete('/', CarritoController.vaciar);
router.post('/lineas', CarritoController.agregar);
router.put('/lineas/:sku', CarritoController.cambiarCantidad);
router.delete('/lineas/:sku', CarritoController.quitar);
router.post('/confirmar', CarritoController.confirmar);

module.exports = router;
