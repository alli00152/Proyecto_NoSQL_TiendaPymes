// routes/productoRoutes.js
// Capa de rutas: solo conecta cada metodo y URL con su funcion del controlador.
const express = require('express');
const router = express.Router();
const ProductoController = require('../controllers/productoController');
const { autenticar, permiso } = require('../middleware/auth');

// Ver el catalogo es publico; modificarlo exige permiso productos:*
router.get('/', ProductoController.getProductos);
router.get('/:id', ProductoController.getProductoById);
router.post('/', autenticar, permiso('productos:crear'), ProductoController.createProducto);
router.put('/:id', autenticar, permiso('productos:actualizar'), ProductoController.updateProducto);
router.delete('/:id', autenticar, permiso('productos:eliminar'), ProductoController.deleteProducto);

module.exports = router;
