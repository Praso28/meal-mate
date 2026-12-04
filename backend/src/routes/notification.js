const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const notificationController = require('../controllers/notificationController');

router.get('/', auth, notificationController.getUserNotifications);
router.patch('/mark-all-read', auth, notificationController.markAllAsRead);
router.patch('/:id(\\d+)', auth, notificationController.markNotificationAsRead);

module.exports = router;