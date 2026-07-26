const asyncHandler = require("express-async-handler");
const List = require("../models/listModel");
const Category = require("../models/categoryModel");
const Lead = require("../models/leadModel");
const {
  resolveTenantScope,
  scopedFilter,
  handleScopeError,
} = require("../utils/tenantScope");

/**
 * @desc Get all lists/views for a category
 * @route GET /api/lists/category/:categoryId
 * @access Private
 */
const getCategoryLists = asyncHandler(async (req, res) => {
  const { categoryId } = req.params;

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  // Verify category exists
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to target agency
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Unauthorized: Voice agent does not belong to this agency" });
  }

  // Get all lists for this category and target user
  const lists = await List.find(scopedFilter(scope, { category: categoryId }))
    .sort({ order: 1, createdAt: 1 })
    .populate("category", "category type");

  // Calculate lead counts for each list
  const listsWithCounts = await Promise.all(
    lists.map(async (list) => {
      const count = await getListLeadCount(list, targetAgencyId, targetUser._id);
      return {
        ...list.toObject(),
        leadCount: count,
      };
    })
  );

  return res.status(200).json({
    lists: listsWithCounts,
  });
});

/**
 * @desc Create a new list/view
 * @route POST /api/lists
 * @access Private
 */
const createList = asyncHandler(async (req, res) => {
  const { name, categoryId, type, filters, isDefault } = req.body;

  if (!name || !categoryId || !filters) {
    return res.status(400).json({ message: "Name, voice agent, and filters are required" });
  }

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  // Verify category exists
  const category = await Category.findById(categoryId);
  if (!category) {
    return res.status(404).json({ message: "Voice agent not found" });
  }

  // Verify category belongs to target agency
  if (category.agencyId.toString() !== targetAgencyId.toString()) {
    return res.status(403).json({ message: "Unauthorized: Voice agent does not belong to this agency" });
  }

  // Check if default list already exists
  if (isDefault) {
    const existingDefault = await List.findOne(
      scopedFilter(scope, { category: categoryId, isDefault: true })
    );
    if (existingDefault) {
      return res.status(400).json({ message: "Default list already exists for this voice agent" });
    }
  }

  // Create list
  const list = await List.create({
    name,
    category: categoryId,
    // Ownership comes from the resolved scope, never from the request body.
    user: scope.userId,
    agencyId: scope.agencyId,
    type: type || "dynamic",
    filters,
    isDefault: isDefault || false,
    order: 0,
  });

  // Calculate initial lead count
  const leadCount = await getListLeadCount(list, targetAgencyId, targetUser._id);
  list.leadCount = leadCount;
  await list.save();

  return res.status(201).json({
    message: "List created successfully",
    list: {
      ...list.toObject(),
      leadCount,
    },
  });
});

/**
 * @desc Update a list/view
 * @route PUT /api/lists/:listId
 * @access Private
 */
const updateList = asyncHandler(async (req, res) => {
  const { listId } = req.params;
  const { name, filters, type, order } = req.body;

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }
  const targetUser = scope.actingUser;
  const targetAgencyId = scope.agencyId;

  // Scope is part of the lookup rather than a post-fetch check, so another
  // tenant's list can never be loaded in the first place.
  const list = await List.findOne(scopedFilter(scope, { _id: listId }));
  if (!list) {
    return res.status(404).json({ message: "List not found" });
  }

  // Update fields
  if (name) list.name = name;
  if (filters) list.filters = filters;
  if (type) list.type = type;
  if (order !== undefined) list.order = order;

  // Recalculate lead count if filters changed
  if (filters) {
    list.leadCount = await getListLeadCount(list, targetAgencyId, targetUser._id);
  }

  await list.save();

  return res.status(200).json({
    message: "List updated successfully",
    list,
  });
});

/**
 * @desc Delete a list/view
 * @route DELETE /api/lists/:listId
 * @access Private
 */
