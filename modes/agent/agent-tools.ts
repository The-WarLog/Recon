import { tool, zodSchema } from "ai";
import type { ToolExecutor } from "./tool-executor";
import z from "zod";

const marketQuoteInput = z.object({
  midPrice: z.number().finite().positive().describe("Current market mid-price"),
  currentSpread: z
    .number()
    .finite()
    .positive()
    .describe("Current bid-ask spread in price units, not percentage"),
  shortTermMovePct: z
    .number()
    .finite()
    .describe("Recent signed price move in percent; positive means upward pressure"),
  volatilityPct: z
    .number()
    .finite()
    .nonnegative()
    .describe("Recent volatility in percent, e.g. 0.30 means 0.30%"),
  orderFlowImbalance: z
    .number()
    .finite()
    .min(-1)
    .max(1)
    .default(0)
    .describe("Signed order-flow imbalance from -1 (strong sell pressure) to +1 (strong buy pressure)"),
  inventory: z
    .number()
    .finite()
    .describe("Current signed inventory; positive is long and negative is short"),
  inventoryLimit: z
    .number()
    .finite()
    .positive()
    .describe("Maximum absolute inventory used to normalize inventory skew"),
  riskSensitivity: z
    .number()
    .finite()
    .min(0)
    .max(1)
    .default(0.5)
    .describe("How strongly the quote reacts to risk, from 0 (low) to 1 (high)"),
});

type MarketQuoteInput = z.infer<typeof marketQuoteInput>;

function roundPrice(value: number): number {
  return Number(value.toFixed(6));
}

/**
 * Builds a reservation-price quote with volatility, order-flow toxicity,
 * momentum, and inventory adjustments. This is analysis only, not execution.
 */
function analyzeMarketQuote({
  midPrice,
  currentSpread,
  shortTermMovePct,
  volatilityPct,
  orderFlowImbalance,
  inventory,
  inventoryLimit,
  riskSensitivity,
}: MarketQuoteInput) {
  const inventoryRatio = Math.max(
    -1,
    Math.min(1, inventory / inventoryLimit),
  );

  // Convert percentage inputs and normalized order flow into price-unit buffers.
  const volatilityBuffer =
    midPrice * (volatilityPct / 100) * riskSensitivity;
  const flowBuffer =
    midPrice * Math.abs(orderFlowImbalance) * 0.001 * riskSensitivity;
  const momentumBuffer =
    midPrice * (Math.abs(shortTermMovePct) / 100) * riskSensitivity * 0.5;
  const halfSpread =
    currentSpread / 2 + volatilityBuffer + flowBuffer + momentumBuffer;

  // Informed directional pressure shifts the reservation price with the flow.
  // Long inventory shifts it down; short inventory shifts it up to encourage rebalancing.
  const momentumAdjustment =
    midPrice * (shortTermMovePct / 100) * riskSensitivity * 0.5;
  const orderFlowAdjustment =
    midPrice * orderFlowImbalance * 0.001 * riskSensitivity;
  const inventoryAdjustment =
    halfSpread * inventoryRatio * riskSensitivity;
  const reservationPrice =
    midPrice + momentumAdjustment + orderFlowAdjustment - inventoryAdjustment;

  const bidPrice = Math.max(0, reservationPrice - halfSpread);
  const askPrice = reservationPrice + halfSpread;

  const moveToVolatilityRatio =
    Math.abs(shortTermMovePct) / Math.max(volatilityPct, 0.01);
  const normalizedMoveRisk = Math.min(1, moveToVolatilityRatio / 2);
  const toxicityScore = Math.min(
    1,
    0.5 * normalizedMoveRisk + 0.5 * Math.abs(orderFlowImbalance),
  );

  const inventoryRisk = Math.abs(inventoryRatio);
  let riskLevel: "low" | "moderate" | "high" = "low";
  if (
    toxicityScore >= 0.75 ||
    volatilityPct >= 1 ||
    inventoryRisk >= 0.95
  ) {
    riskLevel = "high";
  } else if (
    toxicityScore >= 0.4 ||
    volatilityPct >= 0.5 ||
    inventoryRisk >= 0.8
  ) {
    riskLevel = "moderate";
  }

  const riskReasons: string[] = [];
  if (Math.abs(orderFlowImbalance) >= 0.7) {
    riskReasons.push("order flow is strongly one-sided and may be toxic");
  } else if (Math.abs(orderFlowImbalance) >= 0.4) {
    riskReasons.push("order flow is meaningfully imbalanced");
  }
  if (moveToVolatilityRatio >= 1.5) {
    riskReasons.push("directional price movement is large relative to volatility");
  } else if (moveToVolatilityRatio >= 0.75) {
    riskReasons.push("directional price movement warrants caution");
  }
  if (volatilityPct >= 1) {
    riskReasons.push("volatility is elevated");
  } else if (volatilityPct >= 0.5) {
    riskReasons.push("volatility is above the normal range");
  }
  if (Math.abs(inventoryRatio) >= 0.8) {
    riskReasons.push("inventory is close to its configured limit");
  }

  return {
    bidPrice: roundPrice(bidPrice),
    askPrice: roundPrice(askPrice),
    quoteWidth: roundPrice(askPrice - bidPrice),
    reservationPrice: roundPrice(reservationPrice),
    riskLevel,
    toxicityScore: Number(toxicityScore.toFixed(4)),
    riskReasons:
      riskReasons.length > 0
        ? riskReasons
        : ["no elevated order-flow, directional, volatility, or inventory signal detected"],
    inventoryRatio: Number(inventoryRatio.toFixed(4)),
    adjustments: {
      volatilityBuffer: roundPrice(volatilityBuffer),
      orderFlowBuffer: roundPrice(flowBuffer),
      momentumBuffer: roundPrice(momentumBuffer),
      momentumAdjustment: roundPrice(momentumAdjustment),
      orderFlowAdjustment: roundPrice(orderFlowAdjustment),
      inventoryAdjustment: roundPrice(inventoryAdjustment),
    },
    note: "Illustrative quote based only on the supplied snapshot; not a live order or profitability guarantee.",
  };
}

