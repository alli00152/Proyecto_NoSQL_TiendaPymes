// services/cuponService.js
// Capa de servicio: cupones de descuento. No conoce req ni res.
const mongoose = require('mongoose');
const Cupon = require('../models/Cupon');
const Comercio = require('../models/Comercio');
const errorDeNegocio = require('../utils/errores');

const TIPOS = ['PORCENTAJE', 'MONTO_FIJO'];

// Cuanto descuenta un cupon sobre un subtotal. Nunca descuenta mas que el subtotal
function calcularDescuento(cupon, subtotal) {
    let descuento = 0;
    if (cupon.tipo === 'PORCENTAJE') {
        descuento = Math.round((subtotal * cupon.valor) / 100);
    } else {
        descuento = cupon.valor;
    }
    if (descuento > subtotal) {
        descuento = subtotal;
    }
    return descuento;
}

// Lee una fecha del request. Devuelve null si no vino y lanza error si no es una fecha
function leerFecha(valor, nombre) {
    if (valor === undefined || valor === null || valor === '') {
        return null;
    }
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) {
        throw errorDeNegocio(400, `La fecha ${nombre} no es válida`);
    }
    return fecha;
}

// Lee un entero >= 0 opcional. Devuelve null si no vino
function leerEntero(valor, nombre) {
    if (valor === undefined || valor === null || valor === '') {
        return null;
    }
    const numero = Number(valor);
    if (!Number.isInteger(numero) || numero < 0) {
        throw errorDeNegocio(400, `${nombre} debe ser un número entero mayor o igual a 0`);
    }
    return numero;
}

class CuponService {
    // Calcula el descuento de un cupon (sin modificarlo)
    calcularDescuento(cupon, subtotal) {
        return calcularDescuento(cupon, subtotal);
    }

    // Busca un cupon por su codigo y revisa que se pueda usar en este pedido.
    // Devuelve el cupon. Si algo no cumple, lanza un error 400 que dice por que
    async validar(codigo, subtotal, comercioId) {
        let texto = '';
        if (typeof codigo === 'string') {
            texto = codigo.trim().toUpperCase();
        }
        if (texto === '') {
            throw errorDeNegocio(400, 'Escriba el código del cupón');
        }
        const cupon = await Cupon.findOne({ codigo: texto });
        if (!cupon) {
            throw errorDeNegocio(400, 'El cupón no existe');
        }
        if (!cupon.activo) {
            throw errorDeNegocio(400, 'El cupón no está activo');
        }
        const ahora = new Date();
        if (cupon.vigenteDesde && ahora < cupon.vigenteDesde) {
            throw errorDeNegocio(400, 'El cupón todavía no está vigente');
        }
        if (ahora > cupon.vigenteHasta) {
            throw errorDeNegocio(400, 'El cupón está vencido');
        }
        if (cupon.usosMaximos !== undefined && cupon.usosMaximos !== null && cupon.usosActuales >= cupon.usosMaximos) {
            throw errorDeNegocio(400, 'El cupón ya no tiene usos disponibles');
        }
        if (cupon.montoMinimo && subtotal < cupon.montoMinimo) {
            throw errorDeNegocio(400, `El cupón necesita una compra mínima de ₡${cupon.montoMinimo}`);
        }
        if (cupon.comercioId && comercioId && String(cupon.comercioId) !== String(comercioId)) {
            throw errorDeNegocio(400, 'El cupón es de otro comercio');
        }
        return cupon;
    }

    // Respuesta para el front: cuanto descontaria el cupon sobre este subtotal
    async consultar(codigo, subtotalTexto) {
        const subtotal = Number(subtotalTexto);
        if (!Number.isFinite(subtotal) || subtotal < 0) {
            throw errorDeNegocio(400, 'El subtotal debe ser un número mayor o igual a 0');
        }
        const cupon = await this.validar(codigo, subtotal, null);
        return {
            codigo: cupon.codigo,
            tipo: cupon.tipo,
            valor: cupon.valor,
            descuento: calcularDescuento(cupon, subtotal),
        };
    }

