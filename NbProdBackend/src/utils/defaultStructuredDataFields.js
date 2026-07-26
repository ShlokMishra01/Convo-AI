/**
 * Default Structured Data Fields
 * These fields are always included in every structured data schema
 * They are essential for call rescheduling functionality
 */

/**
 * Get default reschedule time fields that should always be present
 * These fields are used for parsing callback/reschedule times
 */
function getDefaultRescheduleTimeFields() {
  return [
    {
      fieldName: "call_later_datetime",
      displayName: "Call Back Date & Time",
      dataType: "datetime",
      description: "Exact date and time when the customer wants to be called back (ISO 8601 format). Use this when customer specifies an exact time like 'tomorrow at 2 PM' or 'Monday 9 AM'.",
      required: false,
      order: 999, // High order number so they appear at the end
      options: [],
      validation: {},
    },
    {
      fieldName: "call_later_time_expression",
      displayName: "Call Back Time Expression",
      dataType: "text",
      description: "Relative time expression for callback (e.g., 'after 2 hours', 'in 3 days', 'next Monday'). Use this when customer gives a relative time instead of exact datetime.",
      required: false,
      order: 1000,
      options: [],
      validation: {},
    },
    {
      fieldName: "call_later_time",
      displayName: "Call Back Time (Seconds)",
      dataType: "number",
      description: "Number of seconds from now until callback time. Use this as a fallback if datetime or expression cannot be determined.",
      required: false,
      order: 1001,
      options: [],
      validation: {
        min: 0,
      },
    },
  ];
}

/**
 * Merge user-defined fields with default reschedule time fields
 * Ensures default fields are always present unless explicitly removed
 * @param {Array} userFields - Fields defined by user
 * @returns {Array} - Merged fields array with defaults included
 */
function mergeWithDefaultFields(userFields = []) {
  const defaultFields = getDefaultRescheduleTimeFields();
  const defaultFieldNames = defaultFields.map(f => f.fieldName);
  
  // Filter out any user fields that conflict with default field names
  const userFieldsFiltered = userFields.filter(f => !defaultFieldNames.includes(f.fieldName));
  
  // Merge: user fields first, then default fields
  return [...userFieldsFiltered, ...defaultFields];
}

/**
 * Check if a field is a default reschedule time field
 * @param {string} fieldName - Field name to check
 * @returns {boolean}
 */
function isDefaultRescheduleField(fieldName) {
  const defaultFields = getDefaultRescheduleTimeFields();
  return defaultFields.some(f => f.fieldName === fieldName);
}

module.exports = {
  getDefaultRescheduleTimeFields,
  mergeWithDefaultFields,
  isDefaultRescheduleField,
};
