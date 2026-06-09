import { describe, it, expect, beforeAll } from "vitest";
import { Hono } from "hono";
import { articlesRoute } from "../routes/articles.js";

// Create a test app with only articles route
const testApp = new Hono();
testApp.route("/api/articles", articlesRoute);

describe("Articles API", () => {
  let createdId: string;

  it("GET /api/articles returns empty list initially", async () => {
    const res = await testApp.request("/api/articles");
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.articles).toBeDefined();
    expect(Array.isArray(data.articles)).toBe(true);
  });

  it("POST /api/articles creates an article", async () => {
    const res = await testApp.request("/api/articles", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Test Article", content: "# Hello\n\nWorld", tags: ["test"] }),
    });
    expect(res.status).toBe(201);
    const data = await res.json() as any;
    expect(data.id).toBeTruthy();
    expect(data.title).toBe("Test Article");
    expect(data.content).toBe("# Hello\n\nWorld");
    createdId = data.id;
  });

  it("GET /api/articles/:id returns the created article", async () => {
    const res = await testApp.request("/api/articles/" + createdId);
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.id).toBe(createdId);
    expect(data.title).toBe("Test Article");
  });

  it("GET /api/articles/:id returns 404 for unknown ID", async () => {
    const res = await testApp.request("/api/articles/nonexistent");
    expect(res.status).toBe(404);
  });

  it("PUT /api/articles/:id updates an article", async () => {
    const res = await testApp.request("/api/articles/" + createdId, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: "Updated", content: "Updated content" }),
    });
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.title).toBe("Updated");
  });

  it("list now contains the created article", async () => {
    const res = await testApp.request("/api/articles");
    const data = await res.json() as any;
    expect(data.articles.length).toBeGreaterThan(0);
    const found = data.articles.find((a: any) => a.id === createdId);
    expect(found).toBeDefined();
    expect(found.title).toBe("Updated");
  });

  it("DELETE /api/articles/:id deletes an article", async () => {
    const res = await testApp.request("/api/articles/" + createdId, {
      method: "DELETE",
    });
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.ok).toBe(true);
  });

  it("deleted article returns 404", async () => {
    const res = await testApp.request("/api/articles/" + createdId);
    expect(res.status).toBe(404);
  });
});

describe("Images API", () => {
  it("GET /api/images/list returns files array", async () => {
    const imagesRoute = (await import("../routes/images.js")).imagesRoute;
    const imgApp = new Hono();
    imgApp.route("/api/images", imagesRoute);

    const res = await imgApp.request("/api/images/list");
    expect(res.status).toBe(200);
    const data = await res.json() as any;
    expect(data.files).toBeDefined();
    expect(Array.isArray(data.files)).toBe(true);
  });
});