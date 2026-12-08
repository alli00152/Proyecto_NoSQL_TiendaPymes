// services/pedidoService.js
// Capa de servicio: Mongoose y reglas de negocio. No conoce req ni res.
const Producto = require('../models/Producto');
const Inventario = require('../models/Inventario');
const Pedido = require('../models/Pedido');
const Pago = require('../models/Pago');
const CuponService = require('./cuponService');
const clienteDe = require('../utils/clienteDe');
const errorDeNegocio = require('../utils/errores');
const enTransaccion = require('../utils/transaccion');
const { notificar, usuarioDeCliente } = require('../utils/notificar');
const { tienePermiso } = require('../middleware/auth');

// El stock vive en una sola bodega, la misma que usa productoService
const BODEGA = 'Principal';
// Impuesto de ventas: 13% sobre el subtotal (ya con el descuento aplicado)
const IVA = 0.13;

// Revisa que el pedido traiga un arreglo con al menos una linea
function leerLineas(data) {
    const lineas = data.lineas;
    if (!Array.isArray(lineas) || lineas.length === 0) {
        throw errorDeNegocio(400, 'El pedido necesita al menos un producto');
    }
    return lineas;
}

// Devuelve el sku de una linea sin espacios. Es obligatorio
function leerSku(linea) {
    let sku = '';
    if (linea.sku) {
        sku = String(linea.sku).trim();
    }
    if (sku === '') {
        throw errorDeNegocio(400, 'Cada línea necesita su SKU');
    }
    return sku;
}

// Revisa que la cantidad sea un entero mayor o igual a 1
function validarCantidad(cantidad) {
    if (!Number.isInteger(cantidad) || cantidad < 1) {
        throw errorDeNegocio(400, 'La cantidad debe ser un número entero mayor o igual a 1');
    }
    return cantidad;
}

// Dice si un sku ya aparecio en la lista de sku vistos
function yaEsta(vistos, sku) {
    for (const visto of vistos) {
        if (visto === sku) {
            return true;
        }
    }
    return false;
}

// Busca el producto que tiene esa variante. Tiene que existir y estar activo
async function buscarProducto(sku) {
    const producto = await Producto.findOne({ 'variantes.sku': sku });
    if (!producto) {
        throw errorDeNegocio(400, `El SKU ${sku} no existe`);
    }
    if (!producto.activo) {
        throw errorDeNegocio(400, `El producto del SKU ${sku} no está activo`);
    }
    return producto;
}

// Busca una variante por su sku dentro de un producto. Devuelve null si no esta
function buscarVariante(producto, sku) {
    for (const variante of producto.variantes) {
        if (variante.sku === sku) {
            return variante;
        }
    }
    return null;
}

// Arma la linea del pedido con los datos del producto. La variante siempre aparece,
// porque el producto se encontro buscando justamente ese sku.
// El precio se copia para conservar el precio historico: si despues le cambian el
// precio al producto, el pedido sigue valiendo lo que valia el dia de la compra
function armarLinea(producto, sku, cantidad) {
    const variante = buscarVariante(producto, sku);
    return {
        productoId: producto._id,
        sku: sku,
        nombre: producto.nombre,
        talla: variante.talla,
        color: variante.color,
        cantidad: cantidad,
        precioUnit: producto.precio.monto,
    };
}

// Todas las prendas tienen que ser del mismo comercio, porque el pedido guarda
// un solo comercioId
function revisarMismoComercio(comercioId, producto) {
    if (String(producto.comercioId) !== String(comercioId)) {
        throw errorDeNegocio(400, 'Todas las prendas del pedido tienen que ser del mismo comercio');
    }
}

// Copia la direccion predeterminada del cliente; si ninguna lo es, la primera
function direccionDe(cliente) {
    let direcciones = cliente.direcciones;
    if (!direcciones) {
        direcciones = [];
    }
    let elegida = null;
    for (const direccion of direcciones) {
        if (direccion.predeterminada) {
            elegida = direccion;
        }
    }
    if (!elegida && direcciones.length > 0) {
        elegida = direcciones[0];
    }
    if (!elegida) {
        throw errorDeNegocio(400, 'El cliente no tiene una dirección de entrega');
    }
    return {
        provincia: elegida.provincia,
        canton: elegida.canton,
        distrito: elegida.distrito,
        detalle: elegida.detalle,
    };
}

// Suma las lineas: cantidad por precio de cada una
function sumarLineas(lineas) {
    let subtotal = 0;
    for (const linea of lineas) {
        subtotal = subtotal + linea.cantidad * linea.precioUnit;
    }
    return subtotal;
}