    // Gasta un uso del cupon dentro de la transaccion del pedido. El filtro vuelve a
    // revisar los usos, por si dos pedidos usan el ultimo uso al mismo tiempo
    async gastarUso(cupon, session) {
        const filtro = { _id: cupon._id };
        if (cupon.usosMaximos !== undefined && cupon.usosMaximos !== null) {
            filtro.usosActuales = { $lt: cupon.usosMaximos };
        }
        const res = await Cupon.updateOne(filtro, { $inc: { usosActuales: 1 } }, { session: session });
        if (res.modifiedCount === 0) {
            throw errorDeNegocio(409, 'El cupón ya no tiene usos disponibles');
        }
    }

    // Devuelve un uso del cupon (cuando se cancela un pedido que lo usaba)
    async devolverUso(cuponId, session) {
        await Cupon.updateOne({ _id: cuponId, usosActuales: { $gt: 0 } }, { $inc: { usosActuales: -1 } }, { session: session });
    }

    // Lista todos los cupones, los mas nuevos primero
    async listar() {
        return await Cupon.find().sort({ vigenteHasta: -1 });
    }

    // Crea un cupon del comercio del usuario (o del primer comercio activo)
    async crear(data, usuario) {
        let codigo = '';
        if (typeof data.codigo === 'string') {
            codigo = data.codigo.trim().toUpperCase();
        }
        if (codigo === '') {
            throw errorDeNegocio(400, 'El código es obligatorio');
        }
        if (!TIPOS.includes(data.tipo)) {
            throw errorDeNegocio(400, 'El tipo debe ser PORCENTAJE o MONTO_FIJO');
        }
        const valor = Number(data.valor);
        if (!Number.isFinite(valor) || valor <= 0) {
            throw errorDeNegocio(400, 'El valor debe ser un número mayor que 0');
        }
        if (data.tipo === 'PORCENTAJE' && valor > 100) {
            throw errorDeNegocio(400, 'Un porcentaje no puede ser mayor que 100');
        }
        const vigenteHasta = leerFecha(data.vigenteHasta, 'de vencimiento');
        if (vigenteHasta === null) {
            throw errorDeNegocio(400, 'La fecha de vencimiento es obligatoria');
        }
        const vigenteDesde = leerFecha(data.vigenteDesde, 'de inicio');
        if (vigenteDesde && vigenteDesde > vigenteHasta) {
            throw errorDeNegocio(400, 'La fecha de inicio no puede ser después del vencimiento');
        }

        // El cupon es del comercio del usuario; si no tiene, del primer comercio activo
        let comercio = null;
        if (mongoose.Types.ObjectId.isValid(usuario.id)) {
            comercio = await Comercio.findOne({ propietarioId: usuario.id });
        }
        if (!comercio) {
            comercio = await Comercio.findOne({ estado: 'ACTIVO' });
        }
        if (!comercio) {
            throw errorDeNegocio(400, 'No hay comercios activos para asignar el cupón');
        }

        const doc = {
            codigo: codigo,
            tipo: data.tipo,
            valor: valor,
            comercioId: comercio._id,
            usosActuales: 0,
            vigenteHasta: vigenteHasta,
            activo: true,
        };
        if (vigenteDesde) {
            doc.vigenteDesde = vigenteDesde;
        }
        const usosMaximos = leerEntero(data.usosMaximos, 'Los usos máximos');
        if (usosMaximos !== null) {
            doc.usosMaximos = usosMaximos;
        }
        const montoMinimo = leerEntero(data.montoMinimo, 'El monto mínimo');
        if (montoMinimo !== null) {
            doc.montoMinimo = montoMinimo;
        }
        return await Cupon.create(doc);
    }

    // Activa o desactiva un cupon. Devuelve el cupon, o null si no existe
    async cambiarActivo(id, activo) {
        if (typeof activo !== 'boolean') {
            throw errorDeNegocio(400, 'El campo activo debe ser true o false');
        }
        return await Cupon.findByIdAndUpdate(id, { activo: activo }, { new: true });
    }
}

module.exports = new CuponService();
