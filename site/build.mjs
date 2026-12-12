// The page runs the same compiled engine as the command line.
import { cpSync } from "node:fs";

for (const name of ["tools", "scan", "compare"]) cpSync(`dist/${name}.js`, `site/engine/${name}.js`);
