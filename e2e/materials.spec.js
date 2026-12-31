// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * E2E Tests for Materials Management
 */

test.describe('Materials Management', () => {
    test.beforeEach(async ({ page }) => {
        // Login first
        await page.goto('/login');
        await page.fill('input[type="text"], input[name="username"], input[id="username"]', 'admin');
        await page.fill('input[type="password"], input[name="password"], input[id="password"]', 'admin123');
        await page.click('button[type="submit"], button:has-text("Login"), button:has-text("Sign In")');
        await page.waitForTimeout(2000);
    });

    test('should navigate to materials page', async ({ page }) => {
        // Click materials menu item
        await page.click('text=Materials').catch(() =>
            page.click('[data-menu-id="materials"]').catch(() =>
                page.click('a[href*="materials"]')
            )
        );

        await expect(page.locator('h1:has-text("Materials"), h2:has-text("Materials"), text=Material List')).toBeVisible({ timeout: 10000 });
    });

    test('should display materials list', async ({ page }) => {
        await page.goto('/materials');

        // Should have a table or list
        await expect(page.locator('table, .ant-table, [class*="list"]')).toBeVisible({ timeout: 10000 });
    });

    test('should open add material modal', async ({ page }) => {
        await page.goto('/materials');

        // Click add button
        await page.click('button:has-text("Add"), button:has-text("New"), button:has-text("Create")');

        // Modal should appear
        await expect(page.locator('.ant-modal, [role="dialog"], [class*="modal"]')).toBeVisible({ timeout: 5000 });
    });

    test('should create a new material', async ({ page }) => {
        await page.goto('/materials');

        // Click add button
        await page.click('button:has-text("Add"), button:has-text("New"), button:has-text("Create")');
        await page.waitForTimeout(500);

        // Fill form
        const testName = `Test Material ${Date.now()}`;
        await page.fill('input[id="name"], input[name="name"], input[placeholder*="name" i]', testName);
        await page.fill('input[id="price"], input[name="price"], input[placeholder*="price" i]', '100');

        // Submit
        await page.click('.ant-modal button:has-text("OK"), .ant-modal button:has-text("Save"), .ant-modal button:has-text("Create"), .ant-modal button[type="submit"]');

        // Verify success message
        await expect(page.locator('.ant-message-success, text=success, text=created')).toBeVisible({ timeout: 5000 });
    });

    test('should search materials', async ({ page }) => {
        await page.goto('/materials');

        // Find search input
        await page.fill('input[type="search"], input[placeholder*="search" i], .ant-input-search input', 'test');

        // Wait for results to filter
        await page.waitForTimeout(1000);

        // Table should update
        await expect(page.locator('table, .ant-table')).toBeVisible();
    });
});
