import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import ts from "typescript";

export function loadTypeScriptModule(relativePath, requireStubs = {}) {
  const fileUrl = new URL(relativePath, import.meta.url);
  const source = readFileSync(fileURLToPath(fileUrl), "utf8");
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  }).outputText;
  const moduleRecord = { exports: {} };
  const localRequire = createRequire(fileUrl);
  const requireShim = (specifier) =>
    Object.hasOwn(requireStubs, specifier)
      ? requireStubs[specifier]
      : localRequire(specifier);
  new Function("require", "module", "exports", output)(
    requireShim,
    moduleRecord,
    moduleRecord.exports
  );
  return moduleRecord.exports;
}