// Saca los montos del pedido. El descuento se resta antes de calcular el IVA
function calcularTotales(subtotal, descuento) {
    const base = subtotal - descuento;
    const impuestos = Math.round(base * IVA);
    return {
        subtotal: subtotal,
        impuestos: impuestos,
        descuento: descuento,
        total: base + impuestos,
    };
}

// Rebaja el stock de una linea y le anota el movimiento de salida. El filtro exige
// existencias >= cantidad: si no alcanza, no modifica nada y nunca queda en negativo
async function rebajarExistencias(linea, session) {
    const res = await Inventario.updateOne(
        { sku: linea.sku, bodega: BODEGA, existencias: { $gte: linea.cantidad } },
        {
            $inc: { existencias: -linea.cantidad },
            $push: { movimientos: { tipo: 'SALIDA', cantidad: linea.cantidad, fecha: new Date() } },
        },
        { session: session }
    );
    if (res.modifiedCount === 0) {
        throw errorDeNegocio(409, `Sin stock suficiente para el SKU ${linea.sku}`);
    }
}

// Devuelve al inventario lo que habia descontado una linea (al cancelar un pedido)
async function devolverExistencias(linea, session) {
    await Inventario.updateOne(
        { sku: linea.sku, bodega: BODEGA },
        {
            $inc: { existencias: linea.cantidad },
            $push: { movimientos: { tipo: 'ENTRADA', cantidad: linea.cantidad, fecha: new Date() } },
        },
        { session: session }
    );
}

// ---------------------------------------------------------------------

class PedidoService {
    // Devuelve los pedidos, del mas nuevo al mas viejo, cada uno con sus pagos, su envio
    // y el nombre del cliente. El personal (permiso pedidos:leer) ve todos; un cliente
    // solo ve los suyos
    async getPedidos(usuario) {
        const condicion = {};
        if (!tienePermiso(usuario.permisos, 'pedidos:leer')) {
            if (!tienePermiso(usuario.permisos, 'pedidos:leer_propios')) {
                throw errorDeNegocio(403, 'No tiene permiso para ver pedidos');
            }
            const cliente = await clienteDe(usuario);
            condicion.clienteId = cliente._id;
        }
        return await Pedido.aggregate([
            { $match: condicion },
            { $sort: { creadoEn: -1 } },
            // los pagos del pedido
            { $lookup: { from: 'pagos', localField: '_id', foreignField: 'pedidoId', as: 'pagos' } },
            // el envio del pedido (si ya tiene)
            { $lookup: { from: 'envios', localField: '_id', foreignField: 'pedidoId', as: 'envios' } },
            // el cliente, para mostrar su nombre
            { $lookup: { from: 'clientes', localField: 'clienteId', foreignField: '_id', as: 'cliente' } },
            {
                $addFields: {
                    clienteNombre: {
                        $trim: {
                            input: {
                                $concat: [
                                    { $ifNull: [{ $arrayElemAt: ['$cliente.nombre', 0] }, ''] },
                                    ' ',
                                    { $ifNull: [{ $arrayElemAt: ['$cliente.apellidos', 0] }, ''] },
                                ],
                            },
                        },
                    },
                },
            },
            { $project: { cliente: 0 } },
        ]);
    }

    // Crea un pedido para el cliente que inicio sesion
    async createPedido(data, usuario) {
        const cliente = await clienteDe(usuario);
        const lineas = leerLineas(data);
        return await this.crearDesdeLineas(lineas, cliente, { cuponCodigo: data.cuponCodigo });
    }

