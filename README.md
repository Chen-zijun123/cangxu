# 藏序

本地查看**当前已授权知乎账号自己的收藏夹**。数据只走知乎开放平台 `https://developer.zhihu.com`，不爬 zhihu.com，也不提供「输入任意用户名」的入口。

这一版是本机演示：装好依赖后用 `npm run dev` 打开。没有生产部署。

## 能看什么

四个分开的视图：

1. **收藏夹**：名称、简介、公开或私密、条数。空收藏夹留在列表里。两个都叫「写作」的夹按 `UrlToken` 分开，不会并成一个。
2. **条目**：标题、摘要、作者、发表时间（`CreatedAt`）和收藏时间（`FavTime`）。时间用 Asia/Shanghai，并标 `UTC+8`。
3. **主题与逻辑链**：没有模型时用固定兜底。学业与语言是递进（专四应试 → 一般写作 944722813 → 语言学理论）；转专业和考研只相邻；哲学是夹内阅读阶梯；生活技能并列。这不是一条覆盖全部收藏的「从小学到大学」总树。空收藏夹不进链。「我的收藏」「我的收藏夹」「积累」标成未归类或名实不符。
4. **时间线**：只按收藏时间排列。同一条内容进了多个收藏夹时画成分叉，各支保留自己的 `FavTime`。

## 环境变量

复制 `.env.example` 为 `.env`。示例文件里只有名字，没有值。`.gitignore` 忽略 `.env`。

| 名字 | 作用 |
| --- | --- |
| `ZHIHU_ACCESS_SECRET` | 知乎开放平台个人中心的 Access Secret。留空则使用离线示例，不请求知乎。 |
| `LLM_BASE_URL` | 可选。OpenAI 兼容接口根地址。 |
| `LLM_API_KEY` | 可选。 |
| `LLM_MODEL` | 可选。 |

三个 LLM 变量都有值时，服务端才会对 `{LLM_BASE_URL}/chat/completions` 发 `response_format: json_object`。缺任何一个，主题视图标「未调用模型」，用内置规则。不填模型也能打开应用。

界面和接口响应都不回显 Access Secret、Authorization 或这些变量的值。没有密钥输入框。

## 安装和运行

需要 Node.js 20 或更新版本。

```bash
npm install
npm run dev
```

浏览器打开 [http://127.0.0.1:43123](http://127.0.0.1:43123)。点「读取当前已授权账号」：

- 没有 `ZHIHU_ACCESS_SECRET`：读 `fixtures/` 里的离线示例。
- 有密钥：只读这个密钥所属账号。收藏夹用 `GET /api/v1/user/favlists`（`Limit` 最大 50；这个接口经常没有 `Totals`，`Offset` 也可能被忽略，所以不靠自己加偏移翻页）。每个夹再用 `GET /api/v1/user/favlist_contents`（必须带 `FavlistUrlToken`，按返回的 `Paging.NextOffset` 翻页，直到 `IsEnd`）。
- `GET /api/v1/user/collections` 只是最近窗口，没有分页，不能当成全部收藏。全量以逐个收藏夹为准。

成功的含义是 HTTP 200 且 JSON `Code` 为 0，数据在 `Data`。请求头是 `Authorization: Bearer <密钥>` 和秒级 `X-Request-Timestamp`。

检查规则和构建：

```bash
npm run check
npm run build
```

没有密钥时这两条也能过，构建不会请求知乎。

## 离线示例

`fixtures/all_folders.json` 和 `fixtures/folder_titles.txt` 是 2026-12-01 那次验证的脱敏结果，不是虚构夹名。没有密钥时界面读的就是这 14 个夹：两个「写作」（979538075 为空，944722813 有 3 条）、私密的「我的收藏」、名实不符的「积累」，以及空的「医疗」。78 条收藏记录、67 条唯一内容。摘要是当时接口返回的截断文字。

没有模型环境变量时，主题视图用固定兜底，并标「未调用模型」：学业与语言是「专四应试 → 一般写作（944722813）→ 语言学理论」；转专业和考研只相邻；哲学是夹内阅读阶梯；生活技能并列；「我的收藏」「我的收藏夹」「积累」单独标成未归类或名实不符。这条层级不按收藏时间排。
