// ROL 1 (Back-End / API) - categorias: lectura publica, cambios solo con permiso

const express = require('express');
const router = express.Router();
const categoriaController = require('../controllers/categoriaController');
const { autenticar, permiso } = require('../middleware/auth');

router.get('/', categoriaController.getCategorias);
router.get('/:id', categoriaController.getCategoriaById);
router.post('/', autenticar, permiso('categorias:gestionar'), categoriaController.createCategoria);
router.put('/:id', autenticar, permiso('categorias:gestionar'), categoriaController.updateCategoria);
router.delete('/:id', autenticar, permiso('categorias:gestionar'), categoriaController.deleteCategoria);

module.exports = router;
