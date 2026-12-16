// 使用项目已有的 Babel 和 Axios，在 Node 16.20+ 下执行 node --test tests/download.test.cjs
const { test } = require("node:test");
const assert = require("node:assert/strict");
const { Blob } = require("node:buffer");
const { transformFileSync } = require("@babel/core");
const { runInNewContext } = require("node:vm");
const axios = require("axios");
const config = require("../src/config");

// 用真实的请求和响应拦截器，只替换浏览器、界面和 HTTP 传输
function client(reply, confirm = false) {
  const events = [];
  const location = {
    href: "http://localhost/#/list",
    reload: () => events.push("reload"),
  };
  const vue = {
    prototype: {
      $baseLodash: { includes: (s, key) => s.includes(key) },
      $baseLoading: () => ({ close() {} }),
      $baseConfirm: () => events.push("legacy"),
      $baseMessage: (msg, type) => events.push(type),
      $clearDictList: () => events.push("clear"),
      $confirm: () => {
        events.push("conflict");
        return confirm ? Promise.resolve() : Promise.reject("cancel");
      },
    },
  };
  const modules = {
    vue,
    axios,
    "@/config": config,
    "@/utils/validate": { isArray: Array.isArray },
    "@/store": {
      getters: { "user/accessToken": "current-token" },
      dispatch: async (action) => events.push(action),
    },
    "@/router": { push: async ({ path }) => events.push(path) },
    qs: require("qs"),
    "file-saver": { saveAs: (blob, name) => events.push(name) },
  };
  function load(file) {
    const { code } = transformFileSync(require.resolve(file), {
      configFile: false,
      babelrc: false,
      plugins: ["@babel/plugin-transform-modules-commonjs"],
    });
    const exports = {};
    runInNewContext(code, {
      exports,
      require: (key) => modules[key],
      TextDecoder,
      location,
      window: { location, open: (href) => events.push(href) },
    });
    return exports;
  }
  const request = load("../src/utils/request.js");
  modules["@/utils/request"] = request;
  const calls = [];
  request.default.defaults.adapter = async (config) => {
    calls.push(config);
    return { config, status: 200, headers: {}, ...reply };
  };
  const { downloadFileByData } = load("../src/utils/download.js");
  return { request: request.default, downloadFileByData, events, calls };
}

const url = "/api/v1/generator/logs/create";

test("下载只通过请求头认证，不污染原表单或丢失版本 0", async () => {
  const c = client({
    data: new Blob(["zip"]),
    headers: { "content-disposition": "attachment; filename=source.zip" },
  });
  const form = Object.freeze({ version: 0, [config.tokenName]: "old-token" });
  assert.equal(await c.downloadFileByData(url, form), true);
  assert.equal(c.calls[0].headers.get(config.tokenName), "current-token");
  const uri = c.request.getUri(c.calls[0]);
  assert.match(uri, /version=0/);
  assert.doesNotMatch(uri, /T-Authorization|old-token|current-token/);
  assert.deepEqual(c.events, ["source.zip"]);
});

test("保留 Excel 中文文件名", async () => {
  const name = Buffer.from("用户.xlsx").toString("latin1");
  const c = client({
    data: new Blob(["xlsx"]),
    headers: { "content-disposition": "attachment; filename=" + name },
  });
  assert.equal(
    await c.downloadFileByData("/api/v1/test/excel/export/123"),
    true
  );
  assert.deepEqual(c.events, ["用户.xlsx"]);
});

test("下载冲突只提示一次，不刷新、不落盘、不重试", async () => {
  const c = client({
    data: new Blob(['{"code":10107}'], { type: "application/json" }),
  });
  assert.equal(await c.downloadFileByData(url, { version: 3 }), false);
  assert.deepEqual(c.events, ["conflict"]);
  assert.equal(c.calls.length, 1);
});

test("编辑冲突拒绝成功回调，仅确认后另开页面", async () => {
  const c = client({ data: { code: 10107 } }, true);
  await assert.rejects(c.request.post("/api/v1/edit/update", { version: 0 }));
  assert.deepEqual(c.events, ["conflict", "http://localhost/#/list"]);
  assert.equal(c.calls.length, 1);
});

test("下载遇到登录过期复用登录重置流程", async () => {
  const c = client({ data: new Blob(['{"code":402}']) });
  assert.equal(await c.downloadFileByData(url), false);
  assert.deepEqual(c.events, [
    "error",
    "user/resetAccessToken",
    "reload",
    "clear",
  ]);
});

test("错误页面不能作为附件保存", async () => {
  const c = client({
    data: new Blob(["<html>error</html>"], { type: "text/html" }),
  });
  assert.equal(await c.downloadFileByData(url), false);
  assert.deepEqual(c.events, ["error"]);
});

test("外部下载地址不发送请求", async () => {
  const c = client({});
  assert.equal(await c.downloadFileByData("https://example.com/file"), false);
  assert.equal(c.calls.length, 0);
});

test("原有更新失败提示与普通成功响应保持兼容", async () => {
  const c = client({ data: { code: 10100 } });
  await assert.rejects(c.request.get("/api/v1/demo"));
  assert.deepEqual(c.events, ["legacy"]);
  const success = client({ data: { code: 0, data: "ok" } });
  assert.equal((await success.request.get("/api/v1/demo")).data, "ok");
});
