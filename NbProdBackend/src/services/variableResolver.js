/**
 * Variable Resolver Service
 * Resolves template variables like {{lead.firstName}} with actual lead data
 */

/**
 * Resolve all variables in a template string
 * @param {string} template - Template string with variables
 * @param {object} context - Context object containing lead, user, etc.
 * @returns {string} - Resolved template string
 */
function resolveTemplate(template, context = {}) {
  if (!template || typeof template !== 'string') {
    return template;
  }
  
  const { lead = {}, user = {}, context: triggerContext = {} } = context;
  
  // Regular expression to match {{variable}} patterns
  const variableRegex = /\{\{([^}]+)\}\}/g;
  
  return template.replace(variableRegex, (match, variable) => {
    // Trim whitespace
    variable = variable.trim();
    
    // Handle default values: {{lead.firstName | 'Friend'}}
    const [varPath, defaultValue] = variable.split('|').map(v => v.trim());
    
    // Resolve the variable
    const value = resolveVariable(varPath, { lead, user, context: triggerContext });
    
    // Return value or default
    if (value !== undefined && value !== null && value !== '') {
      return value;
    } else if (defaultValue) {
      // Remove quotes from default value
      return defaultValue.replace(/^['"]|['"]$/g, '');
    }
    
    return '';
  });
}

/**
 * Resolve a single variable path
 * @param {string} varPath - Variable path like 'lead.firstName'
 * @param {object} context - Context object
 * @returns {*} - Resolved value
 */
function resolveVariable(varPath, context) {
  // Check for transformation functions
  const transformMatch = varPath.match(/^(\w+)\(([^)]+)\)$/);
  if (transformMatch) {
    const [, funcName, innerPath] = transformMatch;
    const value = getNestedValue(innerPath, context);
    return applyTransformation(value, funcName);
  }
  
  // Resolve nested path
  return getNestedValue(varPath, context);
}

/**
 * Get nested value from object using dot notation
 * @param {string} path - Path like 'lead.firstName' or 'lead.customFields.budget'
 * @param {object} obj - Object to extract value from
 * @returns {*} - Extracted value
 */
function getNestedValue(path, obj) {
  return path.split('.').reduce((current, key) => {
    if (current && typeof current === 'object') {
      return current[key];
    }
    return undefined;
  }, obj);
}

/**
 * Apply transformation function to value
 * @param {*} value - Value to transform
 * @param {string} funcName - Function name
 * @returns {*} - Transformed value
 */
function applyTransformation(value, funcName) {
  if (value === undefined || value === null) {
    return value;
  }
  
  const valueStr = String(value);
  
  switch (funcName.toLowerCase()) {
    case 'uppercase':
      return valueStr.toUpperCase();
      
    case 'lowercase':
      return valueStr.toLowerCase();
      
    case 'capitalize':
      return valueStr.charAt(0).toUpperCase() + valueStr.slice(1).toLowerCase();
      
    case 'formatdate':
      // Basic date formatting - can be enhanced
      try {
        const date = new Date(value);
        return date.toLocaleDateString('en-US');
      } catch {
        return value;
      }
      
    case 'formatphone':
      // Basic phone formatting - can be enhanced
      return valueStr.replace(/\D/g, '').replace(/(\d{3})(\d{3})(\d{4})/, '($1) $2-$3');
      
    default:
      return value;
  }
}

/**
 * Resolve variable mapping for template
 * @param {array} variableMapping - Array of variable mappings
 * @param {object} context - Context object
 * @returns {object} - Resolved variable values
 */
function resolveVariableMapping(variableMapping, context) {
  if (!Array.isArray(variableMapping)) {
    return {};
  }
  
  const resolved = {};
  
  variableMapping.forEach(mapping => {
    const { templateVariable, leadField, defaultValue, transform } = mapping;
    
    if (!templateVariable) return;
    
    // Resolve the lead field
    let value = resolveVariable(leadField, context);
    
    // Apply transformation if specified
    if (transform && transform !== 'none') {
      value = applyTransformation(value, transform);
    }
    
    // Use default value if needed
    if ((value === undefined || value === null || value === '') && defaultValue) {
      value = defaultValue;
    }
    
    resolved[templateVariable] = value || '';
  });
  
  return resolved;
}

/**
 * Build template parameters array for WhatsApp (positional variables)
 * @param {object} resolvedVariables - Resolved variable object
 * @returns {array} - Array of values in order
 */
function buildWhatsAppParams(resolvedVariables) {
  if (!resolvedVariables || typeof resolvedVariables !== 'object') {
    return [];
  }
  
  // Extract numeric positions and sort
  const positions = Object.keys(resolvedVariables)
    .filter(key => /^\d+$/.test(key))
    .map(Number)
    .sort((a, b) => a - b);
  
  return positions.map(pos => resolvedVariables[String(pos)]);
}

module.exports = {
  resolveTemplate,
  resolveVariable,
  resolveVariableMapping,
  buildWhatsAppParams,
  applyTransformation
};
