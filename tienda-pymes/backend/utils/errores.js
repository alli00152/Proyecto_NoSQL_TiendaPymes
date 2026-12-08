// utils/errores.js
// Arma un error de regla de negocio: manejarError usa su status para responder
function errorDeNegocio(status, mensaje) {
    const err = new Error(mensaje);
    err.status = status;
    return err;
}

module.exports = errorDeNegocio;
