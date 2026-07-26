const asyncHandler = require('express-async-handler');
const WorkflowExecution = require('../models/workflowExecutionModel');
const User = require('../models/userModel');

/**
 * Get calendar event statistics for a provider
 * @route GET /api/workflows/calendar-stats
 */
const getCalendarStats = asyncHandler(async (req, res) => {
  const { providerId } = req.query;
  const { email, agencyId, activeUserId, activeAgencyId, role, isSuperAdmin } = req.body.user;
  
  if (!providerId) {
    return res.status(400).json({ message: 'Provider ID is required' });
  }

  // Determine target user and agency
  let targetUser;
  if (activeUserId && (role === 'agency_owner' || role === 'super_admin')) {
    targetUser = await User.findById(activeUserId);
  } else if (isSuperAdmin && activeAgencyId) {
    targetUser = await User.findOne({ agencyId: activeAgencyId, role: 'agency_owner' });
  } else {
    targetUser = await User.findOne({ email });
  }
  
  if (!targetUser) {
    return res.status(404).json({ message: 'User not found' });
  }

  const targetAgencyId = isSuperAdmin && activeAgencyId ? activeAgencyId : (agencyId || targetUser.agencyId);
  
  // Find all workflow executions with calendar events for this provider
  const executions = await WorkflowExecution.find({
    agencyId: targetAgencyId,
    'actions.type': 'create_calendar_event',
    'actions.result.eventId': { $exists: true }
  })
    .select('actions completedAt')
    .lean();

  // Filter actions for this provider and count events
  let eventsCreated = 0;
  let lastEventCreated = null;

  executions.forEach(execution => {
    execution.actions.forEach(action => {
      if (action.type === 'create_calendar_event' && 
          action.result?.eventId) {
        // Check if providerId matches (could be in action or result)
        const actionProviderId = action.providerId?.toString() || action.result?.providerId?.toString();
        if (actionProviderId === providerId) {
          eventsCreated++;
          if (action.completedAt) {
            const actionDate = new Date(action.completedAt);
            if (!lastEventCreated || actionDate > new Date(lastEventCreated)) {
              lastEventCreated = action.completedAt;
            }
          }
        }
      }
    });
  });

  res.status(200).json({
    success: true,
    eventsCreated,
    lastEventCreated
  });
});

module.exports = {
  getCalendarStats
};
