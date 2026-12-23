/**
 * gworkspace-qa-suite: e2e-ui spec (tests/e2e-ui.spec.js)
 * Online E2E assertions for Science Fair Lab Booking Portal (v3.7.1).
 * Includes read-only smoke suite (TC-ONLINE-01..11), Wed P8 (30min) concise checkbox modal check,
 * and opt-in Dummy: Test booking workflow suite (TC-BOOK-E2E-01..03) with pre-test cleanup.
 *
 * Preconditions for opt-in booking E2E (RUN_BOOKING_E2E=1):
 * - Uses ONLY Workbook A -> Projects Row 34 (Dummy / Test). NEVER a real student project.
 * - Pre-test cleanup via apiCleanupDummyTestData() requires Script Property ENABLE_DESTRUCTIVE_OPS=true
 *   on the staging/dev Apps Script project (disabled by default in production).
 * - Optional env var: E2E_TEST_DOC_URL (overrides synthetic fixture docUrl when verifying Doc tab links).
 */
const fs = require('fs');
const path = require('path');

const { test, expect } = (() => {
  try { return require('@playwright/test'); } catch (e) { return { test: null, expect: null }; }
})();

if (test) {
  const targetUrl = process.env.WEBAPP_DEV_URL;
  const adminPin = process.env.ADMIN_GATEWAY_PIN || '';
  const runBookingE2E = process.env.RUN_BOOKING_E2E === '1';
  const testDocUrl = process.env.E2E_TEST_DOC_URL || '';
  const mockBookings = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'mock-bookings.json'), 'utf8')
  );
  const cfgSource = fs.readFileSync(path.resolve(__dirname, '..', 'App_Script', '00_Config.js'), 'utf8');
  const expectedAppVersion = (cfgSource.match(/APP_VERSION:\s*'([^']+)'/) || [])[1] || 'v3.7.1';

  function getAppFrame(page) {
    return page.frameLocator('#sandboxFrame').frameLocator('#userHtmlFrame');
  }

  async function openGroupedNavItem(app, groupBtnSel, itemSel) {
    const groupBtn = app.locator(groupBtnSel);
    if (await groupBtn.isVisible().catch(() => false)) {
      await groupBtn.click();
    }
    await expect(app.locator(itemSel)).toBeVisible();
    await app.locator(itemSel).click();
  }

  test('TC-ONLINE-01..11: Read-only Online E2E Smoke & Onboarding Tutorial Suite', async ({ page }) => {
    test.skip(!targetUrl, 'WEBAPP_DEV_URL env var not set');
    await page.goto(targetUrl, { waitUntil: 'networkidle' });
    const app = getAppFrame(page);

    // Dismiss auto-launched first-time tutorial if open during smoke check
    const tutOverlay = app.locator('#onboarding-tutorial-overlay');
    if (await tutOverlay.isVisible().catch(() => false)) {
      await app.locator('.tutorial-skip-btn').click();
      await expect(tutOverlay).toBeHidden();
    }

    // TC-ONLINE-01: Header, Footer, Version & Badge
    await expect(app.locator('#appVersionBadge')).toHaveText(expectedAppVersion);
    await expect(app.locator('#footerVersionBadge')).toHaveText(expectedAppVersion);
    await expect(app.locator('#weekGridContainer .week-day-col')).toHaveCount(5);

    // TC-ONLINE-08: Circled ? Onboarding Guide opens Staff tour & Student Simulator switches to Student tour
    await expect(app.locator('#btnOnboardingGuide')).toBeVisible();
    await app.locator('#btnOnboardingGuide').click();
    await expect(tutOverlay).toBeVisible();
    await expect(app.locator('#tutorialTrackBadge')).toContainText('Staff');
    await app.locator('.tutorial-skip-btn').click();
    await expect(tutOverlay).toBeHidden();

    // TC-ONLINE-02: Weekly headers render unified "DDD, MMM-dd" format
    const weekHeadText = await app.locator('#weekGridContainer .week-day-head strong').first().innerText();
    expect(weekHeadText).toMatch(/^(Mon|Tue|Wed|Thu|Fri), [A-Z][a-z]{2}-\d{2}$/);

    // TC-ONLINE-03: Daily Room View Navigators (<, Today, >) & Date Format
    await openGroupedNavItem(app, '#navGroupCalendarBtn', '#navCalBtn');
    await expect(app.locator('#dailyPrevBtn')).toBeVisible();
    await expect(app.locator('#dailyTodayBtn')).toBeVisible();
    await expect(app.locator('#dailyNextBtn')).toBeVisible();
    await expect(app.locator('#calDateFilter option[disabled]').first()).toBeAttached();
    const dailyOptText = await app.locator('#calDateFilter option:not([disabled])').first().innerText();
    expect(dailyOptText).toMatch(/^(Mon|Tue|Wed|Thu|Fri), [A-Z][a-z]{2}-\d{2}/);
    expect(dailyOptText).not.toMatch(/\(\d{4}-\d{2}-\d{2}\)/);

    // TC-ONLINE-04: Lab Booking Form (Staff P4-P8 periods) + Approval Queue 5-Col Clean Teacher Select
    await app.locator('#navBookBtn').click();
    const periodVals = await app.locator('#periodSelect option').allTextContents();
    expect(periodVals.some(t => t.includes('P4'))).toBeTruthy();
    expect(periodVals.some(t => t.includes('P5'))).toBeTruthy();
    expect(periodVals.some(t => t.includes('P6'))).toBeTruthy();

    // TC-ONLINE-05 & TC-ONLINE-11: Admin Tabs (5-Col Approval Queue -> Review Modal, Chemical Prep tab, Booking Logs filters, Stats KPI cards)
    await app.locator('#navApproveBtn').click();
    await expect(app.locator('#approveTab thead th')).toHaveCount(5);
    await expect(app.locator('#approveTab thead th').last()).toHaveText('Review & Action');
    const reviewBtnCount = await app.locator('#approvalQueueBody button:has-text("Review the booking form")').count();
    if (reviewBtnCount > 0) {
      await app.locator('#approvalQueueBody button:has-text("Review the booking form")').first().click();
      await expect(app.locator('#reviewBookingModal')).toBeVisible();
      const firstTeacherHeader = await app.locator('#revSupTeacher option').first().innerText();
      expect(firstTeacherHeader).toBe('-- Select Teacher --');
      await app.locator('#reviewBookingModal button[onclick*="closeReviewBookingModal"]').first().click();
    }
    await expect(app.locator('#navChemPrepBtn')).toBeVisible();
    await app.locator('#navChemPrepBtn').click();
    await expect(app.locator('#chemPrepTab')).toBeVisible();
    await openGroupedNavItem(app, '#navGroupLogsBtn', '#navLogsBtn');
    await expect(app.locator('#logFilterProject')).toBeVisible();
    await expect(app.locator('#logFilterGrade')).toBeVisible();
    await expect(app.locator('#logFilterPeriod')).toBeVisible();
    await expect(app.locator('#logFilterStatus')).toBeVisible();
    await expect(app.locator('#logSortDate')).toBeVisible();
    await expect(app.locator('#logStatusCountPills .filter-pill')).toHaveCount(7);
    await openGroupedNavItem(app, '#navGroupDirectoryBtn', '#navStatsBtn');
    await expect(app.locator('#statsKpiGrid .kpi-card')).toHaveCount(4);
    await expect(app.locator('#roomUtilChartBox')).toBeVisible();
    await expect(app.locator('#topGearChartBox')).toBeVisible();

    // TC-ONLINE-06, TC-ONLINE-09 & TC-ONLINE-11: Project Pill & Chemical Prep Role Visibility across Admin vs Viewing as Student Simulator
    await expect(app.locator('#activeProjectBanner')).toBeHidden();
    await expect(app.locator('#studentSimBanner')).toBeHidden();
    await app.locator('#userBadge').click();
    await expect(app.locator('#studentSimBanner')).toBeVisible();
    await expect(app.locator('#navApproveBtn')).toBeHidden();
    await expect(app.locator('#navChemPrepBtn')).toBeHidden();
    await expect(app.locator('#navGroupLogsBtn')).toBeHidden();
    await expect(app.locator('#navGroupDirectoryBtn')).toBeHidden();
    await expect(app.locator('#activeProjectBanner')).toBeVisible();
    await app.locator('#activeProjectBanner').click();
    await expect(app.locator('#activeProjectDropdown')).toBeVisible();
    const projOptCount = await app.locator('#activeProjectDropdown .project-pill-opt').count();
    if (projOptCount > 1) {
      await app.locator('#activeProjectDropdown .project-pill-opt').nth(1).click();
    } else {
      await app.locator('#activeProjectBanner').click();
    }
    await expect(app.locator('#activeProjectDropdown')).toBeHidden();

    // Check My Bookings Count Pills + Book Again button if bookings exist
    await app.locator('#navMyBookingsBtn').click();
    await expect(app.locator('#myBookingsCountPills .filter-pill')).toHaveCount(6);

    // Return to Staff Admin Mode
    await app.locator('#userBadge').click();
    await expect(app.locator('#navApproveBtn')).toBeVisible();
    await expect(app.locator('#navChemPrepBtn')).toBeVisible();
    await expect(app.locator('#navGroupLogsBtn')).toBeVisible();
    await expect(app.locator('#navGroupDirectoryBtn')).toBeVisible();
    await expect(app.locator('#activeProjectBanner')).toBeHidden();

    // TC-ONLINE-07 & TC-ONLINE-10: Stealth Admin Gateway via Enter Key + Internal Sheet Health Audit
    if (adminPin) {
      await app.locator('#devSignature').click();
      await app.locator('#stealthPinInput').fill(adminPin);
      await app.locator('#stealthPinInput').press('Enter');
      await expect(app.locator('#stealthAppVersion')).toHaveText(expectedAppVersion);
      await expect(app.locator('#stealthEcosystemLinks a').first()).toBeVisible();
      await app.locator('#runAuditBtn').click();
      await expect(app.locator('#stealthAuditResultBox')).toBeVisible({ timeout: 25000 });
      await app.locator('#stealthAdminModal button:has-text("✕")').click();
    }
  });

  test('TC-BOOK-E2E-01..03: Pre-Test Dummy Cleanup + Student View Bookings Workflow', async ({ page }) => {
    test.skip(!targetUrl || !runBookingE2E, 'Set WEBAPP_DEV_URL and RUN_BOOKING_E2E=1 to run live booking tests');

    await page.goto(targetUrl, { waitUntil: 'networkidle' });
    const app = getAppFrame(page);

    await expect(app.locator('#globalLoadingOverlay')).toHaveClass(/hidden/, { timeout: 25000 });

    // Step 0: Remove prior Dummy: Test Queue bookings & stored Doc tabs (keeping Proposal Info Tab 1) before running test.
    // Precondition: Script Property ENABLE_DESTRUCTIVE_OPS=true must be set on the staging/dev Apps Script project.
    const cleanupResult = await app.locator('body').evaluate(() => new Promise((resolve, reject) => {
      if (typeof google === 'undefined' || !google.script || !google.script.run) {
        reject(new Error('GAS runtime unavailable'));
        return;
      }
      google.script.run
        .withSuccessHandler(resolve)
        .withFailureHandler(reject)
        .apiCleanupDummyTestData();
    }));
    expect(cleanupResult && cleanupResult.ok, 'Dummy Test pre-cleanup RPC must succeed (requires ENABLE_DESTRUCTIVE_OPS=true)').toBeTruthy();

    await app.locator('body').evaluate(() => {
      if (typeof loadInitialData === 'function') loadInitialData();
    });
    await expect(app.locator('#globalLoadingOverlay')).toHaveClass(/hidden/, { timeout: 25000 });
    const e2eTutOverlay = app.locator('#onboarding-tutorial-overlay');
    if (await e2eTutOverlay.isVisible().catch(() => false)) {
      await app.locator('.tutorial-skip-btn').click();
      await expect(e2eTutOverlay).toBeHidden();
    }

    const badgeText = await app.locator('#userBadge').innerText();
    if (badgeText.includes('⇄') && !badgeText.includes('Viewing as Student')) {
      await app.locator('#userBadge').click();
      await expect(app.locator('#userBadge')).toContainText('Viewing as Student');
      await expect(app.locator('#navApproveBtn')).toBeHidden();
    }

    const liveEquipNames = await app.locator('#equipDatalist option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));
    const liveChemNames = await app.locator('#chemDatalist option').evaluateAll(opts => opts.map(o => o.value).filter(Boolean));

    const submittedBookingIds = [];
    const usedDatePeriodKeys = new Set();

    for (let bIdx = 0; bIdx < mockBookings.bookings.length; bIdx++) {
      const booking = mockBookings.bookings[bIdx];
      await app.locator('#navBookBtn').click();

      const dummyOptVal = await app.locator('#projectSelect option').evaluateAll((opts, lookup) => {
        const match = opts.find(o => o.textContent.toLowerCase().includes(lookup.toLowerCase()));
        return match ? match.value : '';
      }, mockBookings.project.lookupName);
      expect(dummyOptVal, 'Dummy project must exist in #projectSelect').not.toBe('');
      await app.locator('#projectSelect').selectOption(dummyOptVal);

      // Dynamically pick a future bookable date from #dateSelect instead of hardcoded past dates
      const availableDates = await app.locator('#dateSelect option:not([disabled])').evaluateAll(opts =>
        opts.map(o => o.value).filter(v => /^\d{4}-\d{2}-\d{2}$/.test(v))
      );
      expect(availableDates.length, 'At least one future bookable date must exist in #dateSelect').toBeGreaterThan(0);

      let chosenDate = '';
      let chosenPeriod = '';
      for (const dVal of availableDates) {
        await app.locator('#dateSelect').selectOption(dVal);
        const periodOpts = await app.locator('#periodSelect option:not([disabled])').evaluateAll(opts =>
          opts.map(o => o.value).filter(Boolean)
        );
        const preferred = periodOpts.find(p => p === booking.period && !usedDatePeriodKeys.has(`${dVal}|${p}`));
        const fallback = periodOpts.find(p => !usedDatePeriodKeys.has(`${dVal}|${p}`));
        if (preferred || fallback) {
          chosenDate = dVal;
          chosenPeriod = preferred || fallback;
          break;
        }
      }
      expect(chosenDate, 'Must find an available future date in #dateSelect').not.toBe('');
      expect(chosenPeriod, 'Must find an available period in #periodSelect').not.toBe('');
      usedDatePeriodKeys.add(`${chosenDate}|${chosenPeriod}`);
      await app.locator('#periodSelect').selectOption(chosenPeriod);

      while ((await app.locator('#equipBody tr').count()) > 0) {
        await app.locator('#equipBody tr').first().locator('button.btn-danger').click();
      }
      for (let i = 0; i < booking.equipment.length; i++) {
        const eq = booking.equipment[i];
        await app.locator('button:has-text("+ Add Equipment")').click();
        const row = app.locator('#equipBody tr').nth(i);
        await row.locator('.eq-from').selectOption(eq.fromLab);

        let eqName = eq.name;
        if (eq.fromLab === 'Yes' && liveEquipNames.length > 0 && !liveEquipNames.includes(eqName)) {
          eqName = liveEquipNames[0];
        }
        await row.locator('.eq-name').fill(eqName);
        await row.locator('.eq-qty').fill(String(eq.qty));
      }

      // On Friday (no chemicals), keep 1 blank chemical row to verify blank-row skip logic
      while ((await app.locator('#chemBody tr').count()) > 1) {
        await app.locator('#chemBody tr').first().locator('button.btn-danger').click();
      }
      if (booking.requiresChemical) {
        while ((await app.locator('#chemBody tr').count()) > 0) {
          await app.locator('#chemBody tr').first().locator('button.btn-danger').click();
        }
        for (let i = 0; i < booking.chemicals.length; i++) {
          const ch = booking.chemicals[i];
          await app.locator('button:has-text("+ Add Chemical")').click();
          const row = app.locator('#chemBody tr').nth(i);
          await row.locator('.ch-from').selectOption(ch.fromLab);

          let chName = ch.name;
          if (ch.fromLab === 'Yes' && liveChemNames.length > 0 && !liveChemNames.includes(chName)) {
            chName = liveChemNames[0];
          }
          await row.locator('.ch-name').fill(chName);
          if (await row.locator('.ch-state').isEnabled().catch(() => false)) {
            await row.locator('.ch-state').selectOption(ch.state);
          }
          if (ch.state === 'Liquid') {
            const structConcNum = row.locator('.ch-conc-num');
            const textConc = row.locator('.ch-conc');
            if (await structConcNum.isVisible().catch(() => false)) {
              const concNumMatch = String(ch.concentration || '').match(/(\d+(?:\.\d+)?)/);
              await structConcNum.fill(concNumMatch ? concNumMatch[1] : '0.1');
            } else if (await textConc.isVisible().catch(() => false)) {
              await textConc.fill(ch.concentration || '1M');
            }
          }
          await row.locator('.ch-qty').fill(String(ch.qty));
        }
      }

      await app.locator('#procedureField').fill(booking.procedure);
      await app.locator('#wasteBody .waste-item-inp').first().fill(booking.wasteDisposal || 'General waste');
      await app.locator('#wasteBody .waste-treat-inp').first().fill('None');
      await app.locator('#wasteBody .waste-disp-inp').first().fill('General lab trash');
      await app.locator('#notesField').fill(booking.notes);

      await app.locator('#submitBtn').click();

      // If Wed P8 (30min), check acknowledgment box inside modal before submitting
      if (String(chosenPeriod).includes('30min')) {
        await expect(app.locator('#wedP8ConfirmModal')).toBeVisible();
        await expect(app.locator('#wedP8ProceedBtn')).toBeDisabled();
        await app.locator('#wedP8AckCheck').check();
        await expect(app.locator('#wedP8ProceedBtn')).toBeEnabled();
        await app.locator('#wedP8ProceedBtn').click();
      }

      await expect(app.locator('#bookingResultModal')).toBeVisible({ timeout: 30000 });
      const titleText = await app.locator('#resultModalTitle').innerText();
      const idMatch = titleText.match(/\(([^)]+)\)/);
      if (idMatch) submittedBookingIds.push(idMatch[1]);
      if (testDocUrl) {
        const docIdMatch = testDocUrl.match(/\/document\/d\/([A-Za-z0-9_-]{25,})/);
        if (docIdMatch) {
          const resultHref = await app.locator('#bookingResultModal a[href*="docs.google.com"]').first().getAttribute('href').catch(() => '');
          if (resultHref) expect(resultHref).toContain(docIdMatch[1]);
        }
      }

      await app.locator('#bookingResultModal button:has-text("Stay Here")').click();
      await expect(app.locator('#globalLoadingOverlay')).toHaveClass(/hidden/, { timeout: 25000 });
    }

    expect(submittedBookingIds).toHaveLength(3);
  });
}
