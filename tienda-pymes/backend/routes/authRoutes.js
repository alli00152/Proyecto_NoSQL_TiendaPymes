// routes/authRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const AuthController = require('../controllers/authController');
const { autenticar } = require('../middleware/auth');

router.post('/registro', AuthController.registrar);
router.post('/login', AuthController.iniciarSesion);
router.get('/yo', autenticar, AuthController.yo);

module.exports = router;
