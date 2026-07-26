const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  updateEmailTemplate,
  updateEmailCampaignConfig,
  getEmailTemplates,
  testEmailTemplate,
  getEmailTemplateDetails
} = require('../../controllers/emailIntegrationController');
const {
  deleteTemplate
} = require('../../controllers/integrationController');

// All routes are protected
router.use(tokenHandler);

// Email-specific template routes
router.get('/templates', getEmailTemplates);
router.put('/templates/:id', updateEmailTemplate); // Update metadata (category, isActive)
router.put('/templates/:id/config', updateEmailCampaignConfig);
router.post('/templates/:id/test', testEmailTemplate);
router.get('/templates/:id/details', getEmailTemplateDetails);
router.delete('/templates/:id', deleteTemplate);

module.exports = router;
