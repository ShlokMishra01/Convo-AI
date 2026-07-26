const asyncHandler = require('express-async-handler');
const mongoose = require('mongoose');
const Category = require('../models/categoryModel');
const CategoryLeadSchemaConfig = require('../models/categoryLeadSchemaConfigModel');
const OutcomeDefinition = require('../models/outcomeDefinitionModel');
const { getIndustryPreset, listIndustryPresets } = require('../config/industryPresets');
const { checkLimit, sendLimitError } = require('../utils/planLimits');
const {
    resolveTenantScope,
    scopedFilter,
    handleScopeError,
} = require('../utils/tenantScope');

const getCategories = asyncHandler(async (req, res) => {
    // Resolve who we are acting as and which agency's data is in scope.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }
    const role = scope.role;
    const email = scope.actingUser?.email;
    const agencyIdFilter = scope.agencyId;
    const targetUserId = scope.userId;

    try {
        // Categories are owned by a single user and stored under `ownerEmail`
        // (which holds a user _id, despite the name), so this is scoped by
        // agency + owner rather than agency-wide.
        const query = scopedFilter(
            scope,
            {
                ownerEmail: mongoose.Types.ObjectId.isValid(targetUserId)
                    ? new mongoose.Types.ObjectId(targetUserId)
                    : targetUserId,
            },
            { byUser: false }
        );

        // Find categories with the query
        const categories = await Category.find(query)
            .sort({ createdAt: -1 })
            .lean();
        
        // Deduplicate by _id (convert to string for comparison) - this should never be needed but safety check
        const uniqueCategoriesMap = new Map();
        const seenCategoryNames = new Set(); // Track category names to detect duplicates
        
        categories.forEach((category) => {
            const categoryId = category._id.toString();
            const categoryKey = `${category.category}_${category.agencyId.toString()}`;
            
            // Only add if we haven't seen this _id before
            if (!uniqueCategoriesMap.has(categoryId)) {
                // Check if we've seen this category name + agency combination (shouldn't happen due to unique index)
                if (seenCategoryNames.has(categoryKey)) {
                    console.warn(`[getCategories] Duplicate category name detected: ${category.category} for agency ${category.agencyId}`);
                }
                seenCategoryNames.add(categoryKey);
                uniqueCategoriesMap.set(categoryId, category);
            } else {
                console.warn(`[getCategories] Duplicate _id detected: ${categoryId}`);
            }
        });
        
        const uniqueCategories = Array.from(uniqueCategoriesMap.values());
        
        // Log for debugging
        console.log(`[getCategories] Role: ${role}, Email: ${email}, targetUserId: ${targetUserId}, agencyIdFilter: ${agencyIdFilter}, Found ${categories.length} total, ${uniqueCategories.length} unique categories`);
        
        return res.status(200).json({ categories: uniqueCategories || [] });
    } catch (error) {
        console.log(error);
        return res.status(error.status || 500).json({ message: error.message || "Internal Server Error" });
    }
});

