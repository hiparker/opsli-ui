const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("node:path");
const read = (file) =>
  fs.readFileSync(path.join(__dirname, "..", "src", file), "utf8");
const { transformSync } = require("@babel/core");
const { runInNewContext } = require("node:vm");
const { parseComponent, compile } = require("vue-template-compiler");
function load(src, modules) {
  const result = transformSync(src, {
    configFile: false,
    babelrc: false,
    plugins: ["@babel/plugin-transform-modules-commonjs"],
  });
  const exports = {};
  runInNewContext(result.code, { exports, require: (k) => modules[k] || {} });
  return exports;
}
const component = parseComponent(
  read("views/modules/generator/table/index.vue")
);
assert.deepEqual(compile(component.template.content).errors, []);
function fixture(data) {
  const calls = [];
  const api = load(read("api/generator/tableManagement.js"), {
    "@/utils/request": async (req) => {
      calls.push(req);
      return { data, msg: "ok" };
    },
  });
  const page = load(component.script.content, {
    "@/api/generator/tableManagement": api,
  }).default;
  const ctx = {
    $baseMessage() {},
    $baseConfirm(text, title, confirm) {
      ctx.confirm = confirm;
      ctx.text = text;
    },
    fetchData() {
      ctx.refreshed = true;
    },
  };
  const run = () =>
    page.methods.handleSync.call(ctx, { id: "123", tableName: "orders" });
  return { calls, ctx, run };
}
const data = {
  tableName: "orders",
  operation: "add",
  columns: ["note varchar(30)"],
  fingerprint: "abc",
};
test("旧版打开预览不写入，用户确认才携带校验值", async () => {
  const { calls, ctx, run } = fixture(data);
  await run();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, "/api/v1/generator/table/syncPreview");
  assert.match(ctx.text, /note varchar/);
  await ctx.confirm();
  assert.equal(calls[1].url, "/api/v1/generator/table/sync");
  assert.equal(calls[1].params.fingerprint, "abc");
  assert.equal(calls[1].params.id, "123");
  assert.equal(ctx.refreshed, true);
});
test("旧版不接受错表或缺少校验值的预览", async () => {
  for (const invalid of [
    { ...data, tableName: "other" },
    { ...data, fingerprint: "" },
    null,
  ]) {
    const { calls, ctx, run } = fixture(invalid);
    await run();
    assert.equal(calls.length, 1);
    assert.equal(ctx.confirm, undefined);
  }
});

test("常用字段使用 deleted 作为逻辑删除标识，已有同名字段时拒绝重复添加", () => {
  const step = parseComponent(
    read("views/modules/generator/table/components/edit/step/TableDataStep.vue")
  );
  const editor = load(step.script.content, {}).default;
  const errors = [];
  const form = {
    ...editor.data(),
    ...editor.methods,
    $message: { error: (message) => errors.push(message) },
  };
  const field = form.BuiltInFields.find((f) => f.fieldComments === "删除");
  assert.equal(field.fieldName, "deleted");
  form.BuiltInFieldsSelect = [field.fieldName];
  form.changeBuiltInFieldsSelect();
  form.AddDefaultFields();
  assert.equal(form.tableFormCurr[0].fieldName, "deleted");
  assert.equal(form.BuiltInFieldsSelect.length, 0);
  form.AddDefaultFields();
  assert.equal(form.tableFormCurr.length, 1);

  // 即使确认前没有触发复选框的 change 事件，也要过滤已存在的列。
  form.BuiltInFieldsSelect = ["deleted", "version"];
  form.AddDefaultFields();
  assert.deepEqual(errors, ["已存在字段：deleted"]);
  assert.deepEqual(Array.from(form.tableFormCurr, (f) => f.fieldName), [
    "deleted",
    "version",
  ]);
});
