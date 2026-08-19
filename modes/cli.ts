import chalk from "chalk";
import { select, isCancel, cancel } from "@clack/prompts";
import { runAgentMode } from "./agent/orchestrator";
import { runAskMode } from "./ask/orchestrator-ask";

export async function runCliMode() {
  while (true) {
    const mode = await select({
      message: "Choose CLI sub-mode",
      options: [
        { value: "agent", label: "Agent Mode" },

        { value: "ask", label: "Ask Mode" },
        { value: "back", label: "← Back to main menu" },
      ],
    });
    if (isCancel(mode)) {
      cancel("Operation cancelled by user");
      process.exit(0);
    }
    if (mode === "back") {
      return runCliMode();
    }
    if (mode === "agent") {
      await runAgentMode();
    }
    if (mode === "ask") {
      await runAskMode();
    }

    if (mode !== "agent" && mode !== "ask") {
      console.log(chalk.yellow("\nThat mode is not implemented yet.\n"));
    }
  }
}
