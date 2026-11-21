const assert = require("node:assert/strict");

async function openFindings(page) {
  const review = page.locator("#reconstruction-review");
  await review.waitFor();
  if (!(await review.evaluate(element => element.open))) await review.locator(":scope > summary").press("Enter");
  return review;
}

async function selectFinding(page, group, name) {
  const review = await openFindings(page);
  const filter = review.getByLabel("Show findings");
  if (await filter.inputValue() !== group) await filter.selectOption(group);
  const card = review.locator("#reconstruction-notes > li");
  const previous = review.getByRole("button", {name:"Previous finding"});
  const next = review.getByRole("button", {name:"Next finding"});
  while (await previous.count() && await previous.isEnabled()) await previous.press("Enter");
  while (await card.locator("h3").textContent() !== name) {
    assert.ok(await next.count() && await next.isEnabled(), "Could not find review item " + name);
    await next.press("Enter");
  }
  assert.equal(await card.count(), 1);
  return card;
}

async function openReconstructionTools(page) {
  const advanced = page.locator("#reference-advanced > summary");
  if (await advanced.count() && !await advanced.evaluate(element => element.parentElement.open)) await advanced.click();
  await page.locator("#reconstruction-tools > summary").click();
}

module.exports = {openFindings, selectFinding, openReconstructionTools};
