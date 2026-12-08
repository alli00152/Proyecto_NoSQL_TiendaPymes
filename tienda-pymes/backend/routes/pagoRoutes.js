// routes/pagoRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const PagoController = require('../controllers/pagoController');
const { autenticar, permiso } = require('../middleware/auth');

// El servicio decide si el usuario ve todos los pagos (personal) o solo los suyos
router.get('/', autenticar, PagoController.listar);
router.post('/', autenticar, permiso('pagos:crear', 'pagos:confirmar'), PagoController.pagar);
router.put('/:id/confirmar', autenticar, permiso('pagos:confirmar'), PagoController.confirmar);

module.exports = router;
