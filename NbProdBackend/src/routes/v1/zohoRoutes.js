const express = require('express');
const router = express.Router();
const tokenHandler = require('../../middlewares/validateTokenHandler');
const {
  handleCallback,
  checkStatus,
  disconnect,
  fetchLeads,
  initiateAuth,
  connectSelfClient,
  getLeadSchema,
  saveSchemaMappings,
  getSchemaMappings,
  handleSyncLeads,
} = require('../../controllers/zohoController');

// Zoho CRM integration routes
router.post('/callback', tokenHandler, handleCallback);
router.get('/status', tokenHandler, checkStatus);
router.get('/schema', tokenHandler, getLeadSchema);
router.get('/get-mappings', tokenHandler, getSchemaMappings);
router.post('/disconnect', tokenHandler, disconnect);
router.post('/save-mappings', tokenHandler, saveSchemaMappings);
router.get('/leads', tokenHandler, fetchLeads);
router.post('/initiate-auth', tokenHandler, initiateAuth);
router.post('/connect-self-client', tokenHandler, connectSelfClient);
router.post('/sync-leads', tokenHandler, handleSyncLeads);
module.exports = router;
