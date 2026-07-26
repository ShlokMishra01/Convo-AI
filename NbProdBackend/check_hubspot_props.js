// Quick script to check HubSpot property metadata
require('dotenv').config();
const fetchWithTimeout = require('./src/utils/fetchWithTimeout');
const { decrypt } = require('./src/utils/encryption');
const mongoose = require('mongoose');

async function main() {
  await mongoose.connect(process.env.MONGO_URI);
  
  // Get connection
  const LeadSourceConnection = require('./src/models/LeadSourceConnection');
  const connection = await LeadSourceConnection.findOne({ provider: 'hubspot', status: 'connected' });
  
  if (!connection) {
    console.log('No HubSpot connection found');
    process.exit(1);
  }
  
  const accessToken = decrypt(connection.credentials.accessToken);
  
  const res = await fetchWithTimeout(
    'https://api.hubapi.com/crm/v3/properties/contacts',
    {
      headers: { 
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    }
  );
  
  const data = await res.json();
  const props = data.results || [];
  
  console.log(`\nTotal properties: ${props.length}\n`);
  
  // Show phone-related properties
  console.log('=== PHONE-RELATED PROPERTIES ===');
  const phoneProps = props.filter(p => 
    p.name.includes('phone') || p.name.includes('mobile') || p.fieldType === 'phonenumber'
  );
  for (const p of phoneProps) {
    console.log(`  name: ${p.name}`);
    console.log(`  label: ${p.label}`);
    console.log(`  groupName: ${p.groupName}`);
    console.log(`  hidden: ${p.hidden}`);
    console.log(`  fieldType: ${p.fieldType}`);
    console.log(`  calculated: ${p.calculated}`);
    console.log('---');
  }
  
  // Show all unique groupNames
  console.log('\n=== ALL GROUP NAMES ===');
  const groups = {};
  for (const p of props) {
    if (!groups[p.groupName]) groups[p.groupName] = { total: 0, visible: 0, names: [] };
    groups[p.groupName].total++;
    if (!p.hidden) {
      groups[p.groupName].visible++;
      groups[p.groupName].names.push(p.name);
    }
  }
  for (const [g, info] of Object.entries(groups)) {
    console.log(`  ${g}: ${info.visible} visible / ${info.total} total`);
    if (info.visible <= 30) {
      console.log(`    Names: ${info.names.join(', ')}`);
    }
  }
  
  // Show contactinformation group, non-hidden
  console.log('\n=== CONTACTINFORMATION (non-hidden) ===');
  const contactInfo = props.filter(p => p.groupName === 'contactinformation' && !p.hidden);
  for (const p of contactInfo) {
    console.log(`  ${p.name} -> "${p.label}" (fieldType: ${p.fieldType})`);
  }
  
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(1); });
