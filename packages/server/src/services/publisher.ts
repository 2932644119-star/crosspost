import type { PlatformId, PublishInput, PublishResult, PublishProgress } from "@crosspost/core";
import { getAdapter } from "./adapter-registry.js";
import { renderForPlatform } from "./renderer.js";
import { db } from "../db/index.js";
import { articles, articlePlatforms, platformSessions } from "../db/schema.js";
import { eq } from "drizzle-orm";
import { v4 as uuid } from "uuid";

interface PublishJob {
  publishId: string;
  articleId: string;
  articleTitle: string;
  markdown: string;
  platforms: PlatformId[];
  listeners: Set<(event: PublishProgress) => void>;
  results: PublishResult[];
}

const activeJobs = new Map<string, PublishJob>();

export function createPublishJob(
  articleId: string,
  platforms: PlatformId[]
): string {
  const article = db.select().from(articles).where(eq(articles.id, articleId)).get();
  if (!article) throw new Error("Article not found");

  const publishId = uuid();

  const job: PublishJob = {
    publishId,
    articleId,
    articleTitle: article.title,
    markdown: article.content,
    platforms,
    listeners: new Set(),
    results: [],
  };

  activeJobs.set(publishId, job);

  // Start async publish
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

async function executeJob(job: PublishJob) {
  const now = new Date().toISOString();

  for (const platformId of job.platforms) {
    const adapter = getAdapter(platformId);
    const recordId = uuid();

    // Create article_platforms record
    db.insert(articlePlatforms).values({
      id: recordId,
      articleId: job.articleId,
      publishId: job.publishId,
      platformId,
      platformContent: "",
      status: "converting",
      createdAt: now,
    }).run();

    // Emit progress
    const emit = (progress: PublishProgress) => {
      progress.publishId = job.publishId;
      job.listeners.forEach((fn) => fn(progress));
    };

    try {
      // Step: Convert
      emit({ publishId: job.publishId, platformId, phase: "converting", message: "正在转换格式...", percent: 10 });
      const renderResult = await renderForPlatform(job.markdown, platformId);

      // Update record with converted content
      db.update(articlePlatforms).set({
        platformContent: renderResult.platformContent,
        status: "publishing",
      }).where(eq(articlePlatforms.id, recordId)).run();

      emit({ publishId: job.publishId, platformId, phase: "converting", message: "转换完成", percent: 20 });

      if (!adapter) {
        throw new Error(`Unknown platform: ${platformId}`);
      }

      // Get session
      const session = db.select().from(platformSessions).where(eq(platformSessions.platformId, platformId)).get();
      if (!session?.cookies && !session?.browserState) {
        throw new Error(`平台 ${platformId} 未登录`);
      }

      const adapterSession = {
        platformId: session.platformId as PlatformId,
        cookies: session.cookies || undefined,
        browserState: session.browserState || undefined,
        expiresAt: session.expiresAt,
      };

      // Step: Uploading images (placeholder for now)
      emit({ publishId: job.publishId, platformId, phase: "uploading_images", message: "准备发布...", percent: 30 });

      // Step: Publish
      const result = await adapter.publish(adapterSession, {
        title: job.articleTitle,
        platformContent: renderResult.platformContent,
      }, (p) => {
        emit(p);
      });

      // Update record
      db.update(articlePlatforms).set({
        publishUrl: result.url || null,
        status: result.success ? "published" : "failed",
        errorMessage: result.error || null,
        publishedAt: result.success ? new Date().toISOString() : null,
      }).where(eq(articlePlatforms.id, recordId)).run();

      job.results.push(result);
      emit({
        publishId: job.publishId,
        platformId,
        phase: result.success ? "done" : "error",
        message: result.success ? "发布成功" : (result.error || "发布失败"),
        percent: 100,
      });

    } catch (err: any) {
      db.update(articlePlatforms).set({
        status: "failed",
        errorMessage: err.message || String(err),
      }).where(eq(articlePlatforms.id, recordId)).run();

      const result: PublishResult = {
        success: false,
        error: err.message || String(err),
        platformId,
      };
      job.results.push(result);

      emit({
        publishId: job.publishId,
        platformId,
        phase: "error",
        message: result.error || "未知错误",
        percent: 100,
      });
    }
  }

  // Clean up after some time
  setTimeout(() => activeJobs.delete(job.publishId), 60000);
}