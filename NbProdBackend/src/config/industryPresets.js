/**
 * Industry presets.
 *
 * A voice agent created without a preset inherits the platform's generic lead
 * fields and outcomes, which are the same for a property developer and a
 * diagnostics lab. These presets seed a voice agent with the fields its business
 * actually captures and the outcomes its callers actually reach, so a new
 * workspace is useful immediately instead of after an hour of schema editing.
 *
 * Presets are a STARTING POINT. Everything they create is editable afterwards
 * through the normal schema and outcome screens — nothing here is locked.
 *
 * Shapes mirror:
 *   fields   → categoryLeadSchemaConfigModel.fields
 *   outcomes → outcomeDefinitionModel.outcomes
 */

// Fields every voice CRM needs, regardless of industry. Presets append to these.
const BASE_FIELDS = [
  { fieldName: "firstName", displayName: "First Name", fieldType: "text", isRequired: false, isVisible: true, order: 1 },
  { fieldName: "lastName", displayName: "Last Name", fieldType: "text", isRequired: false, isVisible: true, order: 2 },
  { fieldName: "phone", displayName: "Phone", fieldType: "phone", isRequired: true, isVisible: true, order: 3 },
  { fieldName: "email", displayName: "Email", fieldType: "email", isRequired: false, isVisible: true, order: 4 },
];

