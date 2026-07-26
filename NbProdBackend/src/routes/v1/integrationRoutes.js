const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  getIntegrations,
  connectProvider,
  testConnection,
  testCredentials,
  syncTemplates,
  updateProvider,
  deleteProvider,
  getTemplates,
  createManualTemplate,
  updateManualTemplate,
  deleteManualTemplate,
  deleteTemplate
} = require('../../controllers/integrationController');

// All routes are protected
router.use(tokenHandler);

// Integration routes
router.get('/', getIntegrations);
router.post('/connect', connectProvider);
router.post('/test-credentials', testCredentials);
router.put('/:id', updateProvider);
router.delete('/:id', deleteProvider);
router.post('/:id/test', testConnection);
router.post('/:id/sync-templates', syncTemplates);

// Template routes (shared - for creating/managing templates)
router.get('/templates', getTemplates); // Get all templates (filtered by providerId/type)
router.post('/templates/manual', createManualTemplate); // Create manual template
router.put('/templates/manual/:id', updateManualTemplate); // Update manual template
router.delete('/templates/manual/:id', deleteManualTemplate); // Delete manual template
// Note: Provider-specific routes are in emailIntegrationRoutes.js and whatsappIntegrationRoutes.js
// Use /api/integrations/email/templates/* for email providers
// Use /api/integrations/whatsapp/templates/* for WhatsApp providers

module.exports = router;
