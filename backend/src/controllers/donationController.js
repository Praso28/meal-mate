const { serverError } = require('../utils/http');
const Donation = require('../models/donation');
const Notification = require('../models/notification');
const User = require('../models/user');

const DONOR_EDITABLE = [
  'title', 'description', 'quantity', 'unit', 'expiry_date',
  'pickup_address', 'pickup_city', 'pickup_state', 'pickup_zip_code',
  'pickup_instructions', 'pickup_date', 'pickup_time_start', 'pickup_time_end',
  'foodbank_id',
];
const ADMIN_EDITABLE = [...DONOR_EDITABLE, 'volunteer_id', 'status'];

function pick(body, keys) {
  const out = {};
  for (const k of keys) if (body[k] !== undefined && body[k] !== '') out[k] = body[k];
  return out;
}

// Returns an error message if the id is set and is not a user with that role.
async function checkUserRole(id, role, label) {
  if (id === undefined || id === null || id === '') return null;
  const user = await User.findById(id);
  if (!user || user.role !== role) return `${label} not found`;
  return null;
}

function validateDonation(body, { partial = false } = {}) {
  if (!partial || body.title !== undefined) {
    if (!body.title || String(body.title).trim().length === 0) return 'Title is required';
    if (String(body.title).length > 100) return 'Title must be 100 characters or fewer';
  }
  if (!partial || body.quantity !== undefined) {
    const q = Number(body.quantity);
    if (!Number.isFinite(q) || q <= 0) return 'Quantity must be a positive number';
  }
  if (!partial || body.unit !== undefined) {
    if (!body.unit || String(body.unit).length > 20) return 'Unit is required';
  }
  return null;
}

exports.createDonation = async (req, res) => {
  try {
    if (req.user.role !== 'donor' && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only donors can create donations' });
    }
    const invalid = validateDonation(req.body)
      || await checkUserRole(req.body.foodbank_id, 'foodbank', 'Food bank');
    if (invalid) return res.status(400).json({ error: invalid });

    const donation = await Donation.create({
      ...pick(req.body, DONOR_EDITABLE),
      categories: req.body.categories,
      donor_id: req.user.id,
    });

    // Create notification for food banks
    const foodBanks = await User.findByRole('foodbank');
    if (foodBanks && foodBanks.length > 0) {
      for (const foodBank of foodBanks) {
        await Notification.create({
          user_id: foodBank.id,
          title: 'New Donation Available',
          message: `A new donation "${donation.title}" is available for assignment.`,
          type: 'info',
          related_id: donation.id,
          related_type: 'donation'
        });
      }

      // Send real-time notification via Socket.io
      if (req.app.get('io')) {
        const io = req.app.get('io');
        foodBanks.forEach(foodBank => {
          io.to(`user-${foodBank.id}`).emit('notification', {
            title: 'New Donation Available',
            message: `A new donation "${donation.title}" is available for assignment.`,
            type: 'info',
            related_id: donation.id,
            related_type: 'donation',
            created_at: new Date().toISOString()
          });
        });
      }
    }

    res.status(201).json(donation);
  } catch (error) {
    serverError(res, error);
  }
};

exports.getDonations = async (req, res) => {
  try {
    let donations;
    const { status } = req.query;

    if (req.user.role === 'donor') {
      // Donors only ever see their own donations.
      donations = await Donation.findByDonor(req.user.id);
      if (status) donations = donations.filter((d) => d.status === status);
    } else if (status) {
      // Volunteers browse pending donations; staff filter by status.
      donations = await Donation.findByStatus(status);
    } else if (req.user.role === 'volunteer') {
      donations = await Donation.findByVolunteer(req.user.id);
    } else if (req.user.role === 'foodbank') {
      donations = await Donation.findByFoodBank(req.user.id);
    } else {
      donations = await Donation.findAll();
    }

    res.json(donations);
  } catch (error) {
    serverError(res, error);
  }
};

exports.getDonationById = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }
    const { role, id } = req.user;
    const involved = donation.donor_id === id || donation.volunteer_id === id || donation.foodbank_id === id;
    // Pending donations are visible to volunteers and food banks so they can pick them up.
    const openToStaff = donation.status === 'pending' && (role === 'volunteer' || role === 'foodbank');
    if (role !== 'admin' && !involved && !openToStaff) {
      return res.status(404).json({ error: 'Donation not found' });
    }
    res.json(donation);
  } catch (error) {
    serverError(res, error);
  }
};

