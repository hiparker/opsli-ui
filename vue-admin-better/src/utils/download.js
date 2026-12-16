import Vue from "vue";
import { saveAs } from "file-saver";
import request, { handleCode } from "@/utils/request";
import { tokenName } from "@/config";

function attachmentName(disposition, fallback) {
  const encoded = /filename\*\s*=\s*UTF-8''([^;]+)/i.exec(disposition);
  const plain = /filename\s*=\s*(?:"([^"]+)"|([^;]+))/i.exec(disposition);
  try {
    let name;
    if (encoded) {
      name = decodeURIComponent(encoded[1]);
    } else if (plain) {
      name = plain[1] || plain[2];
      // 兼容旧 Excel 接口通过 ISO-8859-1 传输的 UTF-8 文件名
      if (/^[\x00-\xff]+$/.test(name)) {
        const bytes = Uint8Array.from(name, (c) => c.charCodeAt(0));
        name = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      }
    }
    if (name) {
      const base = name.split(/[\\/]/).pop().trim();
      if (/\.(xlsx?|zip)$/i.test(base)) return base;
    }
  } catch {
    // 文件名编码异常时仍可使用默认名称
  }
  return fallback;
}

export async function downloadFileByData(url, data = {}) {
  if (!/^\/api\//.test(url)) {
    Vue.prototype.$baseMessage("文件地址无效", "error");
    return false;
  }
  // 不修改原表单，认证只通过统一请求拦截器的请求头传递
  const params = { ...data };
  delete params[tokenName];
  let response;
  try {
    response = await request({
      url,
      method: "get",
      params,
      responseType: "blob",
      timeout: 180000,
    });
  } catch {
    // 网络和 HTTP 错误已由统一请求拦截器提示
    return false;
  }

  const { data: blob, headers } = response;
  const disposition = headers["content-disposition"] || "";
  try {
    if (
      /^attachment\b/i.test(disposition) &&
      blob.size &&
      !/json|text\/html/i.test(blob.type)
    ) {
      const fallback = url.endsWith("/create") ? "code.zip" : "export.xlsx";
      saveAs(blob, attachmentName(disposition, fallback));
      return true;
    }

    // 业务失败也可能是 HTTP 200，不能把错误内容保存成文件
    const { code, msg } = JSON.parse(await blob.text());
    if (typeof code !== "number" || code === 0 || code === 200) {
      throw new Error("未收到文件");
    }
    handleCode(code, msg);
  } catch {
    Vue.prototype.$baseMessage("未能下载文件，请稍后重试", "error");
  }
  return false;
}
