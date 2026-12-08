// services/pagoService.js
// Capa de servicio: pagos de los pedidos. No conoce req ni res.
//
// La pasarela de pagos se simula:
//   TARJETA        se aprueba, salvo que el numero termine en 0000 (asi se prueba un rechazo).
//                  El numero NUNCA se guarda: solo se mira para decidir el resultado.
//   SINPE          se aprueba.
//   TRANSFERENCIA  queda PENDIENTE hasta que el personal la confirme.
//   EFECTIVO       queda PENDIENTE hasta que el personal la confirme.
const mongoose = require('mongoose');
const Pago = require('../models/Pago');
const Pedido = require('../models/Pedido');
const clienteDe = require('../utils/clienteDe');
const errorDeNegocio = require('../utils/errores');
const enTransaccion = require('../utils/transaccion');
const { notificar, usuarioDeCliente } = require('../utils/notificar');
const { tienePermiso } = require('../middleware/auth');

const METODOS = ['TARJETA', 'SINPE', 'TRANSFERENCIA', 'EFECTIVO'];

// Referencia de la pasarela, como PSR-20261208-0421
function nuevaReferencia() {
    const dia = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const numero = String(Math.floor(Math.random() * 10000)).padStart(4, '0');
    return `PSR-${dia}-${numero}`;
}

// Decide el resultado de un pago segun el metodo (simulacion de la pasarela)
function resultadoDe(metodo, numeroTarjeta) {
    if (metodo === 'TARJETA') {
        const digitos = String(numeroTarjeta || '').replace(/\D/g, '');
        if (digitos.length < 4) {
            throw errorDeNegocio(400, 'Escriba el número de la tarjeta');
        }
        if (digitos.endsWith('0000')) {
            return 'RECHAZADO';
        }
        return 'APROBADO';
    }
    if (metodo === 'SINPE') {
        return 'APROBADO';
    }
    return 'PENDIENTE';
}

// Pasa el pedido de CREADO a PAGADO. El filtro exige que siga CREADO, asi un pedido
// no se puede pagar dos veces ni pagar despues de cancelarlo
async function marcarPagado(pedidoId, session) {
    const res = await Pedido.updateOne(
        { _id: pedidoId, estado: 'CREADO' },
        { $set: { estado: 'PAGADO' }, $push: { historial: { estado: 'PAGADO', fecha: new Date() } } },
        { session: session }
    );
    if (res.modifiedCount === 0) {
        throw errorDeNegocio(409, 'El pedido ya fue pagado o está cancelado');
    }
}

class PagoService {
    // Registra el pago de un pedido. Si queda APROBADO, el pedido pasa a PAGADO en la
    // misma transaccion. Devuelve el pago (puede venir RECHAZADO o PENDIENTE)
    async pagar(data, usuario) {
        if (!mongoose.Types.ObjectId.isValid(data.pedidoId)) {
            throw errorDeNegocio(400, 'El pedido indicado no es válido');
        }
        if (!METODOS.includes(data.metodo)) {
            throw errorDeNegocio(400, 'El método debe ser TARJETA, SINPE, TRANSFERENCIA o EFECTIVO');
        }
        const pedido = await Pedido.findById(data.pedidoId);
        if (!pedido) {
            throw errorDeNegocio(404, 'Pedido no encontrado');
        }
        // Un cliente solo paga sus pedidos; el personal con pagos:confirmar puede pagar cualquiera
        if (!tienePermiso(usuario.permisos, 'pagos:confirmar')) {
            const cliente = await clienteDe(usuario);
            if (String(cliente._id) !== String(pedido.clienteId)) {
                throw errorDeNegocio(403, 'Este pedido no es suyo');
            }
        }
        if (pedido.estado !== 'CREADO') {
            throw errorDeNegocio(409, 'El pedido ya fue pagado o está cancelado');
        }
        const pendiente = await Pago.exists({ pedidoId: pedido._id, resultado: 'PENDIENTE' });
        if (pendiente) {
            throw errorDeNegocio(409, 'Este pedido ya tiene un pago pendiente de confirmación');
        }

        const resultado = resultadoDe(data.metodo, data.numeroTarjeta);
        const doc = {
            pedidoId: pedido._id,
            metodo: data.metodo,
            monto: pedido.total,
            moneda: 'CRC',
            resultado: resultado,
            fecha: new Date(),
        };
        if (data.metodo === 'TARJETA' || data.metodo === 'SINPE') {
            doc.referenciaPasarela = nuevaReferencia();
        }

        let asunto = 'Tu pedido fue pagado';
        let mensaje = `Recibimos tu pago de ₡${pedido.total}. Pronto prepararemos el envío.`;
        if (resultado === 'PENDIENTE') {
            asunto = 'Recibimos tu solicitud de pago';
            mensaje = 'Tu pago quedó pendiente: lo confirmaremos cuando recibamos el dinero.';
        }
        if (resultado === 'RECHAZADO') {
            asunto = 'Tu pago fue rechazado';
            mensaje = 'La tarjeta fue rechazada. Puedes intentar de nuevo con otro método.';
        }

        const usuarioDelPedido = await usuarioDeCliente(pedido.clienteId);
        let pago = null;
        await enTransaccion(async (session) => {
            const pagos = await Pago.create([doc], { session: session });
            pago = pagos[0];
            if (resultado === 'APROBADO') {
                await marcarPagado(pedido._id, session);
            }
            await notificar({ usuarioId: usuarioDelPedido, asunto: asunto, mensaje: mensaje, pedidoId: pedido._id }, session);
        });
        return pago;
    }

    // El personal confirma un pago PENDIENTE (transferencia o efectivo ya recibidos).
    // Devuelve el pago, o null si no existe
    async confirmar(id) {
        const pago = await Pago.findById(id);
        if (!pago) {
            return null;
        }
        if (pago.resultado !== 'PENDIENTE') {
            throw errorDeNegocio(409, 'Este pago no está pendiente');
        }
        const pedido = await Pedido.findById(pago.pedidoId);
        let usuarioDelPedido = null;
        if (pedido) {
            usuarioDelPedido = await usuarioDeCliente(pedido.clienteId);
        }
        await enTransaccion(async (session) => {
            const res = await Pago.updateOne(
                { _id: pago._id, resultado: 'PENDIENTE' },
                { $set: { resultado: 'APROBADO', fecha: new Date() } },
                { session: session }
            );
            if (res.modifiedCount === 0) {
                throw errorDeNegocio(409, 'Este pago ya no está pendiente');
            }
            await marcarPagado(pago.pedidoId, session);
            await notificar(
                {
                    usuarioId: usuarioDelPedido,
                    asunto: 'Tu pedido fue pagado',
                    mensaje: 'Confirmamos tu pago. Pronto prepararemos el envío.',
                    pedidoId: pago.pedidoId,
                },
                session
            );
        });
        return await Pago.findById(id);
    }

    // El personal ve todos los pagos; un cliente solo los de sus pedidos
    async listar(usuario) {
        if (tienePermiso(usuario.permisos, 'pagos:leer')) {
            return await Pago.find().sort({ fecha: -1 }).limit(200);
        }
        const cliente = await clienteDe(usuario);
        const pedidos = await Pedido.find({ clienteId: cliente._id }).select('_id');
        const ids = [];
        for (const pedido of pedidos) {
            ids.push(pedido._id);
        }
        return await Pago.find({ pedidoId: { $in: ids } }).sort({ fecha: -1 });
    }
}

module.exports = new PagoService();
