const express = require('express');
const router = express.Router();
const { auth, authorize } = require('../middleware/auth');
const inventoryController = require('../controllers/inventoryController');

router.use(auth);

// Category list is shared reference data (donation and inventory forms).
router.get('/food-categories', inventoryController.getFoodCategories);

// Everything else is a food bank's own stock.
router.use(authorize(['foodbank']));

// Stats routes - must be defined before /:id routes to avoid conflicts
router.get('/low-stock', inventoryController.getLowStockItems);
router.get('/expiring', inventoryController.getExpiringItems);
router.get('/stats', inventoryController.getInventoryStats);
router.get('/categories', inventoryController.getCategoryBreakdown);

router.get('/', inventoryController.getAllInventoryItems);
router.post('/', inventoryController.createInventoryItem);
router.get('/:id(\\d+)', inventoryController.getInventoryItem);
router.put('/:id(\\d+)', inventoryController.updateInventoryItem);
router.delete('/:id(\\d+)', inventoryController.deleteInventoryItem);

module.exports = router;
