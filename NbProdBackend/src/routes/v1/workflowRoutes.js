const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  getWorkflows,
  getWorkflow,
  createWorkflow,
  updateWorkflow,
  deleteWorkflow,
  activateWorkflow,
  deactivateWorkflow,
  cloneWorkflow,
  getWorkflowExecutions,
  testWorkflow,
  testWebhookConfig
} = require('../../controllers/workflowController');

// All routes are protected
router.use(tokenHandler);

// Calendar stats (must be before /:id routes to avoid route conflicts)
const { getCalendarStats } = require('../../controllers/calendarStatsController');
router.get('/calendar-stats', getCalendarStats);

// Webhook test route — must be before /:id routes to avoid being swallowed by the param
router.post('/test-webhook', testWebhookConfig);

// Workflow CRUD routes
router.get('/', getWorkflows);
router.post('/', createWorkflow);
router.get('/:id', getWorkflow);
router.put('/:id', updateWorkflow);
router.delete('/:id', deleteWorkflow);

// Workflow action routes
router.post('/:id/activate', activateWorkflow);
router.post('/:id/deactivate', deactivateWorkflow);
router.post('/:id/clone', cloneWorkflow);
router.post('/:id/test', testWorkflow);

// Execution routes
router.get('/:id/executions', getWorkflowExecutions);

module.exports = router;
