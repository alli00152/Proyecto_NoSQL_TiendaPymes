// routes/cuponRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const CuponController = require('../controllers/cuponController');
const { autenticar, permiso } = require('../middleware/auth');

// Cualquier usuario con sesion puede consultar un cupon antes de comprar
router.get('/validar', autenticar, CuponController.consultar);

// Administrar cupones: vendedor y administrador
router.get('/', autenticar, permiso('cupones:gestionar'), CuponController.listar);
router.post('/', autenticar, permiso('cupones:gestionar'), CuponController.crear);
router.put('/:id', autenticar, permiso('cupones:gestionar'), CuponController.cambiarActivo);

module.exports = router;
