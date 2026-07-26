/**
 * Cal.com Provider Adapter (Disabled - Coming Soon)
 * Placeholder for future Cal.com integration
 */

async function testConnection() {
  return {
    success: false,
    message: 'Cal.com integration is coming soon'
  };
}

async function createEvent() {
  throw new Error('Cal.com integration is not yet available');
}

module.exports = {
  testConnection,
  createEvent
};
