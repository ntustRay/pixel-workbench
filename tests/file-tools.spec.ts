import { test, expect, type Page } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { unzipSync } from "fflate";

async function screenshot(page: Page, name: string, start: number, height: number) {
  const data = await page.evaluate(({ start, height }) => {
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    const image = ctx.createImageData(canvas.width, height);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < canvas.width; x++) {
        const offset = (y * canvas.width + x) * 4;
        image.data[offset] = ((start + y + 1) * 109 + x * x * 179) % 253;
        image.data[offset + 1] = ((start + y + 23) * 38 + x * 74) % 251;
        image.data[offset + 2] = ((start + y + 37) * 113 + x * 51) % 241;
        image.data[offset + 3] = 255;
      }
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL().split(",")[1];
  }, { start, height });
  return { name, mimeType: "image/png", buffer: Buffer.from(data, "base64") };
}

async function download(page: Page, label: string) {
  const [item] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: label, exact: true }).click(),
  ]);
  const path = await item.path();
  if (!path) throw new Error("Download not available");
  return readFile(path);
}

test("covers selected source pixels and exports a flattened PNG at the original size", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "截圖個資遮蔽" }).click();
  await page.getByLabel("選擇處理檔案").setInputFiles(await screenshot(page, "private.png", 0, 120));
  await expect(page.getByAltText("遮蔽區域預覽")).toBeVisible();
  await page.locator("summary").filter({ hasText: "用座標加入區域" }).click();
  await page.getByRole("button", { name: "加入遮蔽區域" }).click();
  await expect(page.getByText("已標記 1 個區域")).toBeVisible();
  const canvas = page.getByAltText("遮蔽區域預覽");
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("Image preview is unavailable");
  await page.mouse.move(box.x + box.width * .55, box.y + box.height * .5);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * .85, box.y + box.height * .75);
  await page.mouse.up();
  await expect(page.getByText("已標記 2 個區域")).toBeVisible();
  await page.getByRole("button", { name: "套用遮蔽" }).click();
  await expect(page.getByAltText("遮蔽結果")).toBeVisible();
  const bytes = await download(page, "下載 PNG");
  const pixels = await page.evaluate(async base64 => {
    const bitmap = await createImageBitmap(await (await fetch("data:image/png;base64," + base64)).blob());
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");
    ctx.drawImage(bitmap, 0, 0);
    return {
      dimensions: [bitmap.width, bitmap.height],
      covered: [Array.from(ctx.getImageData(24, 18, 1, 1).data), Array.from(ctx.getImageData(110, 72, 1, 1).data)],
      outside: Array.from(ctx.getImageData(150, 100, 1, 1).data),
    };
  }, bytes.toString("base64"));
  expect(pixels.dimensions).toEqual([160, 120]);
  expect(pixels.covered).toEqual([[0, 0, 0, 255], [0, 0, 0, 255]]);
  expect(pixels.outside).not.toEqual([0, 0, 0, 255]);
  await page.getByRole("button", { name: "復原上一區" }).click();
  await expect(page.getByRole("button", { name: "下載 PNG" })).toBeDisabled();
});

test("converts two real HEIC files into JPEGs through a same-origin decoder", async ({ page, baseURL }) => {
  const requests: string[] = [];
  page.context().on("request", request => requests.push(request.url()));
  await page.goto("/");
  await page.getByRole("button", { name: "HEIC 批次轉 JPG" }).click();
  const file = await readFile(new URL("./fixtures/blocks.heic", import.meta.url));
  await page.getByLabel("選擇處理檔案").setInputFiles([
    { name: "first.HEIC", mimeType: "", buffer: file },
    { name: "second.heif", mimeType: "image/heif", buffer: file },
  ]);
  expect(requests.some(url => url.includes("/wasm/heif/"))).toBe(false);
  await page.getByRole("button", { name: "轉成 JPG", exact: true }).click();
  await expect(page.getByText("已轉換 2 張 JPG", { exact: false })).toBeVisible();
  const entries = unzipSync(new Uint8Array(await download(page, "下載 JPG ZIP")));
  expect(Object.keys(entries)).toEqual(["01-first-export.jpg", "02-second-export.jpg"]);
  for (const bytes of Object.values(entries)) {
    expect([...bytes.slice(0, 2)]).toEqual([255, 216]);
    const dimensions = await page.evaluate(async base64 => {
      const bitmap = await createImageBitmap(await (await fetch("data:image/jpeg;base64," + base64)).blob());
      return [bitmap.width, bitmap.height];
    }, Buffer.from(bytes).toString("base64"));
    expect(dimensions).toEqual([32, 24]);
  }
  const decoderRequests = requests.filter(url => url.includes("/wasm/heif/"));
  expect(decoderRequests).toHaveLength(1);
  expect(new URL(decoderRequests[0]).origin).toBe(new URL(baseURL ?? page.url()).origin);
});

test("detects vertical overlap, supports manual adjustment, and exports a long PNG on mobile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "截圖長圖拼接" }).click();
  await page.getByLabel("選擇處理檔案").setInputFiles([
    await screenshot(page, "lower.png", 120, 160),
    await screenshot(page, "upper.png", 0, 160),
  ]);
  await page.getByRole("button", { name: "上移 upper.png" }).click();
  await page.getByRole("button", { name: "拼接截圖", exact: true }).click();
  await expect(page.getByText(/160 × 280 px/)).toBeVisible();
  await expect(page.getByPlaceholder("自動：40")).toBeVisible();
  await page.getByLabel("第 2 張上方重疊（px）").fill("32");
  await expect(page.getByRole("button", { name: "下載 PNG" })).toBeDisabled();
  await page.getByRole("button", { name: "拼接截圖", exact: true }).click();
  await expect(page.getByText(/160 × 288 px/)).toBeVisible();
  const bytes = await download(page, "下載 PNG");
  expect(bytes.readUInt32BE(16)).toBe(160);
  expect(bytes.readUInt32BE(20)).toBe(288);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