exports.assignVolunteer = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    if (donation.status !== 'pending' && donation.status !== 'assigned') {
      return res.status(400).json({ error: 'Donation is not available for assignment' });
    }

    let volunteerId;

    // If the request is coming from a foodbank, use the volunteer_id from the request body
    // Otherwise, use the current user's ID (for volunteers assigning themselves)
    if (req.user.role === 'foodbank') {
      // For foodbanks, we need to get a volunteer ID from the request body
      if (req.body && req.body.volunteer_id) {
        volunteerId = req.body.volunteer_id;
      } else {
        return res.status(400).json({ error: 'Volunteer ID is required' });
      }

      // Check if the donation is assigned to this foodbank
      if (donation.foodbank_id !== req.user.id) {
        return res.status(403).json({ error: 'You can only assign volunteers to donations assigned to your foodbank' });
      }
      const invalid = await checkUserRole(volunteerId, 'volunteer', 'Volunteer');
      if (invalid) return res.status(400).json({ error: invalid });
    } else if (req.user.role === 'volunteer') {
      // Volunteers can only claim donations nobody has claimed yet.
      if (donation.status !== 'pending') {
        return res.status(400).json({ error: 'This donation has already been claimed' });
      }
      volunteerId = req.user.id;
    } else {
      return res.status(403).json({ error: 'Only foodbanks or volunteers can assign volunteers to donations' });
    }

    const updatedDonation = await Donation.assignVolunteer(donation.id, volunteerId);
    if (!updatedDonation) {
      return res.status(409).json({ error: 'Donation is no longer available for assignment' });
    }

    // Create notification for the donor
    await Notification.create({
      user_id: donation.donor_id,
      title: 'Volunteer Assigned',
      message: `A volunteer has been assigned to your donation "${donation.title}".`,
      type: 'success',
      related_id: donation.id,
      related_type: 'donation'
    });

    // Create notification for the volunteer (only if the volunteer is not the same as the foodbank)
    if (req.user.role !== 'volunteer') {
      await Notification.create({
        user_id: volunteerId,
        title: 'New Assignment',
        message: `You have been assigned to pick up donation "${donation.title}".`,
        type: 'success',
        related_id: donation.id,
        related_type: 'donation'
      });
    }

    // Send real-time notification via Socket.io
    if (req.app.get('io')) {
      const io = req.app.get('io');

      // Notify donor
      io.to(`user-${donation.donor_id}`).emit('notification', {
        title: 'Volunteer Assigned',
        message: `A volunteer has been assigned to your donation "${donation.title}".`,
        type: 'success',
        related_id: donation.id,
        related_type: 'donation',
        created_at: new Date().toISOString()
      });

      // Notify volunteer (only if the volunteer is not the same as the foodbank)
      if (req.user.role !== 'volunteer') {
        io.to(`user-${volunteerId}`).emit('notification', {
          title: 'New Assignment',
          message: `You have been assigned to pick up donation "${donation.title}".`,
          type: 'success',
          related_id: donation.id,
          related_type: 'donation',
          created_at: new Date().toISOString()
        });
      }
    }

    res.json(updatedDonation);
  } catch (error) {
    serverError(res, error);
  }
};

exports.completeDonation = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    if (donation.status !== 'assigned' && donation.status !== 'in_transit') {
      return res.status(400).json({ error: 'Donation must be assigned before completion' });
    }

    if (donation.volunteer_id !== req.user.id) {
      return res.status(403).json({ error: 'Only assigned volunteer can complete the donation' });
    }

    const updatedDonation = await Donation.updateStatus(donation.id, 'completed');

    // Create notification for the donor
    await Notification.create({
      user_id: donation.donor_id,
      title: 'Donation Completed',
      message: `Your donation "${donation.title}" has been successfully delivered.`,
      type: 'success',
      related_id: donation.id,
      related_type: 'donation'
    });

    // Create notification for the food bank if assigned
    if (donation.foodbank_id) {
      await Notification.create({
        user_id: donation.foodbank_id,
        title: 'Donation Delivered',
        message: `The donation "${donation.title}" has been successfully delivered to your food bank.`,
        type: 'success',
        related_id: donation.id,
        related_type: 'donation'
      });
    }

    // Send real-time notifications via Socket.io
    if (req.app.get('io')) {
      const io = req.app.get('io');

      // Notify donor
      io.to(`user-${donation.donor_id}`).emit('notification', {
        title: 'Donation Completed',
        message: `Your donation "${donation.title}" has been successfully delivered.`,
        type: 'success',
        related_id: donation.id,
        related_type: 'donation',
        created_at: new Date().toISOString()
      });

      // Notify food bank if assigned
      if (donation.foodbank_id) {
        io.to(`user-${donation.foodbank_id}`).emit('notification', {
          title: 'Donation Delivered',
          message: `The donation "${donation.title}" has been successfully delivered to your food bank.`,
          type: 'success',
          related_id: donation.id,
          related_type: 'donation',
          created_at: new Date().toISOString()
        });
      }
    }

    res.json(updatedDonation);
  } catch (error) {
    serverError(res, error);
  }
};

