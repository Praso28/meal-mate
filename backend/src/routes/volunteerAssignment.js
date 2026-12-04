const express = require('express');
const router = express.Router();
const { auth, authorize } = require('../middleware/auth');
const volunteerAssignmentController = require('../controllers/volunteerAssignmentController');

// Volunteers claim donations through POST /api/donations/:id/assign.
router.get('/', auth, authorize(['volunteer']), volunteerAssignmentController.getAllAssignments);
router.get('/stats', auth, authorize(['volunteer']), volunteerAssignmentController.getAssignmentStats);

module.exports = router;