// services/envioService.js
// Capa de servicio: envios de los pedidos pagados. No conoce req ni res.
//
// Recorrido de un envio:  PREPARANDO -> EN_RUTA -> ENTREGADO  (o DEVUELTO)
// El pedido acompaña al envio: EN_RUTA lo pasa a ENVIADO y ENTREGADO lo pasa a ENTREGADO.
const mongoose = require('mongoose');
const Envio = require('../models/Envio');
const Pedido = require('../models/Pedido');
const clienteDe = require('../utils/clienteDe');
const errorDeNegocio = require('../utils/errores');
const enTransaccion = require('../utils/transaccion');
const { notificar, usuarioDeCliente } = require('../utils/notificar');
const { tienePermiso } = require('../middleware/auth');

const ESTADOS = ['PREPARANDO', 'EN_RUTA', 'ENTREGADO', 'DEVUELTO'];
// A que estados puede pasar un envio desde cada estado
const SIGUIENTES = {
    PREPARANDO: ['EN_RUTA'],
    EN_RUTA: ['ENTREGADO', 'DEVUELTO'],
    ENTREGADO: [],
    DEVUELTO: [],
};
const DIAS_ESTIMADOS = 3;

// Mensaje para el cliente segun el nuevo estado del envio
const MENSAJES = {
    EN_RUTA: { asunto: 'Tu pedido va en camino', mensaje: 'Tu pedido salió con el transportista.' },
    ENTREGADO: { asunto: 'Tu pedido fue entregado', mensaje: 'Entregamos tu pedido. ¡Gracias por tu compra!' },
    DEVUELTO: { asunto: 'Tu envío fue devuelto', mensaje: 'El transportista devolvió tu envío. Nos pondremos en contacto.' },
};

// Lee la fecha estimada del request. Si no viene, usa hoy mas unos dias
function leerFechaEstimada(valor) {
    if (valor === undefined || valor === null || valor === '') {
        const fecha = new Date();
        fecha.setDate(fecha.getDate() + DIAS_ESTIMADOS);
        return fecha;
    }
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) {
        throw errorDeNegocio(400, 'La fecha estimada no es válida');
    }
    return fecha;
}

class EnvioService {
    // El personal (envios:gestionar) ve todos los envios; un cliente solo los de sus pedidos
    async listar(usuario) {
        if (tienePermiso(usuario.permisos, 'envios:gestionar')) {
            return await Envio.find().sort({ _id: -1 }).limit(200);
        }
        const cliente = await clienteDe(usuario);
        const pedidos = await Pedido.find({ clienteId: cliente._id }).select('_id');
        const ids = [];
        for (const pedido of pedidos) {
            ids.push(pedido._id);
        }
        return await Envio.find({ pedidoId: { $in: ids } }).sort({ _id: -1 });
    }

    // Crea el envio de un pedido PAGADO. Un pedido tiene un solo envio
    async crear(data) {
        if (!mongoose.Types.ObjectId.isValid(data.pedidoId)) {
            throw errorDeNegocio(400, 'El pedido indicado no es válido');
        }
        let transportista = '';
        if (typeof data.transportista === 'string') {
            transportista = data.transportista.trim();
        }
        if (transportista === '') {
            throw errorDeNegocio(400, 'El transportista es obligatorio');
        }
        let guia = '';
        if (typeof data.guia === 'string') {
            guia = data.guia.trim();
        }
        if (guia === '') {
            guia = `GUIA-${Date.now()}`;
        }
        const fechaEstimada = leerFechaEstimada(data.fechaEstimada);

        const pedido = await Pedido.findById(data.pedidoId);
        if (!pedido) {
            throw errorDeNegocio(404, 'Pedido no encontrado');
        }
        if (pedido.estado !== 'PAGADO') {
            throw errorDeNegocio(409, 'Solo se puede crear el envío de un pedido pagado');
        }
        const existe = await Envio.exists({ pedidoId: pedido._id });
        if (existe) {
            throw errorDeNegocio(409, 'Este pedido ya tiene un envío');
        }

        const usuarioDelPedido = await usuarioDeCliente(pedido.clienteId);
        const fecha = new Date();
        let envio = null;
        await enTransaccion(async (session) => {
            const envios = await Envio.create(
                [
                    {
                        pedidoId: pedido._id,
                        transportista: transportista,
                        guia: guia,
                        estado: 'PREPARANDO',
                        estadosRuta: [{ estado: 'PREPARANDO', fecha: fecha }],
                        fechaEstimada: fechaEstimada,
                    },
                ],
                { session: session }
            );
            envio = envios[0];
            await notificar(
                {
                    usuarioId: usuarioDelPedido,
                    asunto: 'Estamos preparando tu envío',
                    mensaje: `Tu pedido será enviado con ${transportista}. Guía: ${guia}.`,
                    pedidoId: pedido._id,
                },
                session
            );
        });
        return envio;
    }

    // Cambia el estado de un envio, respetando el recorrido. Devuelve el envio, o null si no existe
    async cambiarEstado(id, estado) {
        if (!ESTADOS.includes(estado)) {
            throw errorDeNegocio(400, 'El estado debe ser PREPARANDO, EN_RUTA, ENTREGADO o DEVUELTO');
        }
        const envio = await Envio.findById(id);
        if (!envio) {
            return null;
        }
        if (!SIGUIENTES[envio.estado].includes(estado)) {
            throw errorDeNegocio(409, `Un envío ${envio.estado} no puede pasar a ${estado}`);
        }

        const pedido = await Pedido.findById(envio.pedidoId);
        let usuarioDelPedido = null;
        if (pedido) {
            usuarioDelPedido = await usuarioDeCliente(pedido.clienteId);
        }
        await enTransaccion(async (session) => {
            const fecha = new Date();
            // El filtro exige el estado de antes: si otro lo cambio justo ahora, no pisa nada
            const res = await Envio.updateOne(
                { _id: envio._id, estado: envio.estado },
                { $set: { estado: estado }, $push: { estadosRuta: { estado: estado, fecha: fecha } } },
                { session: session }
            );
            if (res.modifiedCount === 0) {
                throw errorDeNegocio(409, 'El envío ya cambió de estado');
            }
            if (estado === 'EN_RUTA') {
                await Pedido.updateOne(
                    { _id: envio.pedidoId, estado: 'PAGADO' },
                    { $set: { estado: 'ENVIADO' }, $push: { historial: { estado: 'ENVIADO', fecha: fecha } } },
                    { session: session }
                );
            }
            if (estado === 'ENTREGADO') {
                await Pedido.updateOne(
                    { _id: envio.pedidoId, estado: { $in: ['PAGADO', 'ENVIADO'] } },
                    { $set: { estado: 'ENTREGADO' }, $push: { historial: { estado: 'ENTREGADO', fecha: fecha } } },
                    { session: session }
                );
            }
            const texto = MENSAJES[estado];
            if (texto) {
                await notificar(
                    { usuarioId: usuarioDelPedido, asunto: texto.asunto, mensaje: texto.mensaje, pedidoId: envio.pedidoId },
                    session
                );
            }
        });
        return await Envio.findById(id);
    }
}

module.exports = new EnvioService();