// Outcomes that mean the same thing everywhere. Presets append industry ones.
const BASE_OUTCOMES = [
  { internalName: "call_back_later", displayName: "Call Back Later", description: "Asked to be contacted at another time.", requiresFollowUp: true, marksAsCompleted: false, marksAsDND: false, countsAsQualified: false, order: 90 },
  { internalName: "not_interested", displayName: "Not Interested", description: "Declined. No further interest.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 91 },
  { internalName: "dnd", displayName: "Do Not Call", description: "Asked not to be contacted again.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: true, countsAsQualified: false, order: 92 },
  { internalName: "tried_reaching", displayName: "Tried Reaching", description: "No answer after all attempts.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 93 },
];

/** Append base fields after a preset's own, renumbering order. */
const withBase = (fields) =>
  [...BASE_FIELDS, ...fields.map((f, i) => ({ ...f, order: BASE_FIELDS.length + i + 1 }))];

const withBaseOutcomes = (outcomes) => [...outcomes, ...BASE_OUTCOMES];

const INDUSTRY_PRESETS = [
  {
    id: "real_estate",
    label: "Real Estate",
    description: "Property enquiries, site visits and budget qualification.",
    fields: withBase([
      { fieldName: "budget", displayName: "Budget", fieldType: "number", isVisible: true, callVariable: true },
      { fieldName: "propertyType", displayName: "Property Type", fieldType: "select", isVisible: true, callVariable: true, options: ["Apartment", "Villa", "Plot", "Commercial"] },
      { fieldName: "configuration", displayName: "Configuration", fieldType: "select", isVisible: true, options: ["1 BHK", "2 BHK", "3 BHK", "4+ BHK"] },
      { fieldName: "preferredLocation", displayName: "Preferred Location", fieldType: "text", isVisible: true, callVariable: true },
      { fieldName: "possessionTimeline", displayName: "Possession Timeline", fieldType: "select", isVisible: true, options: ["Ready to move", "Within 6 months", "6-12 months", "Over a year"] },
      { fieldName: "siteVisitDate", displayName: "Site Visit Date", fieldType: "datetime", isVisible: true },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "site_visit_booked", displayName: "Site Visit Booked", description: "Agreed to visit the property; date captured.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "budget_mismatch", displayName: "Budget Mismatch", description: "Interested but the budget does not fit inventory.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 2 },
      { internalName: "already_bought", displayName: "Already Bought", description: "Has already purchased elsewhere.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 3 },
    ]),
  },
  {
    id: "education",
    label: "Education & Coaching",
    description: "Course enquiries, counselling calls and admissions.",
    fields: withBase([
      { fieldName: "courseInterest", displayName: "Course of Interest", fieldType: "text", isVisible: true, callVariable: true },
      { fieldName: "qualification", displayName: "Highest Qualification", fieldType: "text", isVisible: true },
      { fieldName: "preferredMode", displayName: "Preferred Mode", fieldType: "select", isVisible: true, options: ["Online", "Offline", "Hybrid"] },
      { fieldName: "intakeTerm", displayName: "Intake", fieldType: "text", isVisible: true },
      { fieldName: "counsellingSlot", displayName: "Counselling Slot", fieldType: "datetime", isVisible: true },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "counselling_booked", displayName: "Counselling Booked", description: "Counselling session scheduled.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "admission_confirmed", displayName: "Admission Confirmed", description: "Confirmed enrolment.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: true, order: 2 },
      { internalName: "fee_concern", displayName: "Fee Concern", description: "Interested but blocked on fees.", requiresFollowUp: true, marksAsCompleted: false, marksAsDND: false, countsAsQualified: false, order: 3 },
    ]),
  },
  {
    id: "healthcare",
    label: "Healthcare & Clinics",
    description: "Appointment booking, reminders and follow-ups.",
    fields: withBase([
      { fieldName: "department", displayName: "Department", fieldType: "text", isVisible: true, callVariable: true },
      { fieldName: "preferredDoctor", displayName: "Preferred Doctor", fieldType: "text", isVisible: true },
      { fieldName: "appointmentDate", displayName: "Appointment", fieldType: "datetime", isVisible: true },
      { fieldName: "visitType", displayName: "Visit Type", fieldType: "select", isVisible: true, options: ["First visit", "Follow-up", "Diagnostic"] },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "appointment_booked", displayName: "Appointment Booked", description: "Appointment scheduled.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "appointment_rescheduled", displayName: "Rescheduled", description: "Moved an existing appointment.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 2 },
      { internalName: "already_treated", displayName: "Already Treated", description: "Sought treatment elsewhere.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 3 },
    ]),
  },
  {
    id: "insurance",
    label: "Insurance",
    description: "Policy enquiries, renewals and premium quotes.",
    fields: withBase([
      { fieldName: "policyType", displayName: "Policy Type", fieldType: "select", isVisible: true, callVariable: true, options: ["Health", "Life", "Motor", "Travel", "Home"] },
      { fieldName: "existingPolicy", displayName: "Has Existing Policy", fieldType: "boolean", isVisible: true },
      { fieldName: "renewalDate", displayName: "Renewal Date", fieldType: "date", isVisible: true, callVariable: true },
      { fieldName: "sumAssured", displayName: "Sum Assured", fieldType: "number", isVisible: true },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "quote_requested", displayName: "Quote Requested", description: "Asked for a premium quote.", requiresFollowUp: true, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "renewal_confirmed", displayName: "Renewal Confirmed", description: "Agreed to renew.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: true, order: 2 },
      { internalName: "already_covered", displayName: "Already Covered", description: "Holds cover elsewhere.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 3 },
    ]),
  },
  {
    id: "lending",
    label: "Loans & Financial Services",
    description: "Loan enquiries, eligibility and documentation follow-up.",
    fields: withBase([
      { fieldName: "loanType", displayName: "Loan Type", fieldType: "select", isVisible: true, callVariable: true, options: ["Personal", "Home", "Business", "Vehicle", "Education"] },
      { fieldName: "loanAmount", displayName: "Amount Required", fieldType: "number", isVisible: true, callVariable: true },
      { fieldName: "monthlyIncome", displayName: "Monthly Income", fieldType: "number", isVisible: true },
      { fieldName: "employmentType", displayName: "Employment", fieldType: "select", isVisible: true, options: ["Salaried", "Self-employed", "Business owner"] },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "eligible_interested", displayName: "Eligible & Interested", description: "Meets criteria and wants to proceed.", requiresFollowUp: true, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "docs_pending", displayName: "Documents Pending", description: "Proceeding, waiting on documents.", requiresFollowUp: true, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 2 },
      { internalName: "not_eligible", displayName: "Not Eligible", description: "Does not meet criteria.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 3 },
    ]),
  },
  {
    id: "automotive",
    label: "Automotive",
    description: "Vehicle enquiries, test drives and service reminders.",
    fields: withBase([
      { fieldName: "modelInterest", displayName: "Model of Interest", fieldType: "text", isVisible: true, callVariable: true },
      { fieldName: "fuelType", displayName: "Fuel Type", fieldType: "select", isVisible: true, options: ["Petrol", "Diesel", "CNG", "Electric", "Hybrid"] },
      { fieldName: "testDriveDate", displayName: "Test Drive", fieldType: "datetime", isVisible: true },
      { fieldName: "exchangeVehicle", displayName: "Has Exchange Vehicle", fieldType: "boolean", isVisible: true },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "test_drive_booked", displayName: "Test Drive Booked", description: "Test drive scheduled.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "booking_confirmed", displayName: "Booking Confirmed", description: "Placed a vehicle booking.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: true, order: 2 },
      { internalName: "bought_elsewhere", displayName: "Bought Elsewhere", description: "Already purchased from another dealer.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 3 },
    ]),
  },
  {
    id: "ecommerce",
    label: "E-commerce & D2C",
    description: "Order confirmation, abandoned carts and COD verification.",
    fields: withBase([
      { fieldName: "orderId", displayName: "Order ID", fieldType: "text", isVisible: true, callVariable: true },
      { fieldName: "orderValue", displayName: "Order Value", fieldType: "number", isVisible: true, callVariable: true },
      { fieldName: "paymentMode", displayName: "Payment Mode", fieldType: "select", isVisible: true, options: ["Prepaid", "Cash on delivery"] },
      { fieldName: "deliveryPincode", displayName: "Delivery Pincode", fieldType: "text", isVisible: true },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "order_confirmed", displayName: "Order Confirmed", description: "Confirmed the order.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "order_cancelled", displayName: "Order Cancelled", description: "Asked to cancel.", requiresFollowUp: false, marksAsCompleted: true, marksAsDND: false, countsAsQualified: false, order: 2 },
      { internalName: "address_updated", displayName: "Address Updated", description: "Gave corrected delivery details.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 3 },
    ]),
  },
  {
    id: "general",
    label: "General Sales",
    description: "A neutral starting point you can shape yourself.",
    fields: withBase([
      { fieldName: "company", displayName: "Company", fieldType: "text", isVisible: true, callVariable: true },
      { fieldName: "requirement", displayName: "Requirement", fieldType: "textarea", isVisible: true, callVariable: true },
      { fieldName: "meetingTime", displayName: "Meeting Time", fieldType: "datetime", isVisible: true },
    ]),
    outcomes: withBaseOutcomes([
      { internalName: "meeting_booked", displayName: "Meeting Booked", description: "Agreed to a meeting; time captured.", requiresFollowUp: false, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 1 },
      { internalName: "qualified", displayName: "Qualified", description: "A genuine prospect worth pursuing.", requiresFollowUp: true, marksAsCompleted: false, marksAsDND: false, countsAsQualified: true, order: 2 },
    ]),
  },
];

/** Summary list for pickers — no field/outcome payloads. */
const listIndustryPresets = () =>
  INDUSTRY_PRESETS.map(({ id, label, description, fields, outcomes }) => ({
    id,
    label,
    description,
    fieldCount: fields.length,
    outcomeCount: outcomes.length,
    // A few names so the picker can show what you'd get.
    sampleFields: fields.slice(4, 8).map((f) => f.displayName),
  }));

const getIndustryPreset = (id) => INDUSTRY_PRESETS.find((p) => p.id === id) || null;

module.exports = { INDUSTRY_PRESETS, listIndustryPresets, getIndustryPreset };
