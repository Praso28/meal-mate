const { serverError } = require('../utils/http');
const express = require('express');
const router = express.Router();
const { auth } = require('../middleware/auth');
const User = require('../models/user');

// Get all foodbanks
router.get('/foodbanks', auth, async (req, res) => {
  try {
    const foodbanks = await User.findByRole('foodbank');
    res.json(foodbanks);
  } catch (error) {
    serverError(res, error);
  }
});

module.exports = router;
