// Node 시험 · 도구에서 프로그램 JS 를 불러오는 곳 한 곳 — 파일을 옮기면 여기만 고침
//  const PC = require("../load.js")(["calc", "xlsx", "model"]);  (util 은 항상 먼저)
"use strict";
const path = require("path");
const ROOT = path.resolve(__dirname, "..", "..");
const JS = path.join(ROOT, "static", "js");
const FILES = {
  util: "common/util", icons: "common/icons", ui: "common/ui",
  calc: "core/calc", "calc-sim": "core/calc-sim", model: "core/model", "settings-io": "core/settings-io", xlsx: "core/xlsx", workbook: "core/workbook", formula: "core/formula", store: "core/store",
  report: "report/report", template: "report/template", working: "report/working", "builtin-templates": "report/builtin-templates",
  "app-modals": "app/app-modals", config: "config/app-config"
};
function load(names) {
  const PC = require(path.join(JS, FILES.util + ".js"));
  (names || []).forEach(n => { if (!FILES[n]) throw new Error(`load.js: unknown file ${n}`); require(path.join(JS, FILES[n] + ".js")); });
  return PC;
}
load.ROOT = ROOT;
load.JS = JS;
load.TESTS = __dirname;
module.exports = load;
