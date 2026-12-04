const express = require('express');
const router = express.Router();
const donationController = require('../controllers/donationController');
const { auth } = require('../middleware/auth');

// Donation routes
router.get('/', auth, donationController.getDonations);
router.post('/', auth, donationController.createDonation);

// Statistics routes - must be defined before /:id routes to avoid conflicts
router.get('/stats', auth, donationController.getDonationStats);

// Donation detail routes
router.get('/:id(\\d+)', auth, donationController.getDonationById);
router.put('/:id(\\d+)', auth, donationController.updateDonation);
router.delete('/:id(\\d+)', auth, donationController.deleteDonation);
router.post('/:id(\\d+)/assign', auth, donationController.assignVolunteer);
router.post('/:id(\\d+)/complete', auth, donationController.completeDonation);
router.put('/:id(\\d+)/status', auth, donationController.updateDonationStatus);

module.exports = router;