exports.updateDonation = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    // Allow admins to update any donation
    if (req.user.role !== 'admin' && donation.donor_id !== req.user.id) {
      return res.status(403).json({ error: 'Only donor or admin can update the donation' });
    }

    // Allow admins to update donations in any status
    // For donors, only allow updating pending donations
    if (req.user.role !== 'admin' && donation.status !== 'pending') {
      return res.status(400).json({ error: 'Cannot update assigned or completed donations' });
    }

    // Donors edit the donation details; only admins reassign or change status here.
    const changes = pick(req.body, req.user.role === 'admin' ? ADMIN_EDITABLE : DONOR_EDITABLE);
    const invalid = validateDonation(changes, { partial: true })
      || await checkUserRole(changes.foodbank_id, 'foodbank', 'Food bank')
      || await checkUserRole(changes.volunteer_id, 'volunteer', 'Volunteer')
      || (changes.status && !['pending', 'assigned', 'in_transit', 'completed', 'cancelled'].includes(changes.status)
        ? 'Invalid status' : null);
    if (invalid) return res.status(400).json({ error: invalid });
    if (req.user.role === 'admin' && changes.volunteer_id && !changes.status && donation.status === 'pending') {
      changes.status = 'assigned';
    }

    await Donation.update(req.params.id, changes);
    if (Array.isArray(req.body.categories)) {
      await Donation.setCategories(req.params.id, req.body.categories);
    }
    const updatedDonation = await Donation.findById(req.params.id);

    res.json(updatedDonation);
  } catch (error) {
    serverError(res, error);
  }
};

exports.deleteDonation = async (req, res) => {
  try {
    const donation = await Donation.findById(req.params.id);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    if (donation.donor_id !== req.user.id && req.user.role !== 'admin') {
      return res.status(403).json({ error: 'Only donor can delete the donation' });
    }

    if (donation.status !== 'pending') {
      return res.status(400).json({ error: 'Cannot delete assigned or completed donations' });
    }

    const deletedDonation = await Donation.delete(donation.id, donation.donor_id);
    if (!deletedDonation) {
      return res.status(400).json({ error: 'Failed to delete donation' });
    }

    res.json({ message: 'Donation deleted successfully' });
  } catch (error) {
    serverError(res, error);
  }
};

