const { getDatabase } = require('../database/init');
const assert = require('assert');

async function testPreferences() {
    console.log('--- Starting User Preference Verification ---');
    const db = await getDatabase();

    // Test Data
    const userId = 1; // Assuming admin user
    const prefKey = 'test.preference.key';
    const testValue = ['col1', 'col2', 'col3'];

    try {
        console.log('[1/3] Clearing existing test preference...');
        await db.query('DELETE FROM user_preferences WHERE user_id = $1 AND pref_key = $2', [userId, prefKey]);

        console.log('[2/3] Simulating "Material" column update (PUT logic)...');
        // Add new pref
        const valueStr = JSON.stringify(testValue);

        // Check availability
        const existingRow = await db.get('SELECT pref_value FROM user_preferences WHERE user_id = ? AND pref_key = ?', [userId, prefKey]);

        if (existingRow) {
            await db.query('UPDATE user_preferences SET pref_value = $1 WHERE user_id = $2 AND pref_key = $3', [valueStr, userId, prefKey]);
        } else {
            await db.query('INSERT INTO user_preferences (user_id, pref_key, pref_value) VALUES ($1, $2, $3)', [userId, prefKey, valueStr]);
        }
        console.log('Update executed.');

        console.log('[3/3] Verifying retrieval (GET logic)...');
        const row = await db.get('SELECT pref_value FROM user_preferences WHERE user_id = ? AND pref_key = ?', [userId, prefKey]);
        assert(row, 'User preferences row should exist');

        let retrievedValue = row.pref_value;
        try {
            retrievedValue = JSON.parse(retrievedValue);
        } catch (e) { }

        console.log('Retrieved Value:', retrievedValue);
        assert.deepStrictEqual(retrievedValue, testValue, 'Retrieved preference does not match set value');

        console.log('✅ Verification Successful! User preferences are persisting correctly.');

    } catch (e) {
        console.error('❌ Verification Failed:', e);
    }
}

testPreferences();
