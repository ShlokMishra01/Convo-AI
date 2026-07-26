const mongoose = require('mongoose');
require('dotenv').config();
const dbConnection = require('../config/dbConnection');
const ProviderConfig = require('../models/providerConfigModel');
const CommunicationProvider = require('../models/communicationProviderModel');

/**
 * Seed default AiSensy provider configuration
 */
async function seedAiSensyConfig() {
  try {
    await dbConnection();
    console.log('Connected to database');

    // Find all AiSensy providers
    const aisensyProviders = await CommunicationProvider.find({ provider: 'aisensy' });

    if (aisensyProviders.length === 0) {
      console.log('No AiSensy providers found. Skipping config seeding.');
      return;
    }

    console.log(`Found ${aisensyProviders.length} AiSensy provider(s)`);

    for (const provider of aisensyProviders) {
      // Check if config already exists
      const existingConfig = await ProviderConfig.findOne({ providerId: provider._id });

      if (existingConfig) {
        console.log(`Config already exists for provider ${provider._id}. Skipping...`);
        continue;
      }

      // Create default AiSensy configuration
      const defaultConfig = {
        providerId: provider._id,
        providerName: 'aisensy',
        fieldMappings: {
          apiKey: {
            type: 'credential',
            credentialField: 'apiKey',
            required: true
          },
          campaignName: {
            type: 'template_name',
            required: true
          },
          destination: {
            type: 'lead_field',
            field: 'phone',
            required: true,
            transform: 'format_phone'
          },
          userName: {
            type: 'computed',
            expression: '{{lead.firstName}} {{lead.lastName}}',
            defaultValue: 'Customer',
            required: true
          },
          source: {
            type: 'static',
            value: 'aicall1',
            required: false
          },
          templateParams: {
            type: 'template_variables_array'
          },
          tags: {
            type: 'static',
            value: []
          },
          attributes: {
            type: 'static',
            value: {}
          }
        },
        templateParamsMapping: [
          {
            position: 1,
            leadField: 'firstName',
            expression: '{{lead.firstName}} {{lead.lastName}}',
            transform: 'concat',
            transformArgs: ['firstName', 'lastName'],
            defaultValue: ''
          }
        ],
        mediaConfig: {
          enabled: true,
          structure: {
            url: {
              source: 'lead_field',
              leadField: 'mediaUrl',
              required: false,
              defaultValue: ''
            },
            filename: {
              source: 'lead_field',
              leadField: 'mediaFilename',
              required: false,
              defaultValue: ''
            }
          },
          validation: {
            allowedTypes: ['image', 'video', 'document'],
            maxSize: '10MB',
            requiredFormats: ['jpg', 'png', 'mp4', 'pdf']
          }
        },
        defaultPayload: {
          media: {
            url: '',
            filename: ''
          },
          tags: [],
          attributes: {}
        },
        variableExtraction: {
          pattern: '{{1}}',
          positionBased: true
        }
      };

      const config = await ProviderConfig.create(defaultConfig);
      console.log(`✅ Created config for provider ${provider._id} (${provider.displayName})`);
    }

    console.log('\n✅ AiSensy config seeding completed!');
    process.exit(0);
  } catch (error) {
    console.error('❌ Error seeding AiSensy config:', error);
    process.exit(1);
  }
}

// Run if called directly
if (require.main === module) {
  seedAiSensyConfig();
}

module.exports = { seedAiSensyConfig };
