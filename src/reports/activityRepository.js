import dayjs from 'dayjs';
import AutoLinksRequest from '../models/AutoLinksRequest.js';
import Conversation from '../models/Conversation.js';
import Agent from '../models/Agent.js';

const LOG_PREFIX = '[ActivityRepo]';

/**
 * Parse optional from/to date strings into Date objects.
 * @param {string} [from] - Start date (YYYY-MM-DD)
 * @param {string} [to] - End date (YYYY-MM-DD)
 * @returns {{ start: Date|null, end: Date|null }}
 */
function parseRange(from, to) {
  const start = from ? dayjs(from).startOf('day').toDate() : null;
  const end = to ? dayjs(to).endOf('day').toDate() : null;
  return { start, end };
}

/**
 * Detect marketplace from URL domain
 * @param {string} url 
 * @returns {'amazon'|'ebay'|'aliexpress'|'other'|null}
 */
function detectMarketplace(url) {
  if (!url) return null;
  try {
    const domain = new URL(url).hostname.toLowerCase();
    if (domain.includes('amazon.')) return 'amazon';
    if (domain.includes('ebay.')) return 'ebay';
    if (domain.includes('aliexpress.')) return 'aliexpress';
    return 'other';
  } catch {
    return 'other';
  }
}

/**
 * Fetch activity records (AutoLinksRequests with populated Conversations)
 * @param {{ from?: string, to?: string }} params
 * @returns {Promise<Array>}
 */
export async function fetchActivityRecords(params = {}) {
  const range = parseRange(params.from, params.to);
  
  // Default to last 48 hours if no range provided
  const endDate = range.end || new Date();
  const startDate = range.start || new Date(endDate.getTime() - 48 * 60 * 60 * 1000);
  
  console.log(`${LOG_PREFIX} Fetching AutoLinksRequests from ${startDate.toISOString()} to ${endDate.toISOString()}`);
  
  const records = await AutoLinksRequest.find({
    enqueuedAt: { $gte: startDate, $lte: endDate }
  })
  .populate({
    path: 'conversationId',
    populate: { path: 'assignedAgent', select: 'name email' }
  })
  .sort({ userPhone: 1, enqueuedAt: 1 }) // Group by phone, then chronological
  .lean();
  
  console.log(`${LOG_PREFIX} Found ${records.length} records`);
  
  // Transform records with computed fields
  return records.map(record => {
    const links = [
      record.results?.[0]?.url || '',
      record.results?.[1]?.url || '',
      record.results?.[2]?.url || ''
    ].filter(Boolean);
    
    const reachedPanel = !!record.conversationId;
    
    return {
      ...record,
      link1: links[0] || '',
      link2: links[1] || '',
      link3: links[2] || '',
      amazonCount: links.filter(url => detectMarketplace(url) === 'amazon').length,
      ebayCount: links.filter(url => detectMarketplace(url) === 'ebay').length,
      aliexpressCount: links.filter(url => detectMarketplace(url) === 'aliexpress').length,
      reachedPanel,
      assignedAgentName: reachedPanel ? (record.conversationId?.assignedAgent?.name || '') : '',
      workflowStatus: reachedPanel ? (record.conversationId?.workflowStatus || '') : '',
      hasMissingVehicle: !record.vehicle?.model || !record.vehicle?.manufacturer,
      hasMissingPart: !record.partDescription || record.partDescription.trim() === '',
      hasError: record.status === 'error'
    };
  });
}

/**
 * Calculate stats for the activity report
 * @param {{ from?: string, to?: string }} params
 * @returns {Promise<Object>}
 */
