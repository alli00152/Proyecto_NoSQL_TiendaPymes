// routes/envioRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const EnvioController = require('../controllers/envioController');
const { autenticar, permiso } = require('../middleware/auth');

// El servicio decide si el usuario ve todos los envios (personal) o solo los suyos
router.get('/', autenticar, EnvioController.listar);
router.post('/', autenticar, permiso('envios:gestionar'), EnvioController.crear);
router.put('/:id/estado', autenticar, permiso('envios:gestionar'), EnvioController.cambiarEstado);

module.exports = router;
