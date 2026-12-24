// Run with Playwright on NODE_PATH and Chrome against ng serve --configuration local.
// SHOTS=1 node scripts/finance-layout.cjs captures synthetic API fixtures.
// Use EMPTY=1 for empty states or DIALOGS=1 for the editor matrix.
const { chromium } = require('playwright');
const fs = require('node:fs'),
  assert = require('node:assert/strict');
const company_id = '00000000-0000-4000-8000-000000000005';
const reports = [
  'supplier-invoices',
  'attendance-reports',
  'electronic-attendance',
  'funding-contracts',
  'billing',
  'reconciliation',
  'contractors',
  'staff-pay',
  'timesheets',
  'pay-runs',
  'overtime',
  'service-types',
];
const permissions = [
  'finance.settings',
  'finance.payroll',
  'finance.pay_runs',
  'finance.staff_pay',
  'finance.suppliers',
  'finance.overview',
  'finance.clients',
  'finance.reconciliation',
  'finance.billing',
  'care.records',
  'care.ecm',
  'care.rostering',
  'people.records',
  'finance.timesheets',
].flatMap((k) => ['read', 'create', 'edit', 'export', 'approve'].map((a) => k + '.' + a));
const options = [
  ['a', 'Alpha'],
  ['b', 'Beta'],
  ['c', 'Extended community support and assistance for longer appointments and travel'],
];
const cols = ['Invoice', 'Contract', 'Total', 'Status'];
function data(area) {
  const facets = Object.fromEntries(
    (['supplier-invoices', 'pay-runs'].includes(area)
      ? ['status']
      : area === 'reconciliation'
        ? ['client', 'contract', 'funder', 'service', 'status']
        : ['status', 'service', 'funder', 'worker', 'client', 'contract', 'role']
    ).map((k) => [k, options]),
  );
  const row = {
    id: 'qa',
    version: 1,
    values: { Invoice: 'QA-01', Contract: 'QA-SUP', Total: '£1,250.00', Status: 'Draft' },
    actions: [],
  };
  if (area === 'supplier-invoices' || area === 'reconciliation') {
    row.values = {
      Invoice: 'QA-01', Party: 'Synthetic supplier', Contract: 'QA-SUP-2312',
      Issued: '2026-12-20', Due: '2027-01-20', Lines: '1', Total: '£1,250.00',
      Paid: '£0.00', Balance: '£1,250.00', Status: 'Recorded',
    };
    row.actions = ['confirm', 'cancel'];
    row.lines = [{ Description: 'Synthetic service', Amount: '£1,250.00' }];
  }
  if (area === 'reconciliation') {
    row.values = { Type: 'Supplier', ...row.values };
    row.actions = [];
  }
  if (area === 'pay-runs') {
    row.values = {
      Name: 'QA weekly run', Starts: '2026-12-14', Ends: '2026-12-20', Payday: '2026-12-24',
      Frequency: 'Weekly', 'Work records': '1', Gross: '£1,250.00', Status: 'Draft',
      'Payment reference': null,
    };
    row.actions = ['confirm', 'cancel'];
    row.lines = [{ Kind: 'Synthetic work', Hours: '35', 'Gross estimate': '£1,250.00' }];
  }
  if (process.env.DIALOGS) {
    if (area === 'funding-contracts') row.actions = ['edit-source'];
    if (area === 'supplier-invoices') {
      row.values.Status = 'Approved';
      row.actions = ['pay'];
      row.lines = [{ Description: 'Synthetic service', Amount: '£1,250.00' }];
    }
  }
  if (['saved-reports', 'exports-downloads'].includes(area)) {
    row.definition = {
      report: reports[0],
      name: 'Example summary',
      format: 'CSV',
      columns: cols,
      filters: {},
    };
    row.values = {
      Report: reports[0],
      Name: 'Example summary',
      Format: 'CSV',
      Owner: 'You',
      Schedule: 'Weekly',
      Requested: '24/12/2026',
      Filename: 'example-report.csv',
    };
    row.actions = ['schedule', 'archive'];
  }
  const meta = {
    company_id,
    facets,
    filters: {},
    columns: ['supplier-invoices', 'pay-runs', 'reconciliation'].includes(area) ? Object.keys(row.values) : cols,
    today: '2026-12-24',
    start: '2026-11-25',
    end: '2026-12-24',
    as_of: '2026-12-24T10:00:00Z',
    reports,
    charts: {},
    metrics: {
      'supplier-invoices': {
        Records: '1',
        'Invoice value': '£1,250.00',
        Outstanding: '£0.00',
        Overdue: '0',
      },
      reconciliation: {
        Records: '2',
        'Client outstanding': '£1,250.00',
        'Supplier outstanding': '£0.00',
      },
      'pay-runs': { Records: '1', 'Gross estimate': '£1,250.00' },
      timesheets: { Records: '1', Hours: '1.00' },
      overtime: { Records: '1', Hours: '1.00' },
      overview: {
        'Approved Billing': '£1,250.00',
        'Approved Hours': '50.00',
        'Estimated Revenue': '£123,456,789.12',
      },
    }[area] || { Records: '1' },
    can_create: true,
    can_export: true,
    options: {
      supplier: options,
      employment: options,
      client: options,
      ...Object.fromEntries(reports.map((k) => [k, cols.map((v) => [v, v])])),
    },
    funding: [],
    samples: [],
    saved_reports: [],
    exports_downloads: [],
  };
  if (process.env.EMPTY)
    return { count: 0, next: null, previous: null, results: [], meta: { ...meta, metrics: {} } };
  const results = [row];
  if (area === 'exports-downloads') {
    Object.assign(row.values, {
      'Request ID': '00000000-0000-4000-8000-000000000001',
      Requested: '24/12/2026 14:30', Status: 'Generated', Delivery: 'History',
    });
    results.push({
      ...row, id: 'qa-email',
      values: { ...row.values, 'Request ID': '00000000-0000-4000-8000-000000000002',
        Name: 'Weekly attendance summary', Delivery: 'Email failed', Retryable: 'Yes', Protection: 'AES ZIP' },
    });
  }
  if (area === 'reconciliation') {
    results.push({
      ...row, id: 'qa-client',
      values: { ...row.values, Type: 'Client', Invoice: 'QA-02', Party: 'Synthetic account',
        Contract: 'QA-CON-314', Status: 'Approved' },
    });
  }
  return { count: results.length, next: null, previous: null, results, meta };
}
const fonts = new Map();
async function mock(route) {
  const req = route.request(),
    u = new URL(req.url()),
    path = u.pathname.replace(/\/$/, '');
  if (['https://fonts.googleapis.com', 'https://fonts.gstatic.com'].includes(u.origin)) {
    if (!fonts.has(req.url())) fonts.set(req.url(), route.fetch());
    return route.fulfill({ response: await fonts.get(req.url()) });
  }
  if (!path.startsWith('/api/'))
    return u.origin === 'http://localhost:4200' ? route.continue() : route.abort();
  const area = path.split('/').pop();
  let json = { count: 0, results: [], next: null, previous: null };
  if (path.endsWith('/auth/state') || area === 'refresh')
    json = { state: 'authenticated', access: crypto.randomUUID(), expires_in: 3600 };
  else if (area === 'csrf') json = { csrf_token: crypto.randomUUID() };
  else if (area === 'me')
    json = {
      company_id,
      id: 'example',
      company_entry_state: 'ready',
      display_name: 'Layout review',
      platform_roles: ['CA'],
      home_path: '/manage/finance/overview',
    };
  else if (path.endsWith('/me/company'))
    json = { company_id, name: 'Example workspace', company_entry_state: 'ready' };
  else if (area === 'access-context')
    json = {
      company_id,
      company_active: true,
      platform: false,
      permissions,
      enabled_modules: ['finance', 'care', 'people'],
      enabled_submodules: [],
      roles: [],
      core_permissions: [],
    };
  else if (path.includes('/finance/')) json = data(area);
  else if (process.env.DEBUG_LAYOUT) console.log(area);
  await route.fulfill({ json });
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
      serviceWorkers: 'block',
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(10000);
    page.setDefaultNavigationTimeout(30000);
    await page.route('**/*', mock);
    page.on('pageerror', (e) => console.log('error', e.message.slice(0, 120)));
    const root = 'cv-finance-reporting',
      base = 'http://localhost:4200/manage/finance/';
    const widths = [
      1920, 1600, 1440, 1366, 1280, 1250, 1100, 1024, 900, 768, 760, 430, 390, 375, 320, 1152, 960,
      720,
    ];
    const screens = {
      overview: 'overview',
      supplier: 'supplier-invoices',
      builder: 'report-builder?source=supplier-invoices',
      preview: 'report-builder?source=supplier-invoices',
      attendance: 'attendance-reports',
      ecm: 'electronic-attendance',
      funding: 'funding-contracts',
      billing: 'billing',
      payruns: 'pay-runs',
      reconciliation: 'reconciliation',
      exports: 'exports-downloads',
      presets: 'saved-reports',
      services: 'service-types',
      staff: 'payroll?view=Payroll&payrollView=Staff%20pay',
      timesheets: 'payroll?view=Payroll&payrollView=Timesheets',
      overtime: 'payroll?view=Overtime',
      settings: 'payroll?view=Settings',
      contractors: 'billing?view=Contractors',
      claim: 'electronic-attendance?view=Create%20Claim',
      invoice: 'supplier-invoices',
      schedule: 'saved-reports',
    };
    const dialogs = {
      supplierEditor: ['contractors', 'Add supplier'],
      contractEditor: ['funding', 'Add contract'],
      fundingEditor: ['funding', 'Edit contract'],
      payment: ['supplier', 'Record payment'],
      invoiceDetails: ['supplier', 'Details'],
      saveReport: ['supplier', 'Save report'],
      employeeRate: ['staff', 'Add pay rate'],
      work: ['timesheets', 'Add work'],
      requestOvertime: ['overtime', 'Request overtime'],
      paySettings: ['settings', 'Configure pay'],
      payRun: ['payruns', 'Create pay run'],
    };
    const dir = process.env.LAYOUT_DIR || 'output/playwright/finance-layout';
    fs.mkdirSync(dir, { recursive: true });
    const all = {};
    const issues = [];
    function verify(name, d) {
      const label = name + ' at ' + d.width;
      assert.equal(d.overflow, 0, label + ' horizontal overflow');
      assert.deepEqual(d.cardErrors, [], label + ' metric overflow ' + d.cardErrors);
      assert(d.mobileRows, label + ' missing mobile labels');
      for (const c of d.controls) {
        if (c.compact && c.tag === 'button') continue;
        const detail = label + ' ' + c.name + ' ' + c.h;
        assert(
          c.h === 44 || (c.h > 44 && (c.value > 24 || (c.tag === 'button' && c.wrapped))),
          detail,
        );
        if (c.group && c.h === 44) {
          for (const sibling of d.controls.filter(
            (b) => b.group === c.group && b.h === 44 && Math.abs(b.y - c.y) < 22,
          )) {
            assert(Math.abs(sibling.y - c.y) <= 1, detail + ' misaligned with ' + sibling.name);
          }
        }
      }
    }
    const capture = async () =>
      page.evaluate(() => {
        const root = document.querySelector('cv-finance-reporting');
        const controls = [
          ...root.querySelectorAll(
            'input:not([type=checkbox],[type=radio]),mat-select, .period>button,.filters>button,.apply button,footer button,.pager button,.choices>button,.builder>.line>button,.pages button,.actions>button,.report-actions button,.toolbar>button,.exports button',
          ),
        ]
          .filter((e) => e.getClientRects().length)
          .map((e) => {
            const r = e.getBoundingClientRect(),
              s = getComputedStyle(e),
              t = e.querySelector('.mat-mdc-select-trigger'),
              v = e.querySelector('.mat-mdc-select-value'),
              parent = getComputedStyle(e.parentElement);
            return {
              wrapped:
                r.height >
                parseFloat(s.lineHeight) +
                  parseFloat(s.paddingTop) +
                  parseFloat(s.paddingBottom) +
                  3,
              compact: !!e.closest('td'),
              group: e.closest('.choices,.period,.filters,.pager,.pages,footer,.builder>.line')
                ?.className,
              name:
                e.getAttribute('aria-label') ||
                (e.localName === 'button' ? e.innerText : e.parentElement.innerText)
                  .split('\n')[0]
                  .slice(0, 26),
              tag: e.localName === 'input' ? e.type : e.localName,
              h: r.height,
              y: r.y,
              x: r.x,
              w: r.width,
              trigger: t?.offsetHeight,
              value: v?.offsetHeight,
              padding: s.padding,
              line: s.lineHeight,
              border: s.borderWidth,
              margin: s.margin,
              box: s.boxSizing,
              min: s.minHeight,
              max: s.maxHeight,
              display: s.display,
              align: parent.alignItems,
              gap: parent.gap,
              grid: parent.gridTemplateColumns,
            };
          });
        const cardErrors = [...root.querySelectorAll('.cv-metric,.finance-summary .co-stat')]
          .filter((c) => {
            const icon = c.querySelector('.co-stat-icon');
            const body = c.querySelector('div');
            return (
              c.scrollWidth > c.clientWidth + 1 ||
              c.scrollHeight > c.clientHeight + 1 ||
              (icon &&
                body &&
                body.getBoundingClientRect().right > icon.getBoundingClientRect().left + 1)
            );
          })
          .map((c) => c.querySelector('h2')?.innerText);
        const history = root.querySelector('.export-history');
        if (history && history.scrollWidth > history.clientWidth + 1) throw Error('History overflow at ' + innerWidth);
        const mobileRows =
          innerWidth > 760 ||
          [...root.querySelectorAll('.builder td[data-label]')].every(
            (e) =>
              getComputedStyle(e, '::before').content !== 'none' &&
              getComputedStyle(e).display === 'grid',
          );
        const edge = root.getBoundingClientRect().right;
        const beyond = [...root.querySelectorAll('*')]
          .filter((el) => el.getBoundingClientRect().right > edge + 1 && !el.closest('table'))
          .slice(0, 8)
          .map((e) => [
            e.localName,
            e.className.toString().slice(0, 26),
            Math.round(e.getBoundingClientRect().right - edge),
          ]);
        return {
          cardErrors,
          mobileRows,
          doc: document.documentElement.scrollWidth - innerWidth,
          beyond,
          width: innerWidth,
          overflow: Math.max(
            document.documentElement.scrollWidth - innerWidth,
            root.scrollWidth - root.clientWidth,
          ),
          controls,
          heading: root.querySelector('h1')?.innerText,
        };
      });
    const settle = () =>
      page.evaluate(
        () =>
          new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
      );
    async function exercise(name, finance) {
      const labels = {
        overview: 'Approved Invoice Hours',
        funding: 'Approved Invoice Hours',
        attendance: 'Approved Timesheet Hours',
        ecm: 'Approved Timesheet Hours',
        billing: 'Approved Invoice Value',
        supplier: 'Supplier Outstanding Balance',
        reconciliation: 'Outstanding Client Balance',
        payruns: 'Gross Pay Estimate',
        timesheets: 'Timesheet Hours',
        overtime: 'Overtime Hours',
      };
      if (labels[name] && !process.env.EMPTY) {
        const cards = finance.locator('.cv-metric, .finance-summary .co-stat');
        assert(
          (await cards.allTextContents()).join(' ').includes(labels[name]),
          name + ' metric title',
        );
      }
      assert.equal(
        await finance.locator('summary').filter({ hasText: /How these figures are calculated|Calculation and field notes/ }).count(),
        0,
      );

      const surface =
        name === 'invoice' || dialogs[name]
          ? finance.getByRole('dialog')
          : name === 'schedule'
            ? finance.locator('aside')
            : finance;
      const combo = surface.locator('mat-select:visible:not([aria-disabled=true])').first();
      if (await combo.count()) {
        await combo.focus();
        await page.keyboard.press('Enter');
        const list = page.getByRole('listbox');
        await list.waitFor();
        await settle();
        const box = await list.boundingBox();
        assert(
          box.x >= -1 && box.x + box.width <= page.viewportSize().width + 1,
          'menu outside viewport',
        );
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('Escape');
        await list.waitFor({ state: 'hidden' });
        assert(await combo.evaluate((e) => document.activeElement === e), 'select lost focus');
      }
      if (name === 'overview') {
        const multi = finance.locator('mat-select[aria-label="Funder"]');
        await finance.getByRole('button', { name: /Search Funder/i }).click();
        const search = finance.getByRole('searchbox').first();
        await search.fill('unmatched');
        await multi.click();
        assert(await page.getByRole('option', { name: 'No matches' }).isDisabled());
        await page.keyboard.press('Escape');
        await search.fill('Alpha');
        await multi.click();
        assert.equal(await page.getByRole('option').count(), 1);
        await page.keyboard.press('Escape');
        await search.fill('');
        await multi.click();
        for (const label of ['Alpha', 'Beta', options[2][1]])
          await page.getByRole('option', { name: label }).click();
        await page.keyboard.press('Escape');
        await page.keyboard.press('Tab');
        await page.keyboard.press('Shift+Tab');
        assert(
          await multi.evaluate(
            (e) =>
              e.matches(':focus-visible') &&
              (getComputedStyle(e).outlineStyle !== 'none' ||
                getComputedStyle(e).boxShadow !== 'none'),
          ),
        );
        await page.setViewportSize({ width: 320, height: 680 });
        await settle();
        assert((await multi.innerText()).includes('travel'));
        assert(
          await multi.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.offsetHeight > 44),
        );
        await combo.click();
        await page.getByRole('option', { name: 'Custom dates' }).click();
        await finance.locator('input[name=start]').fill('2026-12-24');
        await finance.locator('input[name=end]').fill('2026-12-01');
        const warning = finance.locator('.period [role=alert]');
        await warning.waitFor();
        assert(
          (await warning.boundingBox()).y >=
            (await finance.locator('.period button.primary').boundingBox()).y + 43,
        );
        assert.equal((await capture()).overflow, 0);
        await finance.locator('.period').screenshot({ path: dir + '/validation.png' });
      }
      if (name === 'schedule') {
        await finance.locator('mat-select[aria-label=Frequency]').click();
        await page.getByRole('option', { name: 'Monthly', exact: true }).click();
        await finance.locator('mat-select[aria-label="Monthly date"]').waitFor();
        assert.equal((await capture()).overflow, 0);
      }
      if (name === 'invoice') {
        const dialog = finance.getByRole('dialog');
        const field = dialog.locator('input[type=text]').first();
        await field.fill('Synthetic draft');
        await dialog.getByRole('button', { name: 'Add line' }).click();
        await page.setViewportSize({ width: 320, height: 480 });
        await settle();
        assert.equal(await field.inputValue(), 'Synthetic draft');
        assert(
          await dialog.evaluate(
            (e) =>
              e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().bottom <= innerHeight,
          ),
        );
        await dialog.getByRole('button', { name: 'Confirm' }).scrollIntoViewIfNeeded();
        await page.keyboard.press('Escape');
        await dialog.waitFor({ state: 'hidden' });
      }
    }
    const routes = process.env.DIALOGS
      ? Object.fromEntries(Object.entries(dialogs).map(([name, [key]]) => [name, screens[key]]))
      : screens;
    for (const [name, route] of Object.entries(routes)) {
      if (process.env.EMPTY && ['invoice', 'schedule', 'preview'].includes(name)) continue;
      if (process.env.ONLY && !process.env.ONLY.split(',').includes(name)) continue;
      await page.setViewportSize({ width: 1440, height: 960 });
      await page.goto(base + route);
      const finance = page.locator(root);
      try {
        await finance
          .locator('mat-select, .filters input, .builder, .overview, h1')
          .first()
          .waitFor({ state: 'attached' });
        await finance
          .getByText(/Working…|Loading export history…/)
          .first()
          .waitFor({ state: 'hidden' });
        if (dialogs[name]) {
          await finance
            .getByRole('button', { name: new RegExp(dialogs[name][1], 'i') })
            .first()
            .click();
          await finance.getByRole('dialog').waitFor();
        }
        if (name === 'preview') {
          await finance.locator('input[maxlength="140"]').first().fill('Supplier review');
          await finance.getByRole('button', { name: /Preview Report/ }).click();
          await finance.locator('#generated-name').waitFor();
        }
        if (name === 'invoice') {
          await finance
            .getByRole('button', { name: /Record Invoice/i })
            .first()
            .click();
          await finance.getByRole('dialog').waitFor();
        }
        if (name === 'schedule') {
          await finance.getByRole('button', { name: 'Schedule', exact: true }).first().click();
        }
        await page.evaluate(async () => {
          await document.fonts.ready;
          await document.fonts.load('16px "Material Symbols Outlined"');
        });
        await settle();
        const desktop = await capture();
        if (name === 'exports' && !process.env.EMPTY) {
          const history = finance.locator('.export-history tbody tr');
          assert.equal(await history.count(), 2);
          const first = history.first();
          assert.match(await first.innerText(), /24\/12\/2026 14:30/);
          assert(await first.evaluate((row) => row.offsetHeight <= 70), 'Compact export history');
          assert.equal(await history.last().getByRole('button', {name: 'Retry email'}).count(), 1);
        }
        if (!process.env.EMPTY && ['supplier', 'payruns', 'reconciliation'].includes(name)) {
          const cards = finance.locator('.compact-summary article');
          assert.equal(await cards.evaluateAll((items) =>
            new Set(items.map((item) => item.offsetTop)).size), 1, 'Desktop summary rows');
          const rows = finance.locator('.compact-register tbody tr');
          if (name === 'reconciliation') {
            assert.equal(await rows.count(), 2);
            assert.match(await rows.nth(0).innerText(), /QA-SUP-2312/);
            assert.match(await rows.nth(1).innerText(), /QA-CON-314/);
          }
          const registerRow = rows.first();
          assert.match(await registerRow.innerText(), /20\/12\/2026/);
          assert(await registerRow.evaluate((row) => row.offsetHeight <= 52), 'Compact register row');
        }
        all[name] = [desktop];
        console.log(
          name,
          desktop.heading,
          desktop.controls.map((c) => c.tag + ':' + c.h + '@' + Math.round(c.y)).join(' '),
        );
        if (process.env.SHOTS)
          await page.screenshot({ path: dir + '/' + name + '.png', fullPage: true });
        if (!process.env.QUICK) {
          for (const width of widths) {
            await page.setViewportSize({
              width,
              height: width === 720 ? 480 : width === 960 ? 640 : width === 1152 ? 768 : 900,
            });
            await settle();
            const d = await capture();
            all[name].push(d);
            if (width === 390 && process.env.SHOTS)
              await page.screenshot({ path: dir + '/' + name + '-mobile.png', fullPage: true });
          }
        }
        await exercise(name, finance);
        if (dialogs[name]) {
          assert(
            await finance.getByRole('dialog').evaluate((e) => e.scrollWidth <= e.clientWidth + 1),
          );
          await page.keyboard.press('Escape');
          await finance.getByRole('dialog').waitFor({ state: 'hidden' });
        }
        for (const sample of all[name]) verify(name, sample);
      } catch (e) {
        console.log(name, 'ERR', e.message.slice(0, 155));
        issues.push(name);
      }
      fs.writeFileSync(dir + '/sizes.json', JSON.stringify(all));
    }
    await page.setViewportSize({ width: 1440, height: 960 });
    assert.deepEqual(issues, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