export async function calculateActivityStats(params = {}) {
  const range = parseRange(params.from, params.to);
  
  // Default to last 48 hours if no range provided
  const endDate = range.end || new Date();
  const startDate = range.start || new Date(endDate.getTime() - 48 * 60 * 60 * 1000);
  
  console.log(`${LOG_PREFIX} Calculating stats...`);
  
  // Fetch all records in range
  const allRecords = await AutoLinksRequest.find({
    enqueuedAt: { $gte: startDate, $lte: endDate }
  }).lean();
  
  // Basic counts
  const totalRequests = allRecords.length;
  const totalPhones = new Set(allRecords.map(r => r.userPhone)).size;
  
  // Reached panel vs not
  const reachedPanel = allRecords.filter(r => r.conversationId).length;
  const notReachedPanel = allRecords.filter(r => !r.conversationId).length;
  const phonesReachedPanel = new Set(
    allRecords.filter(r => r.conversationId).map(r => r.userPhone)
  ).size;
  const phonesNotReachedPanel = new Set(
    allRecords.filter(r => !r.conversationId).map(r => r.userPhone)
  ).size;
  
  // Auto-links status breakdown
  const linksFound = allRecords.filter(r => r.status === 'links_found').length;
  const noLinks = allRecords.filter(r => r.status === 'no_links').length;
  const errors = allRecords.filter(r => r.status === 'error').length;
  const successRate = totalRequests > 0 ? (linksFound / totalRequests) * 100 : 0;
  
  // Marketplace link totals (parse all URLs)
  let amazonTotal = 0, ebayTotal = 0, aliexpressTotal = 0, otherTotal = 0;
  
  allRecords.forEach(record => {
    if (record.results && Array.isArray(record.results)) {
      record.results.forEach(result => {
        if (result.url) {
          const marketplace = detectMarketplace(result.url);
          if (marketplace === 'amazon') amazonTotal++;
          else if (marketplace === 'ebay') ebayTotal++;
          else if (marketplace === 'aliexpress') aliexpressTotal++;
          else if (marketplace === 'other') otherTotal++;
        }
      });
    }
  });
  
  // Workflow status breakdown (only for those who reached panel)
  const conversationIds = allRecords
    .filter(r => r.conversationId)
    .map(r => r.conversationId);
  
  const conversations = await Conversation.find({
    _id: { $in: conversationIds }
  }).lean();
  
  const workflowStatusCounts = {
    won: conversations.filter(c => c.workflowStatus === 'won').length,
    lost: conversations.filter(c => c.workflowStatus === 'lost').length,
    in_progress: conversations.filter(c => c.workflowStatus === 'in_progress').length,
    new: conversations.filter(c => c.workflowStatus === 'new').length,
    no_answer: conversations.filter(c => c.workflowStatus === 'no_answer').length
  };
  
  // Agent assignments (Ron Aris and Daniel Gold only)
  const ronAgent = await Agent.findOne({ name: /Ron Aris/i });
  const danielAgent = await Agent.findOne({ name: /Daniel Gold/i });
  
  let ronCount = 0, danielCount = 0;
  
  if (ronAgent) {
    ronCount = await Conversation.countDocuments({
      _id: { $in: conversationIds },
      assignedAgent: ronAgent._id
    });
  }
  
  if (danielAgent) {
    danielCount = await Conversation.countDocuments({
      _id: { $in: conversationIds },
      assignedAgent: danielAgent._id
    });
  }
  
  // Missing data counts
  const missingVehicle = allRecords.filter(r => 
    !r.vehicle?.model || !r.vehicle?.manufacturer
  ).length;
  const missingPart = allRecords.filter(r => 
    !r.partDescription || r.partDescription.trim() === ''
  ).length;
  
  // Repeat users
  const phoneRequestCounts = {};
  allRecords.forEach(r => {
    phoneRequestCounts[r.userPhone] = (phoneRequestCounts[r.userPhone] || 0) + 1;
  });
  const repeatUsers = Object.values(phoneRequestCounts).filter(count => count > 1).length;
  
  console.log(`${LOG_PREFIX} Stats calculated:`, {
    totalRequests,
    totalPhones,
    reachedPanel,
    linksFound
  });
  
  return {
    totalPhones,
    totalRequests,
    reachedPanel,
    notReachedPanel,
    phonesReachedPanel,
    phonesNotReachedPanel,
    autoLinks: {
      linksFound,
      noLinks,
      errors,
      successRate: Math.round(successRate * 10) / 10
    },
    marketplace: {
      amazon: amazonTotal,
      ebay: ebayTotal,
      aliexpress: aliexpressTotal,
      other: otherTotal
    },
    workflowStatus: workflowStatusCounts,
    agents: {
      ron: ronCount,
      daniel: danielCount
    },
    dataQuality: {
      missingVehicle,
      missingPart
    },
    repeatUsers
  };
}

/**
 * Gather all data for activity report
 * @param {{ from?: string, to?: string }} params
 * @returns {Promise<Object>}
 */
export async function gatherActivityReportData(params = {}) {
  const [records, stats] = await Promise.all([
    fetchActivityRecords(params),
    calculateActivityStats(params)
  ]);
  
  return {
    records,
    stats,
    range: {
      from: params.from,
      to: params.to
    }
  };
}
