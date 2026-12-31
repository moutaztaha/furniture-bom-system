#!/usr/bin/env node

/**
 * Database optimization script
 * Run this script to optimize database performance and create indexes
 */

const { createOptimizedIndexes, getDatabaseStats, optimizeDatabase } = require('../database/optimize');

async function runOptimization() {
    console.log('Starting database optimization...');
    console.log('=====================================');
    
    try {
        // Get current database statistics
        console.log('\n1. Getting current database statistics...');
        const statsBefore = await getDatabaseStats();
        console.log('Database statistics before optimization:');
        console.table(statsBefore);
        
        // Create optimized indexes
        console.log('\n2. Creating optimized indexes...');
        await createOptimizedIndexes();
        
        // Run database optimization
        console.log('\n3. Running database optimization...');
        await optimizeDatabase();
        
        // Get updated statistics
        console.log('\n4. Getting updated database statistics...');
        const statsAfter = await getDatabaseStats();
        console.log('Database statistics after optimization:');
        console.table(statsAfter);
        
        // Show improvement summary
        console.log('\n5. Optimization Summary:');
        console.log('=====================================');
        if (statsBefore.database_size_mb && statsAfter.database_size_mb) {
            const sizeDiff = (parseFloat(statsBefore.database_size_mb) - parseFloat(statsAfter.database_size_mb)).toFixed(2);
            console.log(`Database size before: ${statsBefore.database_size_mb} MB`);
            console.log(`Database size after: ${statsAfter.database_size_mb} MB`);
            console.log(`Size reduction: ${sizeDiff} MB`);
        }
        
        console.log('\n✅ Database optimization completed successfully!');
        console.log('\nRecommendations:');
        console.log('- Run this optimization script periodically (weekly/monthly)');
        console.log('- Monitor query performance using EXPLAIN QUERY PLAN');
        console.log('- Consider adding more specific indexes based on actual usage patterns');
        
    } catch (error) {
        console.error('❌ Error during database optimization:', error.message);
        process.exit(1);
    }
}

// Run optimization if script is executed directly
if (require.main === module) {
    runOptimization();
}

module.exports = { runOptimization };