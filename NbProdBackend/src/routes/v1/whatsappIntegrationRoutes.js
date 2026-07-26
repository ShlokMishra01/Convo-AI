const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  updateWhatsAppTemplate,
  updateWhatsAppCampaignConfig,
  getWhatsAppTemplates,
  testWhatsAppTemplate
} = require('../../controllers/whatsappIntegrationController');
const {
  deleteTemplate
} = require('../../controllers/integrationController');

// All routes are protected
router.use(tokenHandler);

// WhatsApp-specific template routes
router.get('/templates', getWhatsAppTemplates);
router.put('/templates/:id', updateWhatsAppTemplate); // Update metadata (category, isActive)
router.put('/templates/:id/config', updateWhatsAppCampaignConfig);
router.post('/templates/:id/test', testWhatsAppTemplate);
router.delete('/templates/:id', deleteTemplate);

module.exports = router;
