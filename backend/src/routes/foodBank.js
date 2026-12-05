const express = require('express');
const router = express.Router();
const { getAllFoodBanks, getFoodBank, getFoodBankStats, getDonationTrends, getVolunteers } = require('../controllers/foodBankController');
const { auth, authorize } = require('../middleware/auth');

router.get('/', auth, getAllFoodBanks);

// Stats route - must be defined before /:id routes to avoid conflicts
router.get('/stats', auth, authorize(['foodbank']), getFoodBankStats);

// Donation trends route
router.get('/donation-trends', auth, authorize(['foodbank']), getDonationTrends);

// Get volunteers for assignment
router.get('/volunteers', auth, authorize(['foodbank', 'admin']), getVolunteers);

router.get('/:id(\\d+)', auth, getFoodBank);

module.exports = router;