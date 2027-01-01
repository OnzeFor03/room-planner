import { spawn } from "node:child_process";
import { rename, rm, writeFile } from "node:fs/promises";

const apiDir = "src/app/api";
const parked = ".api-parked";

await rm(parked, { recursive: true, force: true });
await rm("out", { recursive: true, force: true });
await rename(apiDir, parked);

let code = 1;
try {
  code = await new Promise((resolve) => {
    const child = spawn("npx", ["next", "build"], {
      stdio: "inherit",
      env: { ...process.env, STATIC_EXPORT: "1" },
    });
    child.on("exit", (status) => resolve(status ?? 1));
  });
} finally {
  await rename(parked, apiDir);
}

if (code !== 0) process.exit(code);
await writeFile("out/.nojekyll", "");
