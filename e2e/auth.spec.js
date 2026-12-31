// @ts-check
const { test, expect } = require('@playwright/test');

/**
 * E2E Tests for Login Flow
 */

test.describe('Authentication', () => {
    test('should display login page', async ({ page }) => {
        await page.goto('/');

        // Should redirect to login or show login form
        await expect(page.locator('text=Login').or(page.locator('text=Sign In'))).toBeVisible({ timeout: 10000 });
    });

    test('should login with valid credentials', async ({ page }) => {
        await page.goto('/login');

        // Fill login form
        await page.fill('input[type="text"], input[name="username"], input[id="username"]', 'admin');
        await page.fill('input[type="password"], input[name="password"], input[id="password"]', 'admin123');

        // Submit
        await page.click('button[type="submit"], button:has-text("Login"), button:has-text("Sign In")');

        // Should redirect to dashboard
        await expect(page.locator('text=Dashboard').or(page.locator('text=Welcome'))).toBeVisible({ timeout: 10000 });
    });

    test('should show error for invalid credentials', async ({ page }) => {
        await page.goto('/login');

        await page.fill('input[type="text"], input[name="username"], input[id="username"]', 'wronguser');
        await page.fill('input[type="password"], input[name="password"], input[id="password"]', 'wrongpass');

        await page.click('button[type="submit"], button:has-text("Login"), button:has-text("Sign In")');

        // Should show error message
        await expect(page.locator('text=Invalid').or(page.locator('text=Error').or(page.locator('.ant-message-error')))).toBeVisible({ timeout: 5000 });
    });
});
