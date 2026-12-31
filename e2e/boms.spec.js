// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * E2E Tests for BOMs
 */

test.describe('BOM Management', () => {
    test.beforeEach(async ({ page }) => {
        await page.goto('/login');
        await page.fill('input[type="text"], input[name="username"], input[id="username"]', 'admin');
        await page.fill('input[type="password"], input[name="password"], input[id="password"]', 'admin123');
        await page.click('button[type="submit"], button:has-text("Login"), button:has-text("Sign In")');
        await page.waitForTimeout(2000);
    });

    test('should navigate to BOMs page', async ({ page }) => {
        await page.click('text=BOM').catch(() =>
            page.click('[data-menu-id="boms"]').catch(() =>
                page.click('a[href*="bom"]')
            )
        );

        await expect(page.locator('h1:has-text("BOM"), h2:has-text("BOM"), text=Bill of Materials')).toBeVisible({ timeout: 10000 });
    });

    test('should display BOM list', async ({ page }) => {
        await page.goto('/boms');

        await expect(page.locator('table, .ant-table, [class*="list"]')).toBeVisible({ timeout: 10000 });
    });

    test('should create new BOM', async ({ page }) => {
        await page.goto('/boms');

        await page.click('button:has-text("Add"), button:has-text("New"), button:has-text("Create")');
        await page.waitForTimeout(500);

        const testName = `Test BOM ${Date.now()}`;
        await page.fill('input[id="name"], input[name="name"]', testName);

        await page.click('.ant-modal button:has-text("OK"), .ant-modal button:has-text("Save"), .ant-modal button[type="submit"]');

        await expect(page.locator('.ant-message-success, text=success, text=created')).toBeVisible({ timeout: 5000 });
    });

    test('should view BOM details', async ({ page }) => {
        await page.goto('/boms');

        // Click first BOM row
        await page.click('table tbody tr:first-child, .ant-table-tbody tr:first-child');

        // Should show details
        await expect(page.locator('text=Items, text=Materials, text=Cost')).toBeVisible({ timeout: 10000 });
    });
});
