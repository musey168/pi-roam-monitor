export const revenue = {
  title: "月订阅收入试算",
  body: [
    { type: "row", body: [
      { type: "badge", text: "模拟数据" },
      { type: "text", text: "假设每月续订，无流失、无税费" },
    ] },
    { type: "grid", body: [
      { type: "metric", label: "首月收入", prefix: "$", value: "n * price * (1 - fee * 0.15)", digits: 2 },
      { type: "metric", label: "首年累计收入", prefix: "$", value: "78 * n * price * (1 - fee * 0.15)", digits: 2 },
    ] },
    { type: "line", label: "每月收入", prefix: "$", digits: 2,
      labels: Array.from({ length: 12 }, (_, i) => "第 " + (i + 1) + " 月"),
      values: Array.from({ length: 12 }, (_, i) => (i + 1) + " * n * price * (1 - fee * 0.15)") },
    { type: "slider", label: "每月新增订阅", id: "n", min: 10, max: 500, step: 10, value: 100 },
    { type: "slider", label: "月费", id: "price", min: 0.99, max: 19.99, step: 1, value: 4.99, prefix: "$", digits: 2 },
    { type: "toggle", label: "扣除 15% 渠道费", id: "fee", value: true },
  ],
};

export const downloads = {
  title: "每周下载量（示例）",
  body: [
    { type: "segmented", label: "市场", id: "region", options: ["美国", "日本"] },
    { type: "bar", label: "周环比变化", when: ["region", 0], labels: ["周一", "周二", "周三"], values: [-12, 35, 16], suffix: "%" },
    { type: "line", label: "下载量", when: ["region", 1], labels: ["周一", "周二", "周三"], values: [17, 25, 31] },
  ],
};

export const decision = {
  title: "上线前检查",
  body: [
    { type: "table", headers: ["项目", "版本 A", "版本 B"], rows: [["付费方式", "订阅", "买断"]] },
    { type: "checklist", items: [{ id: "copy", label: "核对价格" }, { id: "test", label: "测试购买" }] },
    { type: "metric", label: "已检查", value: "copy + test", suffix: " / 2" },
  ],
};

export const ramp = {
  title: "斜坡为什么更省力？",
  body: [
    { type: "slider", id: "length", label: "水平距离", min: 2, max: 10, value: 6, suffix: " m" },
    { type: "metric", key: "force", label: "沿斜坡推力", value: "200/sqrt(length*length+4)", digits: 1, suffix: " N" },
  ],
};

export const explain = [
  { op: "append", block: { type: "diagram", key: "sketch", label: "固定高度 2 米，物重 100 N，忽略摩擦", shapes: [
    { kind: "line", coords: [32, 132, "32+25*length", 132] },
    { kind: "line", coords: ["32+25*length", 132, "32+25*length", 82] },
    { kind: "line", coords: [32, 132, "32+25*length", 82] },
    { kind: "dot", coords: ["32+12.5*length", 107, 5] },
    { kind: "caption", coords: ["50+25*length", 110], text: "2 m" },
    { kind: "caption", coords: ["32+12.5*length", 153], text: "水平距离" },
  ] } },
  { op: "append", block: { type: "plot", key: "curve", label: "水平距离（米）与推力", min: 2, max: 10,
    expr: "200/sqrt(x*x+4)", follow: "length", digits: 1, suffix: " N" } },
  { op: "append", block: { type: "text", key: "note", text: "同样的功分摊到更长的距离，匀速推力就更小。" } },
];
