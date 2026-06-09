import type { PlatformId, PublishInput, PublishResult, PublishProgress } from "@crosspost/core";
import { getAdapter } from "./adapter-registry.js";
import { renderForPlatform } from "./renderer.js";
import { db } from "../db/index.js";
import { articles, articlePlatforms, platformSessions } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

interface PublishJob {
  publishId: string;
  articleId: string;
  articleTitle: string;
  markdown: string;
  platforms: PlatformId[];
  listeners: Set<(event: PublishProgress) => void>;
  results: PublishResult[];
  scheduledAt?: string;
}

const activeJobs = new Map<string, PublishJob>();

export function createPublishJob(
  articleId: string,
  platforms: PlatformId[],
  scheduledAt?: string
): string {
  const article = db.select().from(articles).where(eq(articles.id, articleId)).get();
  if (!article) throw new Error("Article not found");

  const publishId = uuid();
  const now = new Date().toISOString();

  const job: PublishJob = {
    publishId,
    articleId,
    articleTitle: article.title,
    markdown: article.content,
    platforms,
    listeners: new Set(),
    results: [],
    scheduledAt,
  };

  activeJobs.set(publishId, job);

  // If scheduled, store records and return
  if (scheduledAt) {
    for (const platformId of platforms) {
      db.insert(articlePlatforms).values({
        id: uuid(), articleId, publishId, platformId,
        platformContent: "", status: "scheduled",
        scheduledAt, createdAt: now,
      }).run();
    }
    job.listeners.forEach((fn) => fn({
      publishId, platformId: "", phase: "done",
      message: "\u5df2\u5b9a\u65f6: " + scheduledAt, percent: 100,
    }));
    return publishId;
  }

  executeJob(job);
  return publishId;
}

export function subscribeToJob(
  publishId: string,
  listener: (event: PublishProgress) => void
): () => void {
  const job = activeJobs.get(publishId);
  if (!job) throw new Error("Job not found");
  job.listeners.add(listener);
  return () => job.listeners.delete(listener);
}

async function uploadImages(
  content: string, platformId: PlatformId, adapter: any,
  session: any, emit: (p: PublishProgress) => void
): Promise<string> {
  const imgRegex = /!\[([^\]]*)\]\(([^)]+)\)/g;
  const images: Array<{ full: string; alt: string; url: string }> = [];
  let match;
  while ((match = imgRegex.exec(content)) !== null) {
    images.push({ full: match[0], alt: match[1], url: match[2] });
  }
  if (images.length === 0) return content;
  let result = content;
  let uploaded = 0;
  for (const img of images) {
    try {
      let fileBuffer: Buffer;
      if (img.url.startsWith("/uploads/")) {
        const localPath = join(process.cwd(), "data", img.url);
        if (!existsSync(localPath)) continue;
        fileBuffer = readFileSync(localPath);
      } else if (img.url.startsWith("http")) {
        continue;
      } else continue;

      emit({
        publishId: "", platformId,
        phase: "uploading_images",
        message: "\u4e0a\u4f20\u56fe\u7247 (" + (uploaded + 1) + "/" + images.length + ")...",
        percent: 30 + Math.floor((uploaded / Math.max(images.length, 1)) * 20),
      });

      const platformUrl = await adapter.uploadImage(session, fileBuffer);
      if (platformUrl && platformUrl !== "uploaded") {
        result = result.replace(img.full, "![" + img.alt + "](" + platformUrl + ")");
        uploaded++;
      }
    } catch (err: any) {
      console.warn("[publisher] Image upload failed:", err.message);
    }
  }
  return result;
}

