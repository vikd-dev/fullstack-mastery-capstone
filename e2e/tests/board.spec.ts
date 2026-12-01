import { expect, test, type Page } from '@playwright/test';

const PASSWORD = 'correct horse battery staple';

async function signup(page: Page, name: string, email: string, orgName: string) {
  await page.goto('/signup');
  await page.getByLabel('Name', { exact: true }).fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByLabel('Organization name').fill(orgName);
  await page.getByRole('button', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'Projects' })).toBeVisible();
}

test('signup, create a project and a task, move it; a second user sees the move live', async ({
  browser,
  baseURL,
}) => {
  const run = Date.now();
  const ownerEmail = `olga-${run}@example.com`;
  const memberEmail = `max-${run}@example.com`;

  // --- Owner: sign up, create a project and a task ---
  const ownerContext = await browser.newContext();
  const owner = await ownerContext.newPage();
  await signup(owner, 'Olga', ownerEmail, `Olga Co ${run}`);

  await owner.getByLabel('New project name').fill('Launch');
  await owner.getByRole('button', { name: 'Create project' }).click();
  await owner.getByRole('link', { name: 'Launch' }).click();
  await expect(owner.getByRole('heading', { name: 'Launch' })).toBeVisible();

  await owner.getByLabel('New task title').fill('Write release notes');
  await owner.getByRole('button', { name: 'Add task' }).click();
  const ownerTodo = owner.getByRole('region', { name: /To do/ });
  await expect(ownerTodo.getByText('Write release notes')).toBeVisible();
  const boardUrl = owner.url();
  const orgId = /\/orgs\/([^/]+)/.exec(boardUrl)![1];

  // --- Member: a second browser context = a second person with their own cookies ---
  const memberContext = await browser.newContext();
  const member = await memberContext.newPage();
  await signup(member, 'Max', memberEmail, `Max Co ${run}`);

  // The owner adds Max to the org. page.request shares the owner's cookies.
  // The API checks Origin on writes (CSRF), so send it like a browser would.
  const added = await owner.request.post(`/api/orgs/${orgId}/members`, {
    data: { email: memberEmail, role: 'member' },
    headers: { origin: baseURL! },
  });
  expect(added.status()).toBe(201);

  await member.goto(boardUrl);
  await expect(
    member.getByRole('region', { name: /To do/ }).getByText('Write release notes'),
  ).toBeVisible();
  await expect(member.getByText('Live', { exact: true })).toBeVisible(); // SSE connected

  // --- Owner moves the task to Done (the keyboard-accessible way) ---
  await owner.getByRole('combobox', { name: 'Status of Write release notes' }).selectOption('done');
  await expect(
    owner.getByRole('region', { name: /Done/ }).getByText('Write release notes'),
  ).toBeVisible();

  // --- Member sees it move without a reload: outbox -> worker -> Redis -> SSE -> refetch ---
  await expect(
    member.getByRole('region', { name: /Done/ }).getByText('Write release notes'),
  ).toBeVisible();
  await expect(
    member.getByRole('region', { name: /To do/ }).getByText('Write release notes'),
  ).toHaveCount(0);

  // --- Drag and drop (mouse path): the member drags it back to In progress ---
  await member
    .getByRole('region', { name: /Done/ })
    .getByRole('listitem')
    .filter({ hasText: 'Write release notes' })
    .dragTo(member.getByRole('region', { name: /In progress/ }), {
      sourcePosition: { x: 4, y: 4 }, // grab the card edge, not the link or the select
      steps: 5,
    });
  await expect(
    owner.getByRole('region', { name: /In progress/ }).getByText('Write release notes'),
  ).toBeVisible();

  await ownerContext.close();
  await memberContext.close();
});

test('the API rejects a cross-site write (CSRF Origin check)', async ({ page, baseURL }) => {
  const run = Date.now();
  await signup(page, 'Eve', `eve-${run}@example.com`, `Eve Co ${run}`);
  const orgId = /\/orgs\/([^/]+)/.exec(page.url())![1];
  const res = await page.request.post(`/api/orgs/${orgId}/projects`, {
    data: { name: 'From evil' },
    headers: { origin: 'https://evil.example.com' },
  });
  expect(res.status()).toBe(403);
  expect(baseURL).toContain('localhost');
});
