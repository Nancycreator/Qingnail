import { test } from "node:test";
import assert from "node:assert/strict";

test("E-004: first screen offers services directly without an empty basket", async () => {
  const port = Number(process.env.QING_TEST_PORT || 5174);
  const response = await fetch("http://127.0.0.1:" + port + "/");
  assert.equal(response.status, 200);
  const html = (await response.text()).split("</main>")[0];
  assert.ok(html.includes('class="service '));
  assert.ok(!html.includes("<aside"), "remove empty order summary");
  assert.ok(!html.split("</header>")[0].includes("merchant=1"));
  assert.ok(html.includes("merchant=1"));
  assert.ok(html.includes('aria-current="step"'));
  assert.ok(html.includes("Manicure"));
  assert.ok(html.includes("Accedi"));
});
