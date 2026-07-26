const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler.js');
const {
    getAllLeads,
    getLeadsByPipeline,
    getLeadDetails,
    createLead,
    updateLead,
    deleteLeads,
    bulkAssignLeads,
    bulkUpdateLeads,
    getLeadStats,
    getDNDNumbers,
    dndNumber,
    addBulkDnd,
    removeFromDnd,
    retryCall,
    createBulkLeads,
    exportLeads,
    addActivity,
    getActivityLogs,
    updateActivity,
    deleteActivity,
    getBookedLeadsForDate,
    getBookedLeadsForRange,
    getDistinctSubStages,
} = require('../../controllers/leadController');
const { getQueueProcessorStatus } = require('../../services/queueService');

// All routes are protected


router.get('/get-leads', tokenHandler, getAllLeads);
router.get('/stats', tokenHandler, getLeadStats);
router.get('/by-pipeline', tokenHandler, getLeadsByPipeline)
router.get('/get-leadDetails/:leadId', tokenHandler, getLeadDetails);

router.post('/add-lead', tokenHandler, createLead);
router.patch('/update-lead/:leadId', tokenHandler, updateLead);
router.delete('/delete-leads', tokenHandler, deleteLeads);
router.post('/bulk-assign', tokenHandler, bulkAssignLeads);
router.post('/bulk-update', tokenHandler, bulkUpdateLeads);

router.get('/get-dnd-numbers', tokenHandler, getDNDNumbers);
router.post('/dnd-number', tokenHandler, dndNumber);
router.post('/add-bulk-dnd', tokenHandler, addBulkDnd);
router.delete('/remove-from-dnd', tokenHandler, removeFromDnd);

router.post('/retry-call', tokenHandler, retryCall);

router.post('/log-activity', tokenHandler, addActivity);
router.get('/get-activity-logs/:leadId', tokenHandler, getActivityLogs);
router.get('/booked-for-date', tokenHandler, getBookedLeadsForDate);
router.get('/booked-for-range', tokenHandler, getBookedLeadsForRange);
router.patch('/update-activity/:activityId', tokenHandler, updateActivity);
router.delete('/delete-activity/:activityId', tokenHandler, deleteActivity);


router.post('/bulk-leads', tokenHandler, createBulkLeads);

// Distinct subStage values for "Current Status" filter dropdown
router.get('/distinct-substages', tokenHandler, getDistinctSubStages);


router.get('/queue-status', tokenHandler, (req, res) => {
    const status = getQueueProcessorStatus();
    res.status(200).json({
        success: true,
        data: status
    });
});


// Export leads route
router.post('/export', tokenHandler, exportLeads);

// router.route('/:id')
//     .get(getLead)
//     .put(updateLeadStatus);

module.exports = router;