/**
 * Get donation statistics for a donor
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.getDonationStats = async (req, res) => {
  try {
    // Get donor-specific statistics
    const donorStats = await Donation.getDonorStats(req.user.id);

    // Format the response
    const stats = {
      totalDonations: parseInt(donorStats.total_donations) || 0,
      pendingDonations: parseInt(donorStats.pending_donations) || 0,
      completedDonations: parseInt(donorStats.completed_donations) || 0,
      assignedVolunteers: parseInt(donorStats.assigned_volunteers) || 0
    };

    res.json(stats);
  } catch (error) {
    serverError(res, error);
  }
};

/**
 * Update donation status
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 */
exports.updateDonationStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ error: 'Status is required' });
    }

    // Validate status
    const validStatuses = ['pending', 'assigned', 'in_transit', 'completed', 'cancelled'];
    if (!validStatuses.includes(status)) {
      return res.status(400).json({ error: 'Invalid status' });
    }

    const donation = await Donation.findById(id);
    if (!donation) {
      return res.status(404).json({ error: 'Donation not found' });
    }

    // Check permissions based on user role and status change
    const { role } = req.user;

    // Volunteers can only update to in_transit or completed
    if (role === 'volunteer') {
      if (donation.volunteer_id !== req.user.id) {
        return res.status(403).json({ error: 'You are not assigned to this donation' });
      }

      if (status === 'in_transit' && donation.status !== 'assigned') {
        return res.status(400).json({ error: 'Only assigned donations can be marked as in transit' });
      }

      if (status === 'completed' && donation.status !== 'in_transit') {
        return res.status(400).json({ error: 'Only in transit donations can be marked as completed' });
      }

      if (status !== 'in_transit' && status !== 'completed') {
        return res.status(403).json({ error: 'Volunteers can only mark donations as in transit or completed' });
      }
    } else if (role === 'donor') {
      if (donation.donor_id !== req.user.id) {
        return res.status(404).json({ error: 'Donation not found' });
      }
      if (status !== 'cancelled' || donation.status === 'completed') {
        return res.status(403).json({ error: 'Donors can only cancel donations that are not completed' });
      }
    } else if (role === 'foodbank') {
      if (donation.foodbank_id !== req.user.id) {
        return res.status(403).json({ error: 'This donation is not assigned to your food bank' });
      }
      if (status !== 'completed' && status !== 'cancelled') {
        return res.status(403).json({ error: 'Food banks can only mark donations as received or cancelled' });
      }
    } else if (role !== 'admin') {
      return res.status(403).json({ error: 'Not allowed' });
    }

    // Update the donation status
    const updatedDonation = await Donation.updateStatus(id, status);
    if (!updatedDonation) {
      return res.status(400).json({ error: 'Failed to update donation status' });
    }

    // Create notifications based on status change
    if (status === 'in_transit') {
      // Notify donor
      await Notification.create({
        user_id: donation.donor_id,
        title: 'Donation Picked Up',
        message: `Your donation "${donation.title}" has been picked up by the volunteer.`,
        type: 'info',
        related_id: donation.id,
        related_type: 'donation'
      });

      // Notify food bank if assigned
      if (donation.foodbank_id) {
        await Notification.create({
          user_id: donation.foodbank_id,
          title: 'Donation In Transit',
          message: `The donation "${donation.title}" is on its way to your food bank.`,
          type: 'info',
          related_id: donation.id,
          related_type: 'donation'
        });
      }

      // Send real-time notifications
      if (req.app.get('io')) {
        const io = req.app.get('io');

        io.to(`user-${donation.donor_id}`).emit('notification', {
          title: 'Donation Picked Up',
          message: `Your donation "${donation.title}" has been picked up by the volunteer.`,
          type: 'info',
          related_id: donation.id,
          related_type: 'donation',
          created_at: new Date().toISOString()
        });

        if (donation.foodbank_id) {
          io.to(`user-${donation.foodbank_id}`).emit('notification', {
            title: 'Donation In Transit',
            message: `The donation "${donation.title}" is on its way to your food bank.`,
            type: 'info',
            related_id: donation.id,
            related_type: 'donation',
            created_at: new Date().toISOString()
          });
        }
      }
    } else if (status === 'completed') {
      // Notify donor
      await Notification.create({
        user_id: donation.donor_id,
        title: 'Donation Completed',
        message: `Your donation "${donation.title}" has been successfully delivered.`,
        type: 'success',
        related_id: donation.id,
        related_type: 'donation'
      });

      // Notify food bank if assigned
      if (donation.foodbank_id) {
        await Notification.create({
          user_id: donation.foodbank_id,
          title: 'Donation Delivered',
          message: `The donation "${donation.title}" has been successfully delivered to your food bank.`,
          type: 'success',
          related_id: donation.id,
          related_type: 'donation'
        });
      }

      // Send real-time notifications
      if (req.app.get('io')) {
        const io = req.app.get('io');

        io.to(`user-${donation.donor_id}`).emit('notification', {
          title: 'Donation Completed',
          message: `Your donation "${donation.title}" has been successfully delivered.`,
          type: 'success',
          related_id: donation.id,
          related_type: 'donation',
          created_at: new Date().toISOString()
        });

        if (donation.foodbank_id) {
          io.to(`user-${donation.foodbank_id}`).emit('notification', {
            title: 'Donation Delivered',
            message: `The donation "${donation.title}" has been successfully delivered to your food bank.`,
            type: 'success',
            related_id: donation.id,
            related_type: 'donation',
            created_at: new Date().toISOString()
          });
        }
      }
    }

    res.json(updatedDonation);
  } catch (error) {
    serverError(res, error);
  }
};