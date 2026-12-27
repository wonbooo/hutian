# 壶天应用包与开发 SDK

## 先跑通计数器

在仓库根目录安装依赖后，执行以下命令。输出文件已存在时，换一个文件名即可。

```bash
pnpm pack:app examples/counter counter.hutian
```

在桌面选择「添加应用 → 上架软件」，拖入 `counter.hutian`，确认名称、版本和申请权限，先发布到个人坊市。下载并打开后，勾选「本机独立存储」，点击计数器，再次打开验证结果。允许文本传递后，可以把当前数字发到工作流。完整源文件见[计数器示例](../examples/counter)。

## 清单和构建

源码目录使用 `hutian.json` 作为构建入口。

```json
{
  "name": "计数簿",
  "description": "演示多文件打包与本机存储",
  "kind": "html",
  "version": "1.0.0",
  "category": "工具",
  "icon": "cube",
  "entry": "index.html",
  "permissions": ["storage", "transfer"],
  "files": ["style.css", "counter.js"]
}
```

`pnpm pack:app <目录> <输出文件>` 生成 UTF-8 JSON 应用包。发布格式固定为 `"format": "hutian/1"`，`files` 变为相对文件名到文本的映射。文件名使用 ASCII 字母、数字、下划线或连字符。入口放在包内，不允许绝对路径或父目录。文件数最多 128 个，包和展开后的入口分别不超过 1 MiB。

对 HTML，脚本可用 JS 或 TS 并通过 esbuild 合并模块。CSS 直接作为文本。PNG、JPG、WebP、GIF 资源转换成 data URL。入口通过占位符引用文件，展开一次。示例写法如下。

```html
<style>/*{{file:style.css}}*/</style>
<button id="count" type="button">计数</button>
<script>/*{{file:counter.js}}*/</script>
```

Node.js 包设置 `kind` 为 `node`，`entry` 指向源码入口，打包器跟随模块依赖生成 `server.cjs`。容器需要监听 `process.env.PORT`，根页面返回自包含 HTML。允许同应用绝对路径的文本请求。不要依赖本机目录、原生扩展或外部网络。原有 `pnpm pack:node`、单文件 HTML 与服务 URL 仍可使用。构建工具只在可信源码目录中运行。

## HTML SDK

只有声明权限的 HTML 包会得到 `window.hutian`。SDK 版本为 1，声明文件见 [hutian.d.ts](../examples/counter/hutian.d.ts)。应用运行在不透明来源的受限 iframe 内。用户可在应用顶部或坊市详情里授权或撤销。默认不授予权限，版本或摘要改变后需要重新授权。

| 声明       | 方法                              | 约束                                                                                |
| ---------- | --------------------------------- | ----------------------------------------------------------------------------------- |
| `storage`  | `await hutian.get(key)`           | 返回字符串或 `null`。按站点、账号和应用隔离，同一应用升级后保留数据                 |
| `storage`  | `await hutian.set(key, value)`    | 键最多 80 字符，单值最多 65,536 字符。传 `null` 删除。序列化后总计最多 131,072 字符 |
| `notify`   | `await hutian.notify(text)`       | 最多 180 字符，来源显示应用名称                                                     |
| `transfer` | `await hutian.send(target, text)` | 目标为 `flows`、`devtoys` 或 `freellm`。每次传递都需确认，助手只收到草稿            |

通知和传递共用 1.5 秒间隔。传递内容最多 30,000 字符，助手草稿取前 3,000 字符。SDK 通过消息通道与宿主通信，未授权、目标未安装、配额耗尽或操作被取消时会拒绝 Promise。应用应捕获错误并说明如何继续。

```js
async function increment() {
  const api = window.hutian;
  if (!api) return;
  try {
    const next = Number((await api.get("count")) ?? "0") + 1;
    await api.set("count", String(next));
    document.querySelector("#count").textContent = String(next);
  } catch (error) {
    document.querySelector("#count").textContent = error.message;
  }
}
```

## 发布与回退

应用名最多 16 字，一句话介绍最多 100 字。版本号使用三个递增的整数段。发布新版保持名称和类型不变，用户先前的安装保持原版本。公开包遵循[团队审核设置](platform.md)。用户可在已安装应用的坊市详情里选择历史版本。回退只切换安装版本，不回退本机存储。升级数据格式时请为旧版保留读取路径。