export async function executeJob(job: PublishJob) {
  const now = new Date().toISOString();
  for (const platformId of job.platforms) {
    const adapter = getAdapter(platformId);
    const recordId = uuid();
    db.insert(articlePlatforms).values({
      id: recordId, articleId: job.articleId, publishId: job.publishId,
      platformId, platformContent: "", status: "converting", createdAt: now,
    }).run();

    const emit = (progress: PublishProgress) => {
      progress.publishId = job.publishId;
      job.listeners.forEach((fn) => fn(progress));
    };

    try {
      emit({ publishId: job.publishId, platformId, phase: "converting", message: "\u6b63\u5728\u8f6c\u6362\u683c\u5f0f...", percent: 10 });
      const renderResult = await renderForPlatform(job.markdown, platformId);
      emit({ publishId: job.publishId, platformId, phase: "converting", message: "\u8f6c\u6362\u5b8c\u6210", percent: 20 });

      if (!adapter) throw new Error("Unknown platform: " + platformId);

      const session = db.select().from(platformSessions).where(eq(platformSessions.platformId, platformId)).get();
      if (!session?.cookies && !session?.browserState) {
        throw new Error("\u5e73\u53f0 " + platformId + " \u672a\u767b\u5f55");
      }

      const adapterSession = {
        platformId: session.platformId as PlatformId,
        cookies: session.cookies || undefined,
        browserState: session.browserState || undefined,
        expiresAt: session.expiresAt,
      };

      emit({ publishId: job.publishId, platformId, phase: "uploading_images", message: "\u51c6\u5907\u4e0a\u4f20\u56fe\u7247...", percent: 25 });
      const finalContent = await uploadImages(renderResult.platformContent, platformId, adapter, adapterSession, emit);

      db.update(articlePlatforms).set({
        platformContent: finalContent, status: "publishing",
      }).where(eq(articlePlatforms.id, recordId)).run();

      emit({ publishId: job.publishId, platformId, phase: "uploading_images", message: "\u51c6\u5907\u53d1\u5e03...", percent: 40 });

      const result = await adapter.publish(adapterSession, {
        title: job.articleTitle, platformContent: finalContent,
      }, (p) => emit(p));

      db.update(articlePlatforms).set({
        publishUrl: result.url || null,
        status: result.success ? "published" : "failed",
        errorMessage: result.error || null,
        publishedAt: result.success ? new Date().toISOString() : null,
      }).where(eq(articlePlatforms.id, recordId)).run();

      job.results.push(result);
      emit({ publishId: job.publishId, platformId, phase: result.success ? "done" : "error", message: result.success ? "\u53d1\u5e03\u6210\u529f" : (result.error || "\u53d1\u5e03\u5931\u8d25"), percent: 100 });

    } catch (err: any) {
      db.update(articlePlatforms).set({
        status: "failed", errorMessage: err.message || String(err),
      }).where(eq(articlePlatforms.id, recordId)).run();
      const result: PublishResult = { success: false, error: err.message || String(err), platformId };
      job.results.push(result);
      emit({ publishId: job.publishId, platformId, phase: "error", message: result.error || "\u672a\u77e5\u9519\u8bef", percent: 100 });
    }
  }
  setTimeout(() => activeJobs.delete(job.publishId), 60000);
}

// ---- Scheduler ----
let schedulerTimer: ReturnType<typeof setInterval> | null = null;

export function startScheduler() {
  if (schedulerTimer) return;
  schedulerTimer = setInterval(async () => {
    try {
      const now = new Date().toISOString();
      const due = db.select().from(articlePlatforms)
        .where(eq(articlePlatforms.status, "scheduled"))
        .all()
        .filter((p: any) => p.scheduledAt && p.scheduledAt <= now);

      for (const platform of due) {
        console.log("[scheduler] Executing:", platform.publishId, platform.platformId);
        db.update(articlePlatforms).set({
          status: "converting", scheduledAt: null,
        }).where(eq(articlePlatforms.id, platform.id)).run();

        const job = activeJobs.get(platform.publishId);
        if (job) {
          executeJob(job);
        } else {
          const article = db.select().from(articles).where(eq(articles.id, platform.articleId)).get();
          if (article) {
            const newJob: PublishJob = {
              publishId: platform.publishId,
              articleId: platform.articleId,
              articleTitle: article.title,
              markdown: article.content,
              platforms: [platform.platformId],
              listeners: new Set(),
              results: [],
            };
            activeJobs.set(platform.publishId, newJob);
            executeJob(newJob);
          }
        }
      }
    } catch (err: any) {
      console.warn("[scheduler] Error:", err.message);
    }
  }, 60000);
  console.log("[scheduler] Started");
}

export function stopScheduler() {
  if (schedulerTimer) { clearInterval(schedulerTimer); schedulerTimer = null; }
}