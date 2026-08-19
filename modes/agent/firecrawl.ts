import Firecrawl from "@mendable/firecrawl-js";

let client: Firecrawl | null = null;

function getClient(): Firecrawl {
  if (!client) {
    const apiKey = process.env.FIRECRAWL_API_KEY;
    if (!apiKey) {
      throw new Error(
        "FIRECRAWL_API_KEY is not set. Add it to your .env file.\n" +
          "Get one at https://firecrawl.dev",
      );
    }
    client = new Firecrawl({ apiKey });
  }
  return client;
}

export interface ScrapeResult {
  url: string;
  markdown: string;
  metadata?: {
    title?: string;
    description?: string;
    language?: string;
    sourceURL?: string;
  };
}

/**
 * Scrape a URL and return its content as markdown.
 * Uses onlyMainContent to strip nav/footer/sidebar noise.
 */
export async function scrapeUrl(url: string): Promise<ScrapeResult> {
  const app = getClient();

  // SDK v4 returns the Document directly and throws on failure
  const doc: any = await app.scrapeUrl(url, {
    formats: ["markdown"],
    onlyMainContent: true,
  });

  return {
    url,
    markdown: doc?.markdown ?? "(no content extracted)",
    metadata: doc?.metadata
      ? {
          title: doc.metadata.title,
          description: doc.metadata.description,
          language: doc.metadata.language,
          sourceURL: doc.metadata.sourceURL,
        }
      : undefined,
  };
}