    // Crea un pedido a partir de lineas { sku, cantidad } y descuenta el stock en una sola
    // transaccion. opciones.cuponCodigo es opcional. opciones.alCrear(session, pedido) es
    // opcional: corre dentro de la misma transaccion (el carrito lo usa para marcarse
    // como CONVERTIDO)
    async crearDesdeLineas(lineas, cliente, opciones) {
        let op = opciones;
        if (!op) {
            op = {};
        }

        // Primero se revisa y se arma todo, para no tocar el inventario si algo falla
        const porGuardar = [];
        const vistos = [];
        let comercioId = null;
        for (const linea of lineas) {
            const sku = leerSku(linea);
            if (yaEsta(vistos, sku)) {
                throw errorDeNegocio(400, `El SKU ${sku} está repetido`);
            }
            vistos.push(sku);
            const cantidad = validarCantidad(linea.cantidad);
            const producto = await buscarProducto(sku);
            // El comercio del pedido es el del primer producto; los demas deben coincidir
            if (comercioId === null) {
                comercioId = producto.comercioId;
            } else {
                revisarMismoComercio(comercioId, producto);
            }
            porGuardar.push(armarLinea(producto, sku, cantidad));
        }

        const direccionEntrega = direccionDe(cliente);
        const subtotal = sumarLineas(porGuardar);

        // El cupon es opcional: si viene, se revisa que sirva y se calcula el descuento
        let cupon = null;
        let descuento = 0;
        if (op.cuponCodigo && String(op.cuponCodigo).trim() !== '') {
            cupon = await CuponService.validar(op.cuponCodigo, subtotal, comercioId);
            descuento = CuponService.calcularDescuento(cupon, subtotal);
        }
        const totales = calcularTotales(subtotal, descuento);
        const fecha = new Date();

        // El documento se arma campo por campo: lo que no este aca, no se guarda
        const doc = {
            clienteId: cliente._id,
            comercioId: comercioId,
            lineas: porGuardar,
            subtotal: totales.subtotal,
            impuestos: totales.impuestos,
            descuento: totales.descuento,
            total: totales.total,
            cuponId: null,
            estado: 'CREADO',
            historial: [{ estado: 'CREADO', fecha: fecha }],
            direccionEntrega: direccionEntrega,
        };
        if (cupon) {
            doc.cuponId = cupon._id;
        }

        // Las transacciones necesitan una base con replica, como Atlas: en una base
        // local suelta no funcionan. La gracia es que todo pasa junto o no pasa nada:
        // si una linea se queda sin stock, se cancela todo, no se descuenta nada de
        // las lineas anteriores, el cupon no gasta su uso y el pedido no se crea
        let creado = null;
        await enTransaccion(async (session) => {
            for (const linea of porGuardar) {
                await rebajarExistencias(linea, session);
            }
            if (cupon) {
                await CuponService.gastarUso(cupon, session);
            }
            // create con arreglo es la forma de pasarle la session
            const pedidos = await Pedido.create([doc], { session: session });
            creado = pedidos[0];
            if (op.alCrear) {
                await op.alCrear(session, creado);
            }
            await notificar(
                {
                    usuarioId: cliente.usuarioId,
                    asunto: 'Recibimos tu pedido',
                    mensaje: `Tu pedido por ₡${totales.total} fue creado. Págalo para que lo preparemos.`,
                    pedidoId: creado._id,
                },
                session
            );
        });
        return creado;
    }

    // Cancela un pedido que todavia no se paga: devuelve el stock, devuelve el uso del
    // cupon y rechaza los pagos pendientes, todo en una transaccion.
    // Lo puede cancelar su dueño o el personal con permiso pedidos:actualizar.
    // Devuelve el pedido, o null si no existe
    async cancelarPedido(id, usuario) {
        const pedido = await Pedido.findById(id);
        if (!pedido) {
            return null;
        }
        if (!tienePermiso(usuario.permisos, 'pedidos:actualizar')) {
            const cliente = await clienteDe(usuario);
            if (String(cliente._id) !== String(pedido.clienteId)) {
                throw errorDeNegocio(403, 'Este pedido no es suyo');
            }
        }
        if (pedido.estado !== 'CREADO') {
            throw errorDeNegocio(409, 'Solo se puede cancelar un pedido que todavía no se paga');
        }

        const usuarioDelPedido = await usuarioDeCliente(pedido.clienteId);
        await enTransaccion(async (session) => {
            // El filtro exige que siga CREADO: si alguien lo pago justo ahora, no se cancela
            const res = await Pedido.updateOne(
                { _id: pedido._id, estado: 'CREADO' },
                { $set: { estado: 'CANCELADO' }, $push: { historial: { estado: 'CANCELADO', fecha: new Date() } } },
                { session: session }
            );
            if (res.modifiedCount === 0) {
                throw errorDeNegocio(409, 'El pedido ya cambió de estado, no se puede cancelar');
            }
            for (const linea of pedido.lineas) {
                await devolverExistencias(linea, session);
            }
            await Pago.updateMany(
                { pedidoId: pedido._id, resultado: 'PENDIENTE' },
                { $set: { resultado: 'RECHAZADO' } },
                { session: session }
            );
            if (pedido.cuponId) {
                await CuponService.devolverUso(pedido.cuponId, session);
            }
            await notificar(
                {
                    usuarioId: usuarioDelPedido,
                    asunto: 'Tu pedido fue cancelado',
                    mensaje: 'Cancelamos tu pedido y devolvimos las prendas al inventario.',
                    pedidoId: pedido._id,
                },
                session
            );
        });
        return await Pedido.findById(id);
    }
}

const servicio = new PedidoService();
// Funciones puras, expuestas para poder probarlas
servicio._interno = { calcularTotales, sumarLineas, direccionDe };
module.exports = servicio;
