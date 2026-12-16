import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const trackedFiles = execFileSync(
  "git",
  ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
  {
  encoding: "utf8",
  },
)
  .split("\0")
  .filter(Boolean);

const forbiddenFiles = trackedFiles.filter(
  (file) => /(^|\/)(?:\.env|\.dev\.vars)(?:\.|$)/.test(file) || /\.(?:pem|key|p12|pfx)$/i.test(file),
);

const signatures = [
  ["private key", /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/],
  ["GitHub token", /\b(?:gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,})\b/],
  ["OpenAI-style secret", /\bsk-(?:proj-)?[A-Za-z0-9_-]{32,}\b/],
  ["AWS access key", /\bAKIA[0-9A-Z]{16}\b/],
  ["Slack token", /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/],
  ["Cloudflare account token", /\bcfat_[A-Za-z0-9_-]{20,}\b/],
];

const findings = forbiddenFiles.map((file) => `${file}: sensitive file type is tracked`);

for (const file of trackedFiles) {
  let content;
  try {
    content = readFileSync(file, "utf8");
  } catch {
    continue;
  }
  if (content.includes("\0")) continue;

  for (const [label, pattern] of signatures) {
    if (pattern.test(content)) findings.push(`${file}: possible ${label}`);
  }
}

if (findings.length) {
  console.error(`Secret scan failed:\n${findings.map((item) => `- ${item}`).join("\n")}`);
  process.exitCode = 1;
} else {
  console.log(`Secret scan passed (${trackedFiles.length} repository files checked).`);
}
