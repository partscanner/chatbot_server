import { ChartJSNodeCanvas } from 'chartjs-node-canvas';

/**
 * Chart Generator for Activity Reports
 * Generates PNG buffers for embedding in Excel
 */

const CHART_COLORS = {
  blue: '#0EA5E9',
  purple: '#8B5CF6',
  green: '#10B981',
  red: '#EF4444',
  orange: '#FF6B35',
  yellow: '#F59E0B',
  cyan: '#06B6D4',
  pink: '#EC4899'
};

/**
 * Create chart configuration for doughnut chart
 */
function createDoughnutChartConfig(title, labels, data, colors) {
  return {
    type: 'doughnut',
    data: {
      labels,
      datasets: [{
        data,
        backgroundColor: colors,
        borderWidth: 2,
        borderColor: '#ffffff'
      }]
    },
    options: {
      responsive: true,
      plugins: {
        title: {
          display: true,
          text: title,
          font: {
            size: 16,
            weight: 'bold'
          },
          padding: 20
        },
        legend: {
          position: 'bottom',
          labels: {
            padding: 15,
            font: {
              size: 12
            }
          }
        }
      }
    }
  };
}

/**
 * Create chart configuration for horizontal bar chart
 */
function createBarChartConfig(title, labels, data, color) {
  return {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        label: 'Count',
        data,
        backgroundColor: color,
        borderWidth: 0
      }]
    },
    options: {
      indexAxis: 'y',
      responsive: true,
      plugins: {
        title: {
          display: true,
          text: title,
          font: {
            size: 16,
            weight: 'bold'
          },
          padding: 20
        },
        legend: {
          display: false
        }
      },
      scales: {
        x: {
          beginAtZero: true,
          ticks: {
            precision: 0
          }
        }
      }
    }
  };
}

/**
 * Generate Conversation Outcomes doughnut chart
 * @param {Object} stats - Workflow status stats
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function generateConversationOutcomesChart(stats) {
  const width = 600;
  const height = 400;
  const chartJSNodeCanvas = new ChartJSNodeCanvas({ width, height });
  
  const labels = ['Won', 'Lost', 'In Progress', 'New', 'No Answer'];
  const data = [
    stats.won,
    stats.lost,
    stats.in_progress,
    stats.new,
    stats.no_answer
  ];
  
  const colors = [
    CHART_COLORS.green,
    CHART_COLORS.red,
    CHART_COLORS.blue,
    CHART_COLORS.purple,
    CHART_COLORS.orange
  ];
  
  const configuration = createDoughnutChartConfig(
    'Conversation Outcomes',
    labels,
    data,
    colors
  );
  
  return await chartJSNodeCanvas.renderToBuffer(configuration);
}

/**
 * Generate Auto-Links Results bar chart
 * @param {Object} stats - Auto-links stats
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function generateAutoLinksChart(stats) {
  const width = 500;
  const height = 300;
  const chartJSNodeCanvas = new ChartJSNodeCanvas({ width, height });
  
  const labels = ['Links Found', 'No Links', 'Errors'];
  const data = [
    stats.linksFound,
    stats.noLinks,
    stats.errors
  ];
  
  const configuration = createBarChartConfig(
    'Auto-Links Results',
    labels,
    data,
    CHART_COLORS.blue
  );
  
  return await chartJSNodeCanvas.renderToBuffer(configuration);
}

/**
 * Generate Marketplace Distribution bar chart
 * @param {Object} stats - Marketplace stats
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function generateMarketplaceChart(stats) {
  const width = 500;
  const height = 300;
  const chartJSNodeCanvas = new ChartJSNodeCanvas({ width, height });
  
  const labels = ['Amazon', 'eBay', 'AliExpress', 'Other'];
  const data = [
    stats.amazon,
    stats.ebay,
    stats.aliexpress,
    stats.other
  ];
  
  const configuration = createBarChartConfig(
    'Links by Marketplace',
    labels,
    data,
    CHART_COLORS.orange
  );
  
  return await chartJSNodeCanvas.renderToBuffer(configuration);
}

/**
 * Generate Agent Assignments bar chart
 * @param {Object} stats - Agent stats
 * @returns {Promise<Buffer>} PNG buffer
 */
export async function generateAgentAssignmentsChart(stats) {
  const width = 400;
  const height = 250;
  const chartJSNodeCanvas = new ChartJSNodeCanvas({ width, height });
  
  const labels = ['Ron Aris', 'Daniel Gold'];
  const data = [
    stats.ron,
    stats.daniel
  ];
  
  const configuration = createBarChartConfig(
    'Agent Assignments',
    labels,
    data,
    CHART_COLORS.purple
  );
  
  return await chartJSNodeCanvas.renderToBuffer(configuration);
}

/**
 * Generate all charts for the activity report
 * @param {Object} stats - Complete stats object
 * @returns {Promise<Object>} Object with all chart buffers
 */
export async function generateAllCharts(stats) {
  const [conversationOutcomes, autoLinks, marketplace, agentAssignments] = await Promise.all([
    generateConversationOutcomesChart(stats.workflowStatus),
    generateAutoLinksChart(stats.autoLinks),
    generateMarketplaceChart(stats.marketplace),
    generateAgentAssignmentsChart(stats.agents)
  ]);
  
  return {
    conversationOutcomes,
    autoLinks,
    marketplace,
    agentAssignments
  };
}
