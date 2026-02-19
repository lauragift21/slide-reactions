import {
  cpSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  existsSync,
} from "node:fs";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import pc from "picocolors";

const __dirname = fileURLToPath(new URL(".", import.meta.url));
const templateDir = join(__dirname, "..", "template");

const targetArg = process.argv[2] || "slide-reactions-worker";
const targetDir = resolve(process.cwd(), targetArg);
const projectName = basename(targetDir);

if (existsSync(targetDir)) {
  console.error(pc.red(`\nError: Directory "${targetArg}" already exists.\n`));
  process.exit(1);
}

console.log(pc.bold(`\nCreating ${pc.cyan(projectName)}...\n`));

// Copy template directory
mkdirSync(targetDir, { recursive: true });
cpSync(templateDir, targetDir, { recursive: true });

// Rename _gitignore to .gitignore (npm strips .gitignore from published packages)
const gitignoreSrc = join(targetDir, "_gitignore");
const gitignoreDest = join(targetDir, ".gitignore");
if (existsSync(gitignoreSrc)) {
  const content = readFileSync(gitignoreSrc, "utf-8");
  writeFileSync(gitignoreDest, content);
  // Remove the _gitignore file
  const { unlinkSync } = await import("node:fs");
  unlinkSync(gitignoreSrc);
}

// Update package.json with the project name
const pkgPath = join(targetDir, "package.json");
const pkg = JSON.parse(readFileSync(pkgPath, "utf-8"));
pkg.name = projectName;
writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n");

// Update wrangler.jsonc with the project name
const wranglerPath = join(targetDir, "wrangler.jsonc");
const wranglerContent = readFileSync(wranglerPath, "utf-8");
writeFileSync(
  wranglerPath,
  wranglerContent.replace("slide-reactions-worker", projectName),
);

console.log(pc.green("Done! ") + "Your reactions worker is ready.\n");
console.log("Next steps:\n");
console.log(`  ${pc.bold("cd")} ${targetArg}`);
console.log(`  ${pc.bold("npm install")}`);
console.log(
  `  ${pc.bold("npm run dev")}       ${pc.dim("# Start local dev server on :8787")}`,
);
console.log(
  `  ${pc.bold("npm run deploy")}    ${pc.dim("# Deploy to Cloudflare Workers")}\n`,
);
console.log(
  pc.dim("Then use the worker URL in your slide-reactions client:\n"),
);
console.log(
  `  ${pc.cyan('<ReactionBubble serverUrl="wss://your-worker.workers.dev" slideId={slideId} />')}\n`,
);
