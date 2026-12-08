// services/pedidoService.js
// Capa de servicio: Mongoose y reglas de negocio. No conoce req ni res.
const mongoose = require('mongoose');
const Producto = require('../models/Producto');
const Inventario = require('../models/Inventario');
const Pedido = require('../models/Pedido');
const Cliente = require('../models/Cliente');

// El stock vive en una sola bodega, la misma que usa productoService
const BODEGA = 'Principal';
// Impuesto de ventas: 13% sobre el subtotal
const IVA = 0.13;



// Arma un error de regla de negocio: manejarError usa su status para responder
function errorDeNegocio(status, mensaje) {
    const err = new Error(mensaje);
    err.status = status;
    return err;
}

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

// Devuelve el primer cliente de la coleccion: como no hay login, el pedido
// siempre se le arma a ese cliente
async function clientePrincipal() {
    const cliente = await Cliente.findOne();
    if (!cliente) {
        throw errorDeNegocio(400, 'No hay clientes registrados para asignar el pedido');
    }
    return cliente;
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

// Suma las lineas y saca los montos del pedido
function calcularTotales(lineas) {
    let subtotal = 0;
    for (const linea of lineas) {
        subtotal = subtotal + linea.cantidad * linea.precioUnit;
    }
    const impuestos = Math.round(subtotal * IVA);
    return {
        subtotal: subtotal,
        impuestos: impuestos,
        descuento: 0,
        total: subtotal + impuestos,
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

// ---------------------------------------------------------------------

class PedidoService {
    // Devuelve todos los pedidos, del mas nuevo al mas viejo
    async getPedidos() {
        return await Pedido.find().sort({ creadoEn: -1 });
    }

    // Crea un pedido y descuenta el stock de sus lineas en una sola transaccion
    async createPedido(data) {
        const lineas = leerLineas(data);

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

        const cliente = await clientePrincipal();
        const totales = calcularTotales(porGuardar);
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
            estado: 'CREADO',
            historial: [{ estado: 'CREADO', fecha: fecha }],
            direccionEntrega: direccionDe(cliente),
        };

        // Las transacciones necesitan una base con replica, como Atlas: en una base
        // local suelta no funcionan. La gracia es que todo pasa junto o no pasa nada:
        // si una linea se queda sin stock, se cancela todo, no se descuenta nada de
        // las lineas anteriores y el pedido no se crea
        const session = await mongoose.startSession();
        let creado = null;
        try {
            await session.withTransaction(async () => {
                for (const linea of porGuardar) {
                    await rebajarExistencias(linea, session);
                }
                // create con arreglo es la forma de pasarle la session
                const pedidos = await Pedido.create([doc], { session: session });
                creado = pedidos[0];
            });
        } finally {
            await session.endSession();
        }
        return creado;
    }
}

module.exports = new PedidoService();