const addCategory = asyncHandler(async (req, res) => {
    const { role } = req.body.user;
    const { category, type, assistantId, assistantName, phoneNumberId, industry } = req.body;

    // Only allow agency_owner and super_admin to create categories
    if (role !== 'agency_owner' && role !== 'super_admin') {
        return res.status(403).json({ message: "Access denied. Only agency owners can manage voice agents." });
    }

    if (!category || !type || !assistantId || !assistantName || !phoneNumberId) {
        return res.status(400).json({ message: "All fields are required" });
    }

    // Validate type
    if (type !== 'inbound' && type !== 'outbound') {
        return res.status(400).json({ message: "Type must be either 'inbound' or 'outbound'" });
    }

    // Resolve who we are acting as and which agency's data is in scope.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }

    // Plan limit — checked before create so the refusal is clean.
    const agentRefusal = await checkLimit(scope.agencyId, "voiceAgents");
    if (agentRefusal) return sendLimitError(res, agentRefusal);

    try {
        const newCategory = await Category.create({
            // Ownership comes from the resolved scope, never from the request body.
            ownerEmail: scope.userId,
            agencyId: scope.agencyId,
            category,
            type,
            assistantId,
            assistantName,
            phoneNumberId,
        });
        /*
         * Seed the agent's lead fields and call outcomes from an industry preset.
         * Without this a new agent falls back to the platform's generic schema,
         * which is identical for a property developer and a diagnostics lab.
         * Seeding is best-effort: the agent is already created and usable, so a
         * preset failure must not fail the request — it is reported instead.
         */
        let presetApplied = null;
        if (industry) {
            const preset = getIndustryPreset(industry);
            if (preset) {
                try {
                    await CategoryLeadSchemaConfig.create({
                        category: newCategory._id,
                        user: scope.userId,
                        agencyId: scope.agencyId,
                        // The model calls this `fieldConfigurations`; using any
                        // other name makes Mongoose silently store an empty array.
                        fieldConfigurations: preset.fields,
                        useDefaultSchema: false,
                    });
                    await OutcomeDefinition.create({
                        category: newCategory._id,
                        user: scope.userId,
                        agencyId: scope.agencyId,
                        outcomes: preset.outcomes,
                        useDefaultOutcomes: false,
                    });
                    presetApplied = preset.id;
                } catch (presetError) {
                    console.error("Industry preset seeding failed:", presetError.message);
                }
            }
        }

        return res.status(201).json({
            message: "Voice agent added successfully",
            category: newCategory,
            presetApplied,
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(400).json({ message: "Voice agent already exists for this user in this agency" });
        }
        return res.status(error.status || 500).json({ message: error.message || "Internal Server Error" });
    }
});

const deleteCategory = asyncHandler(async (req, res) => {
    const { role } = req.body.user;
    const { categoryIds } = req.body;

    // Only allow agency_owner and super_admin to delete categories
    if (role !== 'agency_owner' && role !== 'super_admin') {
        return res.status(403).json({ message: "Access denied. Only agency owners can manage voice agents." });
    }

    if (!categoryIds || !categoryIds.length) {
        return res.status(400).json({ message: "No voice agents selected" });
    }

    // Resolve who we are acting as and which agency's data is in scope.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }

    try {
        // Agency-scoped only, matching the original filter: an owner may delete
        // any voice agent in their agency, not just their own.
        await Category.deleteMany(
            scopedFilter(scope, { _id: { $in: categoryIds } }, { byUser: false })
        );
        return res.status(200).json({ message: "Voice agents deleted successfully" });
    } catch (error) {
        return res.status(error.status || 500).json({ message: error.message || "Internal Server Error" });
    }
});

const updateCategory = asyncHandler(async (req, res) => {
    const { role } = req.body.user;
    const { categoryId } = req.params;
    const { category, type, assistantId, assistantName, phoneNumberId } = req.body;

    // Only allow agency_owner and super_admin to update categories
    if (role !== 'agency_owner' && role !== 'super_admin') {
        return res.status(403).json({ message: "Access denied. Only agency owners can manage voice agents." });
    }

    // Validate type if provided
    if (type && type !== 'inbound' && type !== 'outbound') {
        return res.status(400).json({ message: "Type must be either 'inbound' or 'outbound'" });
    }

    // Resolve who we are acting as and which agency's data is in scope.
    let scope;
    try {
        scope = await resolveTenantScope(req);
    } catch (err) {
        return handleScopeError(err, res);
    }

    try {
        const updateData = {};
        if (category) updateData.category = category;
        if (type) updateData.type = type;
        if (assistantId) updateData.assistantId = assistantId;
        if (assistantName) updateData.assistantName = assistantName;
        if (phoneNumberId) updateData.phoneNumberId = phoneNumberId;

        // Agency-scoped only, matching the original filter.
        const updatedCategory = await Category.findOneAndUpdate(
            scopedFilter(scope, { _id: categoryId }, { byUser: false }),
            updateData,
            { new: true }
        );

        if (!updatedCategory) {
            return res.status(404).json({ message: "Voice agent not found" });
        }

        return res.status(200).json({
            message: "Voice agent updated successfully",
            category: updatedCategory
        });
    } catch (error) {
        return res.status(error.status || 500).json({
            message: error.message || "Internal Server Error"
        });
    }
});

/** Industry presets available when creating a voice agent. Static reference data. */
const getIndustryPresets = asyncHandler(async (req, res) => {
    return res.status(200).json({ presets: listIndustryPresets() });
});

module.exports = { getCategories, addCategory, deleteCategory, updateCategory, getIndustryPresets };