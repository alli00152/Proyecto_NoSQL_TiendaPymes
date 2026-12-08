// utils/transaccion.js
// Ejecuta "trabajo" dentro de una transaccion: o todo sale bien, o no se guarda nada.
// Las transacciones necesitan una base con replica, como Atlas.
// OJO: withTransaction puede repetir la funcion si MongoDB lo pide, asi que lo que
// se haga adentro tiene que depender solo de la session que recibe.
const mongoose = require('mongoose');

async function enTransaccion(trabajo) {
    const session = await mongoose.startSession();
    try {
        await session.withTransaction(async () => {
            await trabajo(session);
        });
    } finally {
        await session.endSession();
    }
}

module.exports = enTransaccion;
