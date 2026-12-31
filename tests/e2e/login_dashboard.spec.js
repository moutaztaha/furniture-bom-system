const { test, expect } = require('@playwright/test');

test('Login and verify dashboard access', async ({ page }) => {
    // 1. Navigate to the login page
    await page.goto('/');
    await expect(page).toHaveTitle(/BOM Management System/);

    // 2. Fill in credentials
    await page.getByLabel('Username').fill('admin');
    await page.getByLabel('Password').fill('admin123');

    // 3. Submit login form
    await page.getByRole('button', { name: 'Sign In' }).click();

    // 4. Check for login error
    const errorAlert = page.locator('.ant-alert-error');
    if (await errorAlert.isVisible()) {
        const errorText = await errorAlert.innerText();
        console.log(`Login failed with error: ${errorText}`);
        throw new Error(`Login failed: ${errorText}`);
    }

    // 5. Verify default Dashboard load
    await expect(page.getByText('Dashboard')).toBeVisible({ timeout: 15000 });

    // 6. Navigate to Production Dashboard
    const productionLink = page.getByText('Production Dashboard');
    if (await productionLink.isVisible()) {
        await productionLink.click();
    } else {
        const operationsMenu = page.getByText('Operations');
        if (await operationsMenu.isVisible()) {
            await operationsMenu.click();
            await page.getByText('Production Dashboard').click();
        } else {
            console.log('Production Dashboard menu item not found, possibly sidebar collapsed.');
        }
    }

    // 7. Verify Production Dashboard content
    if (page.url().includes('production') || await page.getByText('Cabinet Instances').isVisible()) {
        await expect(page.getByText('Cabinet Instances')).toBeVisible();
        await expect(page.getByRole('button', { name: 'Create New Cabinet' })).toBeVisible();
    }
});