const deleteList = asyncHandler(async (req, res) => {
  const { listId } = req.params;

  // Resolve who we are acting as and which agency's data is in scope.
  let scope;
  try {
    scope = await resolveTenantScope(req);
  } catch (err) {
    return handleScopeError(err, res);
  }

  // Scope is part of the lookup rather than a post-fetch check, so another
  // tenant's list can never be loaded in the first place.
  const list = await List.findOne(scopedFilter(scope, { _id: listId }));
  if (!list) {
    return res.status(404).json({ message: "List not found" });
  }

  // Cannot delete default list
  if (list.isDefault) {
    return res.status(400).json({ message: "Cannot delete default list" });
  }

  await List.findOneAndDelete(scopedFilter(scope, { _id: listId }));

  return res.status(200).json({
    message: "List deleted successfully",
  });
});

/**
 * Helper function to calculate lead count for a list based on filters
 */
async function getListLeadCount(list, agencyId, userId) {
  try {
    // Build query from filters
    const query = buildQueryFromFilters(list.filters, list.category, agencyId, userId);
    
    // Count matching leads
    const count = await Lead.countDocuments(query);
    return count;
  } catch (error) {
    console.error("Error calculating list lead count:", error);
    return 0;
  }
}

/**
 * Helper function to build MongoDB query from filter configuration
 */
function buildQueryFromFilters(filters, categoryId, agencyId, userId) {
  const query = {
    agencyId: agencyId,
    category: categoryId,
    user: userId, // Filter by user for multi-tenancy
  };

  if (!filters || !filters.conditions) {
    return query;
  }

  // Process filter conditions
  // This is a simplified version - full implementation would handle AND/OR groups
  const conditions = filters.conditions || [];
  
  // Track if we need to use $and for combining multiple $or/$nor conditions
  const orConditions = [];
  const norConditions = [];
  
  conditions.forEach((condition) => {
    const { field, operator, value } = condition;
    
    // Skip if value is empty/null/undefined
    if (value === null || value === undefined || value === "") {
      return;
    }
    
    // Determine if this is a select/enum field that needs case-insensitive exact matching
    const isSelectField = field.toLowerCase().includes('status') || 
                         field.toLowerCase().includes('outcome') || 
                         field.toLowerCase().includes('stage') ||
                         field.toLowerCase() === 'housingtype' ||
                         field === 'leadStage' ||
                         field === 'currentStatus' ||
                         field === 'finalOutcome';
    
    switch (operator) {
      case "equals":
        // For select/enum fields, use case-insensitive regex matching
        // For other fields, use exact match
        if (isSelectField) {
          query[field] = { $regex: new RegExp(`^${value}$`, 'i') };
        } else {
          query[field] = value;
        }
        break;
      case "contains":
        query[field] = { $regex: value, $options: "i" };
        break;
      case "is_empty":
        query[field] = { $in: [null, ""] };
        break;
      case "is_not_empty":
        query[field] = { $nin: [null, ""] };
        break;
      case "greater_than":
        query[field] = { $gt: value };
        break;
      case "less_than":
        query[field] = { $lt: value };
        break;
      case "in":
        // For select fields with case-insensitive matching, collect $or conditions
        if (isSelectField && Array.isArray(value) && value.length > 0) {
          orConditions.push(...value.map(v => ({ [field]: { $regex: new RegExp(`^${v}$`, 'i') } })));
        } else {
          query[field] = { $in: Array.isArray(value) ? value : [value] };
        }
        break;
      case "not_in":
        // For select fields, collect $nor conditions
        if (isSelectField && Array.isArray(value) && value.length > 0) {
          norConditions.push(...value.map(v => ({ [field]: { $regex: new RegExp(`^${v}$`, 'i') } })));
        } else {
          query[field] = { $nin: Array.isArray(value) ? value : [value] };
        }
        break;
      // Add more operators as needed
    }
  });
  
  // Add collected $or and $nor conditions to query
  if (orConditions.length > 0) {
    query.$or = orConditions;
  }
  if (norConditions.length > 0) {
    query.$nor = norConditions;
  }

  return query;
}

module.exports = {
  getCategoryLists,
  createList,
  updateList,
  deleteList,
  getListLeadCount,
  buildQueryFromFilters,
};
