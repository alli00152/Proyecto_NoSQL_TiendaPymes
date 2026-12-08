// controllers/authController.js
// Capa de controlador: lee la peticion, llama al servicio y decide el codigo HTTP.
const AuthService = require('../services/authService');
const manejarError = require('../utils/manejarError');
const auditar = require('../utils/auditoria');

class AuthController {
    async registrar(req, res) {
        try {
            const cuenta = await AuthService.registrar(req.body);
            await auditar({
                usuarioId: cuenta.id,
                ip: req.ip,
                operacion: 'REGISTRAR_CUENTA',
                entidad: 'usuarios',
                entidadId: cuenta.id,
            });
            res.status(201).json({ mensaje: 'Cuenta creada', id: cuenta.id, correo: cuenta.correo });
        } catch (err) {
            manejarError(res, err);
        }
    }

    async iniciarSesion(req, res) {
        try {
            const sesion = await AuthService.iniciarSesion(req.body);
            await auditar({
                usuarioId: sesion.usuario.id,
                ip: req.ip,
                operacion: 'INICIAR_SESION',
                entidad: 'usuarios',
                entidadId: sesion.usuario.id,
            });
            res.json(sesion);
        } catch (err) {
            manejarError(res, err);
        }
    }

    // Devuelve los datos del usuario del token (sirve para saber si la sesion sigue valida)
    async yo(req, res) {
        res.json(req.usuario);
    }
}

module.exports = new AuthController();