export function createAgentTools(executor: ToolExecutor) {
  return {
    read_file: tool({
      description:
        "Read a text file from the workspace. Use a path relative to the project root.",
      inputSchema: z.object({
        path: z.string().describe("Relative file path"),
      }),
      execute: async ({ path: p }) => executor.readFile(p),
    }),
    create_file: tool({
      description:
        "Stage creation of a new file (not written until the user approves).",
      inputSchema: z.object({
        path: z.string(),
        content: z.string(),
      }),
      execute: async ({ path, content }) => executor.createFile(path, content),
    }),

    modify_file: tool({
      description:
        "Stage a full-file replacement for an existing file (pending approval).",
      inputSchema: z.object({
        path: z.string(),
        content: z.string().describe("Complete new file contents"),
      }),
      execute: async ({ path, content }) => executor.modifyFile(path, content),
    }),

    delete_file: tool({
      description: "Stage deletion of a file (pending approval).",
      inputSchema: z.object({
        path: z.string(),
      }),
      execute: async ({ path: p }) => executor.deleteFile(p),
    }),

    create_folder: tool({
      description:
        "Stage creation of a directory tree (pending approval). Uses mkdir -p on apply.",
      inputSchema: z.object({
        path: z.string().describe("Relative directory path"),
      }),
      execute: async ({ path: p }) => executor.createFolder(p),
    }),

    list_files: tool({
      description: "List files and directories under a path.",
      inputSchema: z.object({
        path: z.string(),
        recursive: z.boolean().optional().default(false),
      }),
      execute: async ({ path: p, recursive }) =>
        executor.listFiles(p, recursive),
    }),

    search_files: tool({
      description:
        'Find files matching a glob pattern (e.g. "*.ts", "**/*.md"). Optional content substring filter.',
      inputSchema: z.object({
        root: z.string().describe("Directory to search, relative to root"),
        pattern: z
          .string()
          .describe("Glob-like pattern using * and ** (forward slashes)"),
        content_contains: z.string().optional(),
      }),
      execute: async ({ root, pattern, content_contains }) =>
        executor.searchFiles(root, pattern, content_contains),
    }),

    scrape_url: tool({
      description:
        "Scrape a web page and return its content as markdown. Use this to read documentation, articles, or any public web page. Returns the main content with navigation/footer noise stripped out.",
      inputSchema: z.object({
        url: z
          .string()
          .url()
          .describe("The full URL to scrape (must start with http:// or https://)"),
      }),
      execute: async ({ url }) => executor.scrapeUrl(url),
    }),

    analyze_market_quote: tool({
      description:
        "Analyze a supplied market snapshot and return adverse-selection-aware bid/ask quotes. Widens quotes for volatility and one-sided order flow, shifts the reservation price for momentum and order-flow pressure, skews for inventory, and reports a toxicity score. Analysis only: it does not place orders or connect to an exchange.",
      inputSchema: marketQuoteInput,
      execute: async (input) => analyzeMarketQuote(input),
    }),
  };
}
