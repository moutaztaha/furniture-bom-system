/**
 * Cost Variance Service
 * Tracks estimated vs actual costs for orders and projects
 */

const { getDatabase } = require('../database/init');

const costVarianceService = {
    /**
     * Record an estimated cost for a project/order
     */
    recordEstimate: async (entityType, entityId, estimatedCost, breakdown = {}) => {
        const db = await getDatabase();
        return new Promise((resolve, reject) => {
            db.run(
                `INSERT OR REPLACE INTO cost_estimates (entity_type, entity_id, estimated_cost, breakdown, created_at)
         VALUES (?, ?, ?, ?, datetime('now'))`,
                [entityType, entityId, estimatedCost, JSON.stringify(breakdown)],
                function (err) {
                    if (err) reject(err);
                    else resolve({ id: this.lastID });
                }
            );
        });
    },

    /**
     * Record an actual cost entry
     */
    recordActualCost: async (entityType, entityId, actualCost, category, description = '') => {
        const db = await getDatabase();
        return new Promise((resolve, reject) => {
            db.run(
                `INSERT INTO actual_costs (entity_type, entity_id, actual_cost, category, description, created_at)
         VALUES (?, ?, ?, ?, ?, datetime('now'))`,
                [entityType, entityId, actualCost, category, description],
                function (err) {
                    if (err) reject(err);
                    else resolve({ id: this.lastID });
                }
            );
        });
    },

    /**
     * Get variance report for an entity
     */
    getVarianceReport: async (entityType, entityId) => {
        const db = await getDatabase();

        return new Promise((resolve, reject) => {
            // Get estimate
            db.get(
                `SELECT * FROM cost_estimates WHERE entity_type = ? AND entity_id = ? ORDER BY created_at DESC LIMIT 1`,
                [entityType, entityId],
                (err, estimate) => {
                    if (err) return reject(err);

                    // Get actual costs
                    db.all(
                        `SELECT category, SUM(actual_cost) as total, COUNT(*) as count 
             FROM actual_costs 
             WHERE entity_type = ? AND entity_id = ?
             GROUP BY category`,
                        [entityType, entityId],
                        (err, actuals) => {
                            if (err) return reject(err);

                            const totalActual = actuals.reduce((sum, a) => sum + (a.total || 0), 0);
                            const estimatedCost = estimate?.estimated_cost || 0;
                            const variance = totalActual - estimatedCost;
                            const variancePct = estimatedCost > 0 ? (variance / estimatedCost) * 100 : 0;

                            resolve({
                                entityType,
                                entityId,
                                estimated: {
                                    total: estimatedCost,
                                    breakdown: estimate?.breakdown ? JSON.parse(estimate.breakdown) : {},
                                    date: estimate?.created_at
                                },
                                actual: {
                                    total: totalActual,
                                    byCategory: actuals
                                },
                                variance: {
                                    amount: variance,
                                    percentage: variancePct,
                                    status: variance > 0 ? 'over_budget' : variance < 0 ? 'under_budget' : 'on_budget'
                                }
                            });
                        }
                    );
                }
            );
        });
    },

    /**
     * Get variance summary for all entities of a type
     */
    getVarianceSummary: async (entityType, dateFrom = null, dateTo = null) => {
        const db = await getDatabase();

        let sql = `
      SELECT 
        e.entity_id,
        e.estimated_cost,
        COALESCE(SUM(a.actual_cost), 0) as total_actual,
        (COALESCE(SUM(a.actual_cost), 0) - e.estimated_cost) as variance
      FROM cost_estimates e
      LEFT JOIN actual_costs a ON a.entity_type = e.entity_type AND a.entity_id = e.entity_id
      WHERE e.entity_type = ?
    `;
        const params = [entityType];

        if (dateFrom) {
            sql += ' AND e.created_at >= ?';
            params.push(dateFrom);
        }
        if (dateTo) {
            sql += ' AND e.created_at <= ?';
            params.push(dateTo);
        }

        sql += ' GROUP BY e.id, e.entity_id, e.estimated_cost ORDER BY variance DESC';

        return new Promise((resolve, reject) => {
            db.all(sql, params, (err, rows) => {
                if (err) reject(err);
                else {
                    const summary = {
                        totalEstimated: rows.reduce((s, r) => s + (r.estimated_cost || 0), 0),
                        totalActual: rows.reduce((s, r) => s + (r.total_actual || 0), 0),
                        items: rows.map(r => ({
                            entityId: r.entity_id,
                            estimated: r.estimated_cost,
                            actual: r.total_actual,
                            variance: r.variance,
                            variancePct: r.estimated_cost > 0 ? (r.variance / r.estimated_cost) * 100 : 0
                        }))
                    };
                    summary.totalVariance = summary.totalActual - summary.totalEstimated;
                    summary.totalVariancePct = summary.totalEstimated > 0
                        ? (summary.totalVariance / summary.totalEstimated) * 100
                        : 0;
                    resolve(summary);
                }
            });
        });
    }
};

module.exports = costVarianceService;
