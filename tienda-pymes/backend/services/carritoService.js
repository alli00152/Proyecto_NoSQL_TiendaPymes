// services/carritoService.js
// Capa de servicio: el carrito de compras del cliente. No conoce req ni res.
// Cada cliente tiene a lo sumo un carrito ACTIVO. Al confirmarlo, se convierte en pedido.
const Carrito = require('../models/Carrito');
const Producto = require('../models/Producto');
const Inventario = require('../models/Inventario');
const PedidoService = require('./pedidoService');
const clienteDe = require('../utils/clienteDe');
const errorDeNegocio = require('../utils/errores');

const BODEGA = 'Principal';
// Un carrito sin movimiento vence a los 7 dias (el indice TTL de expiraEn lo borra)
const DIAS_VIGENCIA = 7;

// Fecha de vencimiento del carrito: hoy mas los dias de vigencia
function nuevoVencimiento() {
    const fecha = new Date();
    fecha.setDate(fecha.getDate() + DIAS_VIGENCIA);
    return fecha;
}

// Busca el carrito activo de un cliente. Devuelve null si no tiene
async function carritoActivo(cliente) {
    return await Carrito.findOne({ clienteId: cliente._id, estado: 'ACTIVO' });
}

// Lo que se le devuelve al front: las lineas y el subtotal
function resumen(carrito) {
    const lineas = [];
    let subtotal = 0;
    if (carrito) {
        for (const linea of carrito.lineas) {
            lineas.push({
                productoId: linea.productoId,
                sku: linea.sku,
                nombre: linea.nombre,
                cantidad: linea.cantidad,
                precioUnit: linea.precioUnit,
            });
            subtotal = subtotal + linea.cantidad * linea.precioUnit;
        }
    }
    return { lineas: lineas, subtotal: subtotal };
}

// Busca una linea del carrito por su sku. Devuelve null si no esta
function buscarLinea(carrito, sku) {
    for (const linea of carrito.lineas) {
        if (linea.sku === sku) {
            return linea;
        }
    }
    return null;
}

// Revisa que el sku venga escrito y lo devuelve sin espacios
function leerSku(sku) {
    let texto = '';
    if (sku !== undefined && sku !== null) {
        texto = String(sku).trim();
    }
    if (texto === '') {
        throw errorDeNegocio(400, 'Falta el SKU');
    }
    return texto;
}

// Cuantas unidades hay en inventario de un sku
async function existenciasDe(sku) {
    const fila = await Inventario.findOne({ sku: sku, bodega: BODEGA });
    if (!fila) {
        return 0;
    }
    return fila.existencias;
}

// Revisa que alcance el stock para la cantidad que se quiere tener en el carrito
async function revisarStock(sku, cantidad) {
    const hay = await existenciasDe(sku);
    if (cantidad > hay) {
        throw errorDeNegocio(409, `Solo hay ${hay} unidades del SKU ${sku}`);
    }
}

class CarritoService {
    // Devuelve el carrito activo del cliente (vacio si no tiene)
    async ver(usuario) {
        const cliente = await clienteDe(usuario);
        return resumen(await carritoActivo(cliente));
    }

    // Agrega una prenda. Si ya estaba, le suma la cantidad
    async agregar(usuario, data) {
        const sku = leerSku(data.sku);
        const cantidad = data.cantidad;
        if (!Number.isInteger(cantidad) || cantidad < 1) {
            throw errorDeNegocio(400, 'La cantidad debe ser un número entero mayor o igual a 1');
        }
        const producto = await Producto.findOne({ 'variantes.sku': sku });
        if (!producto) {
            throw errorDeNegocio(400, `El SKU ${sku} no existe`);
        }
        if (!producto.activo) {
            throw errorDeNegocio(400, `El producto del SKU ${sku} no está activo`);
        }

        const cliente = await clienteDe(usuario);
        let carrito = await carritoActivo(cliente);
        if (!carrito) {
            carrito = new Carrito({
                clienteId: cliente._id,
                lineas: [],
                estado: 'ACTIVO',
                expiraEn: nuevoVencimiento(),
            });
        }

        const existente = buscarLinea(carrito, sku);
        let total = cantidad;
        if (existente) {
            total = existente.cantidad + cantidad;
        }
        await revisarStock(sku, total);

        if (existente) {
            existente.cantidad = total;
        } else {
            carrito.lineas.push({
                productoId: producto._id,
                sku: sku,
                nombre: producto.nombre,
                cantidad: cantidad,
                precioUnit: producto.precio.monto,
            });
        }
        carrito.expiraEn = nuevoVencimiento();
        await carrito.save();
        return resumen(carrito);
    }

    // Cambia la cantidad de una linea. Con cantidad 0 la quita
    async cambiarCantidad(usuario, skuTexto, cantidad) {
        const sku = leerSku(skuTexto);
        if (!Number.isInteger(cantidad) || cantidad < 0) {
            throw errorDeNegocio(400, 'La cantidad debe ser un número entero mayor o igual a 0');
        }
        if (cantidad === 0) {
            return await this.quitar(usuario, sku);
        }
        const cliente = await clienteDe(usuario);
        const carrito = await carritoActivo(cliente);
        if (!carrito) {
            throw errorDeNegocio(404, 'Esa prenda no está en el carrito');
        }
        const linea = buscarLinea(carrito, sku);
        if (!linea) {
            throw errorDeNegocio(404, 'Esa prenda no está en el carrito');
        }
        await revisarStock(sku, cantidad);
        linea.cantidad = cantidad;
        carrito.expiraEn = nuevoVencimiento();
        await carrito.save();
        return resumen(carrito);
    }

    // Quita una prenda del carrito
    async quitar(usuario, skuTexto) {
        const sku = leerSku(skuTexto);
        const cliente = await clienteDe(usuario);
        const carrito = await carritoActivo(cliente);
        if (!carrito) {
            return resumen(null);
        }
        const quedan = [];
        for (const linea of carrito.lineas) {
            if (linea.sku !== sku) {
                quedan.push(linea);
            }
        }
        carrito.lineas = quedan;
        await carrito.save();
        return resumen(carrito);
    }

    // Vacia el carrito
    async vaciar(usuario) {
        const cliente = await clienteDe(usuario);
        const carrito = await carritoActivo(cliente);
        if (carrito) {
            carrito.lineas = [];
            await carrito.save();
        }
        return resumen(null);
    }

    // Convierte el carrito en un pedido (con cupon opcional). El pedido se crea, el stock
    // se descuenta y el carrito pasa a CONVERTIDO en una sola transaccion
    async confirmar(usuario, data) {
        const cliente = await clienteDe(usuario);
        const carrito = await carritoActivo(cliente);
        if (!carrito || carrito.lineas.length === 0) {
            throw errorDeNegocio(400, 'El carrito está vacío');
        }
        const lineas = [];
        for (const linea of carrito.lineas) {
            lineas.push({ sku: linea.sku, cantidad: linea.cantidad });
        }
        return await PedidoService.crearDesdeLineas(lineas, cliente, {
            cuponCodigo: data.cuponCodigo,
            alCrear: async (session) => {
                const res = await Carrito.updateOne(
                    { _id: carrito._id, estado: 'ACTIVO' },
                    { $set: { estado: 'CONVERTIDO' } },
                    { session: session }
                );
                if (res.modifiedCount === 0) {
                    throw errorDeNegocio(409, 'El carrito ya fue confirmado');
                }
            },
        });
    }
}

module.exports = new CarritoService();
